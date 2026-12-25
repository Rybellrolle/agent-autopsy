import test from 'node:test'
import assert from 'node:assert/strict'
import * as zlib from 'node:zlib'
import fs from 'node:fs/promises'
import {syncBuiltinESMExports} from 'node:module'
import {dsh} from '../dist/adapters/dsh/discover.js'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {parseDsh} from '../dist/adapters/dsh/parser.js'
import {diagnose} from '../dist/diagnostics.js'
import {matchConversation} from '../dist/conversation.js'

const row=(type,data={})=>JSON.stringify({type,data,time:1700000000000})
const header=JSON.stringify({type:'session',id:'PRIVATE-id',version:4,cwd:'PRIVATE-root'})
const usage={inputTokens:20,outputTokens:3,cacheReadTokens:80,cacheWriteTokens:2,totalTokens:105}
const request=(id,model='deepseek-flash',tokens=usage)=>row('assistant/message',{
  usage:tokens,message:{id,source:{model},content:[{type:'reasoning',text:'PRIVATE-thought'}]}})
const call=(name,callId,args)=>row('tool/call',{name,callId,arguments:args})
const result=(toolCallId,meta={},isError=false)=>row('tool/result',{
  message:{toolCallId,content:[{type:'text',text:'PRIVATE-result'}],isError},meta})
const user=row('user/message',{source:{kind:'user'},text:'PRIVATE-question'})
const parse=(...rows)=>parseDsh('S01',[header,...rows])
const args={file_path:'PRIVATE-file',offset:2,limit:2}
const meta={offset:2,totalLines:10,lines:[{number:2,text:'A'},{number:3,text:'B'}]}

test('DSH v4 counts independent requests and pairs parallel tools by ID',async()=>{
 const names=['read','read_image','write','edit','pwsh','web_fetch','web_search','compress','glob']
 const keys=names.map(n=>'PRIVATE-'+n)
 const s=await parse(row('turn/start'),row('step/start'),user,row('model/selection',{model:'deepseek-chat'}),
   request('one'),...names.map((n,i)=>call(n,keys[i],i%2?args:JSON.stringify(args))),
   ...keys.map((k,i)=>result(k,i===0?meta:{truncated:i===5},i===4)).reverse(),
   row('step/end'),row('step/start'),request('two','deepseek-reasoner-2026-01-01'),row('turn/end',{reason:{kind:'completed'}}),
   row('turn/start'),user,request('three','deepseek-chat'),request('one'))
 assert.deepEqual(s.warningCounts,{'duplicate-usage':1})
 const [a,b,c]=s.turns
 assert.equal(a.promptStep,b.promptStep)
 assert.notEqual(a.promptStep,c.promptStep)
 assert.equal(b.boundary,null)
 assert.deepEqual(s.turns.map(t=>t.model),['deepseek-flash','deepseek-reasoner-2026-01-01','deepseek-chat'])
 assert.deepEqual([a.uncachedInput,a.cacheRead,a.cacheWrite,a.output,a.reasoning],[20,80,2,3,null])
 assert.equal(a.time,'2023-11-14T22:13:20.000Z')
 assert.deepEqual(a.calls.map(x=>x.category),['read','media','write','write','command','web','web','other','other'])
 assert.deepEqual(a.calls[0],{category:'read',file:'F01',start:2,end:3})
 assert.equal(a.calls[3].file,'F01')
 assert.deepEqual(a.results.map(r=>r.callIndex),[8,7,6,5,4,3,2,1,0])
 assert.ok(a.results.every(r=>r.attribution==='exact'))
 assert.equal(a.results[4].success,false)
 assert.equal(a.results[3].truncated,true)
 assert.equal(s.coverage.truncated,1)
 assert.equal(a.results[8].chars,14)
 assert.ok(a.results[8].fingerprint)
 assert.deepEqual(a.results[8].span,{start:2,end:3,total:10})
 const report=diagnose([s])
 assert.equal(report[0].summary.hitRate,.8)
 assert.doesNotMatch(JSON.stringify(report),/PRIVATE|fingerprint|span/)
 assert.equal(matchConversation(header,report),null)
})

