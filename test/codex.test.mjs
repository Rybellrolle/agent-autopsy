import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCodex} from '../dist/adapters/codex/parser.js'
import {parseSession} from '../dist/parser.js'
import {diagnose,summarize} from '../dist/diagnostics.js'
import {usage} from '../dist/usage.js'
import {explain} from '../dist/explain.js'
import {recommend} from '../dist/recommendations.js'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'

const row=(type,payload={})=>({type,payload})
const event=(type,data={})=>row('event_msg',{type,...data})
const item=(type,data={})=>row('response_item',{type,...data})
const meta=row('session_meta',{id:'PRIVATE-ID'})
const context=row('turn_context',{model:'o4-mini'})
const units=(i=100,c=85,o=20,r=7)=>({input_tokens:i,cached_input_tokens:c,
  output_tokens:o,reasoning_output_tokens:r,total_tokens:i+o})
const count=(last=units(),total=last)=>event('token_count',{info:{last_token_usage:last,total_token_usage:total}})
const lines=rows=>rows.map(x=>JSON.stringify(x))
const parse=(...rows)=>parseCodex('S01',lines([meta,event('task_started'),context,...rows]))
const record=row('token_usage_record',{usage:units(),model:'gpt-5.2-codex'})
const double=units(200,170,40,14)
const third=units(300,255,60,21)
const call=item('custom_tool_call',{call_id:'PRIVATE-A',name:'exec',input:'PRIVATE-CMD',status:'completed'})
const output=item('custom_tool_call_output',{call_id:'PRIVATE-A',output:[{type:'text',text:'PRIVATE-RESULT'}]})