test('DSH rejects contradictory tokens, unverified spans and unsafe model names',async()=>{
 const broken=[{totalTokens:103},{inputTokens:-1,totalTokens:84},{cacheReadTokens:80.5,totalTokens:105.5},
   {cacheWriteTokens:null},{outputTokens:'3'},{totalTokens:2**53,inputTokens:2**53}]
 const s=await parse(request('a'),...broken.map((x,i)=>request(String(i),'deepseek-chat',{...usage,...x})),
   request('b','deepseek-chat-PRIVATE'),call('read','x',args),result('x',{...meta,totalLines:2}),
   request('c','deepseek-reasoner', {...usage,inputTokens:0,totalTokens:85}))
 assert.equal(s.turns.length,3)
 assert.equal(s.turns[1].model,'unknown')
 assert.equal(s.turns[1].boundary,'gap')
 assert.equal(s.turns[1].results[0].span,undefined)
 assert.deepEqual(s.warningCounts,{'incomplete-usage':6,'unknown-model':1})
})

test('DSH interrupts only once per aborted request and never pairs across a gap',async()=>{
 const s=await parse(request('a'),row('assistant/message',{interrupted:true}),row('step/end'),
   row('turn/end',{reason:{kind:'aborted'}}),request('b'),call('read','x',args),row('compaction/start'),
   request('c'),result('x'),row('job/settled'),request('d'),'{',request('e'))
 assert.deepEqual(s.turns.map(t=>t.boundary),[null,'gap','gap',null,'gap'])
 assert.equal(s.turns[2].results[0].attribution,'unattributed')
 assert.deepEqual(s.warningCounts,{cancelled:1,'missing-result':1,'unknown-event':1,'orphan-result':1,'invalid-line':1})
})

test('DSH truncation counts only retained results, including late exact matches',async()=>{
 const cut=id=>result(id,{truncated:true})
 const s=await parse(cut('early'),request('a'),call('pwsh','x',{}),row('step/end'),cut('x'),
   row('unknown'),cut('lost'),request('b'),cut('unmatched'))
 assert.equal(s.warningCounts['orphan-result'],3)
 assert.deepEqual(s.turns.flatMap(t=>t.results.map(r=>r.attribution)),['exact','unattributed'])
 assert.equal(s.coverage.truncated,2)
})

test('DSH discovery streams a split UTF-8 header and only parsing reads the full archive',async t=>{
 if(!zlib.createZstdDecompress)return
 const dir=mkdtempSync(join(tmpdir(),'autopsy-header-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'session.v4.jsonl.zstd')
 const raw=Buffer.from('\n'+header.replace('PRIVATE-id','测试')+'\n'+request('a'))
 const split=raw.indexOf('测')+1
 writeFileSync(file,Buffer.concat([zlib.zstdCompressSync(raw.subarray(0,split)),zlib.zstdCompressSync(raw.subarray(split))]))
 const mock=t.mock.method(fs,'readFile')
 syncBuiltinESMExports()
 try{
   const selected=await dsh.discover({source:'dsh',path:dir,days:null},[])
   assert.equal(selected.get('测试'),file)
   assert.equal(mock.mock.callCount(),0)
   assert.equal((await dsh.parse('S01',file)).turns.length,1)
   assert.equal(mock.mock.callCount(),1)
 }finally{
   mock.mock.restore()
   syncBuiltinESMExports()
 }
})

test('DSH deduplicates header errors and keeps plain file guidance specific',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'autopsy-bad-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const run=path=>spawnSync(process.execPath,[resolve('dist/cli.js'),'--source','dsh','--path',path,'--json','--debug'],{cwd,encoding:'utf8'})
 for(const name of ['bad.jsonl','broken.jsonl'])writeFileSync(join(cwd,name),'{PRIVATE')
 writeFileSync(join(cwd,'valid.jsonl'),header)
 const single=run('bad.jsonl')
 assert.equal(single.status,1)
 assert.match(single.stderr,/Cannot read DSH log/)
 assert.doesNotMatch(single.stderr,/128 MiB|compressed|PRIVATE/)
 assert.deepEqual(JSON.parse(run('.').stdout).warnings,['dsh-unreadable'])
})

test('DSH media is unmeasured without falsely reporting truncation',async()=>{
 const s=await parse(request('one'),call('read_image','a',args),
   row('tool/result',{message:{toolCallId:'a',content:[{type:'image',data:'PRIVATE'}]}}))
 const [r]=diagnose([s])[0].turns[0].results
 assert.equal(r.attribution,'exact')
 assert.equal(r.chars,null)
 assert.equal(r.truncated,false)
 assert.equal(s.coverage.truncated,0)
})

test('DSH CLI checks native concatenated frames, fallback, corrupt input and privacy',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'autopsy-dsh-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const cli=resolve('dist/cli.js')
 const run=(path,...args)=>spawnSync(process.execPath,[cli,'--source','auto','--path',path,...args],
   {cwd,encoding:'utf8'})
 const text=[header,user,request('PRIVATE-message'),call('read','PRIVATE-call',args),result('PRIVATE-call',meta)].join('\n')
 writeFileSync(join(cwd,'transcript.jsonl'),text)
 const plain=run('transcript.jsonl','--json')
 assert.equal(plain.status,0,plain.stderr)
 assert.deepEqual(JSON.parse(plain.stdout).sources,['dsh'])
 assert.equal(run('transcript.jsonl','--out','test.html','--no-open').status,0)
 assert.doesNotMatch(plain.stdout+readFileSync(join(cwd,'test.html'),'utf8'),/PRIVATE|fingerprint/)
 const bad='PRIVATE-bad.jsonl.zstd'
 writeFileSync(join(cwd,bad),'PRIVATE-corrupt')
 const failure=run(bad,'--json','--debug')
 assert.equal(failure.status,1)
 assert.doesNotMatch(failure.stderr,/PRIVATE|Error:|node:| at /)
 const directory=JSON.parse(run('.','--json').stdout)
 if(typeof zlib.zstdDecompressSync==='function'){
   assert.match(failure.stderr,/Cannot read DSH/)
   assert.ok(directory.warnings.includes('dsh-unreadable'))
   const file='session.v4.jsonl.zstd'
   writeFileSync(join(cwd,file),Buffer.concat([zlib.zstdCompressSync(text.slice(0,20)),zlib.zstdCompressSync(text.slice(20))]))
   assert.deepEqual(JSON.parse(run(file,'--json').stdout),JSON.parse(plain.stdout))
   const frame=zlib.zstdCompressSync(Buffer.alloc(1024*1024,32))
   const large='PRIVATE-large.jsonl.zstd'
   writeFileSync(join(cwd,large),Buffer.concat([zlib.zstdCompressSync(text.replace('PRIVATE-id','PRIVATE-large')+'\n'),...Array(129).fill(frame)]))
   const overflow=run(large,'--debug','--json')
   assert.equal(overflow.status,1)
   assert.match(overflow.stderr,/128 MiB/)
   assert.doesNotMatch(overflow.stderr,/PRIVATE|node:| at /)
   const mixed=run('.','--json')
   assert.doesNotMatch(mixed.stdout,/PRIVATE/)
   assert.ok(JSON.parse(mixed.stdout).warnings.some(w=>/^dsh-unreadable-S\d+$/.test(w)))
 }else{
   assert.match(failure.stderr,/Upgrade Node.*zstdcat/)
   assert.ok(directory.warnings.includes('dsh-compressed-skipped'))
   assert.equal(directory.summary.requests,1)
 }
})