test('Codex inclusive cache and reasoning, dual records, repeated snapshot and equal consecutive requests',async()=>{
 const s=await parse(record,count(),count(),record,count(units(),double))
 assert.deepEqual(summarize(s.turns),{requests:2,complete:2,uncachedInput:30,cacheRead:170,hitRate:.85})
 assert.deepEqual(s.warnings,['duplicate-usage'])
 const t=s.turns[0]
 assert.equal(t.model,'gpt-5.2-codex')
 assert.equal(t.output,20)
 assert.equal(t.reasoning,7)
 assert.equal(t.cacheWrite,null)
 assert.equal(t.promptStep,s.turns[1].promptStep)
 const zero=await parse(count(units(0,0,0,0)))
 assert.equal(summarize(zero.turns).hitRate,null)
 assert.equal(zero.turns.length,1)
 const ag=await parseSession('S02',lines([{step_index:0,type:'PLANNER_RESPONSE',source:'MODEL',status:'DONE',input_tokens:100,cache_read_tokens:85}]),()=>[],new Map())
 assert.equal(ag.turns[0].uncachedInput,100)
 assert.equal(ag.turns[0].cacheRead,85)
})
test('invalid, missing, exclusive or inconsistent Codex usage is excluded',async()=>{
 for(const bad of [units(10,11),units(1,0,3,4),units(-1,0),units(10,2.5),units(10,-1),
   {...units(),total_tokens:205},{...units(),cached_input_tokens:undefined},{...units(),reasoning_output_tokens:null},
   {...units(),output_tokens:undefined},{...units(),cache_write_input_tokens:-1},null]){
   const s=await parse(count(bad))
   assert.equal(summarize(s.turns).complete,0)
   assert.ok(s.warnings.includes('incomplete-usage'))
 }
 for(const rows of [[record,count(double)],[count(units(),null)],[event('token_count',{info:null})],
   [count(units(),units(1,0))]]){
   assert.equal((await parse(...rows)).turns.length,0)
 }
 const s=await parse(count(),count(units(),third),count(units(),units(400,340,80,28)))
 assert.equal(s.turns.length,2)
 assert.equal(s.turns[1].boundary,'gap')
 const replay=await parse(count(),count(units(),double),count(),count(units(),double),count(units(),third))
 assert.equal(replay.turns.length,3)
 const reset=await parse(count(),count(units(),double),count(units(17,3)),count(units(),units(117,88,40,14)))
 assert.equal(reset.turns.length,3)
 assert.equal(reset.turns.at(-1).boundary,'gap')
})
test('unknown events/status and abort cut continuity, never supply measurements or tool links',async()=>{
 for(const [bad,code] of [[event('PRIVATE-UNKNOWN',{...count().payload.info}),'unknown-event'],
   [row('PRIVATE-UNKNOWN',units()),'unknown-event'],[{...count(),status:'PRIVATE-STATUS'},'unknown-status'],
   [item('message',{status:'PRIVATE-STATUS'}),'unknown-status'],[event('turn_aborted'),'cancelled']]){
   const s=await parse(call,count(),bad,output,count(units(),double))
   assert.deepEqual(s.warnings,[code])
   assert.equal(s.turns.length,2)
   assert.equal(s.turns[1].boundary,'gap')
   assert.equal(s.turns[1].promptStep,undefined)
   assert.equal(s.turns[1].results[0].attribution,'unattributed')
   assert.doesNotMatch(JSON.stringify(diagnose([s])),/PRIVATE/)
 }
})
test('exact pairing before and after token_count, out of order, missing and conflicting IDs',async()=>{
 const f=item('function_call',{name:'read_file',call_id:'PRIVATE-B',arguments:'{"path":"PRIVATE-FILE"}'})
 const out=item('function_call_output',{call_id:'PRIVATE-B',output:'PRIVATE-RESULT'})
 const s=await parse(call,f,record,out,count(),output,count(units(),double))
 assert.deepEqual(s.turns[0].calls.map(x=>x.category),['command','read'])
 assert.deepEqual(s.turns[0].results.map(x=>[x.attribution,x.callIndex]),[['exact',1],['exact',0]])
 assert.doesNotMatch(JSON.stringify(diagnose([s])),/PRIVATE|fingerprint/)
 const conflict=await parse(call,call,output,item('function_call_output',{output:'text'}),count())
 assert.deepEqual(conflict.turns[0].results.map(x=>x.attribution),['unattributed','unattributed'])
})
test('mixed startup peers and model groups isolate sources',async()=>{
 const s=await parse(count())
 const list=Array.from({length:11},(_,i)=>({...s,id:'A'+i,source:'antigravity'}))
 const mixed=diagnose([...list,s])
 assert.deepEqual(mixed.slice(0,11),diagnose(list))
 assert.equal(mixed[0].findings[0].evidence.samples,10)
 assert.equal(mixed.at(-1).findings[0].evidence.samples,0)
 assert.equal(usage(mixed).models.length,2)
})
test('low impact wins over idle, shrink has plain language guidance',()=>{
 const sample={rule:'drop',step:1,evidence:{seconds:401,highImpact:false,shrink:true,beforeTotal:10000,total:5000,beforeCache:9000,cacheRead:100}}
 assert.equal(recommend([{id:'S01',findings:[sample]}],true).items[0].kind,'check')
 const e=explain(sample,true)
 assert.match(e.plain.action,/四成/)
 assert.doesNotMatch(e.action+e.plain.action,/暂停|五分钟/)
})
test('CLI defaults, auto discovery, filters, source scope and private data exclusion',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'autopsy-codex-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const env={...process.env,HOME:cwd,USERPROFILE:cwd,CODEX_HOME:join(cwd,'.codex'),DSH_HOME:join(cwd,'.dsh')}
 const cli=resolve('dist/cli.js')
 const run=(...args)=>execFileSync(process.execPath,[cli,...args],{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']})
 const json=(...args)=>JSON.parse(run('--json',...args))
 const dir=join(env.CODEX_HOME,'sessions','2026','01','01')
 mkdirSync(dir,{recursive:true})
 const file=join(dir,'PRIVATE-log.jsonl')
 writeFileSync(file,lines([meta,context,call,record,output,count(),count()]).join('\n'))
 const only=json()
 assert.deepEqual(only.sources,['codex'])
 assert.deepEqual(only.warnings,[])
 assert.deepEqual(json('--source','auto'),only)
 const dsh=join(env.DSH_HOME,'sessions')
 mkdirSync(dsh,{recursive:true})
 assert.deepEqual(json().warnings,[])
 const ag=join(cwd,'.gemini','antigravity','brain','PRIVATE-ID','.system_generated','logs')
 mkdirSync(ag,{recursive:true})
 writeFileSync(join(ag,'transcript.jsonl'),JSON.stringify({step_index:0,type:'PLANNER_RESPONSE',source:'MODEL',status:'DONE',input_tokens:10,cache_read_tokens:90}))
 assert.deepEqual(json('--source','antigravity').sources,['antigravity'])
 const mixed=json()
 assert.deepEqual(mixed,json('--source','auto'))
 assert.deepEqual(mixed.warnings,[])
 assert.equal(mixed.schemaVersion,'1.3')
 assert.deepEqual(mixed.sources,['antigravity','codex'])
 assert.equal(new Set(mixed.sessions.map(s=>s.id)).size,2)
 assert.equal(mixed.summary.hitRate,175/200)
 assert.deepEqual(json('--source','auto','--path',file).sources,['codex'])
 const ambiguous=join(cwd,'transcript.jsonl')
 writeFileSync(ambiguous,readFileSync(file))
 assert.deepEqual(json('--source','auto','--path',ambiguous).sources,['codex'])
 assert.deepEqual(json('--source','auto','--path',join(ag,'transcript.jsonl')).sources,['antigravity'])
 assert.deepEqual(json('--source','codex','--session','PRIVATE-ID','--days','2').summary,only.summary)
 assert.equal(spawnSync(process.execPath,[cli,'--source','all','--json'],{cwd,env}).status,1)
 run('--source','auto','--no-open','--out','report.html')
 assert.doesNotMatch(JSON.stringify(mixed)+readFileSync(join(cwd,'report.html'),'utf8'),/PRIVATE-|fingerprint|call_id/)
 writeFileSync(join(dsh,'session.v4.jsonl'),JSON.stringify({type:'session',version:4,id:'dsh-only'}))
 assert.deepEqual(json().sources,['antigravity','codex','dsh'])
 const filtered=json('--session','dsh-only')
 assert.deepEqual(filtered.sources,['dsh'])
 assert.deepEqual(filtered.warnings,[])
 writeFileSync(join(dsh,'broken.jsonl'),'{')
 const partial=json()
 assert.deepEqual(partial.sources,['antigravity','codex','dsh'])
 assert.deepEqual(partial.warnings,['dsh-unreadable'])
})

test('an unrelated task abort cannot reclassify replayed usage',async()=>{
 const s=await parse(count(),event('task_started',{turn_id:'a'}),item('message',{role:'assistant'}),count(),
   event('turn_aborted',{turn_id:'b'}))
 assert.deepEqual(s.warnings,['duplicate-usage','cancelled'])
})

test('custom input parses structured reads and writes, never shell text',async()=>{
 const tool=(name,input)=>item('custom_tool_call',{name,input})
 const args={path:'private',start_line:3,end_line:8}
 const s=await parse(tool('read_file',JSON.stringify(args)),tool('edit_file',args),
   tool('exec',args),tool('read_file','not json'),count())
 assert.deepEqual(s.turns[0].calls,[{category:'read',file:'F01',start:3,end:8},
   {category:'write',file:'F01'},{category:'command'},{category:'read'}])
 assert.doesNotMatch(JSON.stringify(diagnose([s])),/private|not json/)
})
test('only a new task with reply, replay and abort gets the specific warning',async()=>{
 const reply=item('message',{role:'assistant'})
 const s=await parse(count(),event('task_complete'),event('task_started'),reply,count(),event('turn_aborted'))
 assert.deepEqual(s.warnings,['aborted-no-new-usage','cancelled'])
 assert.equal(s.turns.length,1)
 const other=await parse(count(),event('task_started'),reply,count(),count(units(),double),count(units(),third))
 assert.deepEqual(other.warnings,['duplicate-usage','unknown-model'])
 assert.equal(diagnose([other])[0].warningCounts['unknown-model'],2)
})

test('unknown status does not contaminate the following valid cumulative delta',async()=>{
 const s=await parse(count(),{...count(units(),double),status:'PRIVATE-STATUS'},count(units(),third))
 assert.equal(s.turns.length,2)
 assert.equal(s.turns[1].boundary,'gap')
 assert.deepEqual(s.warnings,['unknown-status'])
})
test('Codex allows known model families and suppresses untrusted text',async()=>{
 for(const model of ['o3','o4-mini','gpt-5','gpt-5.2-codex','gpt-5-mini','PRIVATE-MODEL']){
   const s=await parse(row('turn_context',{model}),count())
   assert.equal(s.turns[0].model,model.startsWith('PRIVATE')?'unknown':model)
 }
})
