import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, utimesSync, symlinkSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
const cli=resolve('dist/cli.js')
function setup(t){
 const cwd=mkdtempSync(join(tmpdir(),'autopsy-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const env={...process.env,USERPROFILE:cwd,HOME:cwd,CODEX_HOME:join(cwd,'.codex'),DSH_HOME:join(cwd,'.dsh')}
 const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',env})
 const log=(name,rows)=>{
  const dir=join(cwd,name,'.system_generated','logs')
  mkdirSync(dir,{recursive:true})
  const file=join(dir,'transcript.jsonl')
  writeFileSync(file,rows.map(x=>JSON.stringify(x)).join('\n'))
  return file
 }
 return {cwd,run,log}
}
const secret='SECRET-9876</script><img onerror=alert(1)>'
const row={step_index:0,type:'PLANNER_RESPONSE',source:'MODEL',status:'DONE',model:secret,input_tokens:8,cache_read_tokens:2,content:secret}
test('only offline HTML gets the question step without the question text',t=>{
 const {run,log,cwd}=setup(t)
 const file=log('session',[{step_index:0,source:'SYSTEM',type:'SYSTEM_MESSAGE',content:secret},{...row,step_index:1},
   {step_index:2,source:'USER_EXPLICIT',type:'USER_INPUT',content:secret},{...row,step_index:3}])
 const json=run('--path',file,'--json')
 assert.equal(json.status,0)
 assert.doesNotMatch(json.stdout,/systemStarted|promptStep|SECRET-9876/)
 assert.equal(run('--path',file,'--out','usage.html','--no-open').status,0)
 const html=readFileSync(join(cwd,'usage.html'),'utf8')
 assert.doesNotMatch(html,/SECRET-9876/)
 const turns=JSON.parse(html.split('id="data">')[1].split('</script>')[0]).sessions[0].turns
 assert.equal(turns[0].systemStarted,true)
 assert.equal(turns[1].promptStep,2)
 assert.equal(turns[1].systemStarted,undefined)
})
test('demo runs alone and exercises fixed example',t=>{
 const {run}=setup(t)
 const r=run('--demo','--json')
 assert.equal(r.status,0,r.stderr)
 const data=JSON.parse(r.stdout)
 assert.equal(data.demo,true)
 const s=data.sessions[0]
 assert.equal(s.findings.find(f=>f.rule==='startup').evidence.total,20941)
 const drop=s.findings.find(f=>f.rule==='drop'&&f.step===29)
 assert.equal(drop.evidence.totalDelta,668)
 assert.equal(drop.evidence.uncachedDelta,31310)
 assert.equal(drop.evidence.highImpact,true)
 assert.ok(data.sessions.some(x=>x.findings.some(f=>f.rule==='duplicate')))
 assert.ok(data.sessions.some(x=>x.findings.some(f=>f.rule==='carry'&&f.evidence.carry===30000)))
})
test('errors are anonymous, non-zero and never corrupt stdout',t=>{
 const {run}=setup(t)
 for(const args of [['--demo','--days','2'],['--days','0'],['--days','1.1'],['--out','a','--json'],['--session','SECRET-9876'],['--path','.'],['--demo','--path','.'],['--demo','--session','a'],['--path','SECRET-9876'],['--foo'],['--path']]){
  const r=run(...args)
  assert.equal(r.status,1)
  assert.equal(r.stdout,'')
  assert.match(r.stderr,/agent-autopsy:/)
  assert.doesNotMatch(r.stderr,/SECRET-9876/)
 }
})
test('file, directory, date and session filters, no raw data or overwrite',t=>{
 const {run,log,cwd}=setup(t)
 const file=log('SECRET-9876',[row,{...row,step_index:1,tool_calls:[{name:'read_file',args:{Path:secret}}]},{type:'GENERIC',source:'MODEL',status:'DONE',content:secret,step_index:2}])
 const old=log('old',[row])
 utimesSync(old,0,0)
 for(const path of [file,'SECRET-9876','.']){
  const r=run('--path',path,'--days','1','--json')
  assert.equal(r.status,0,r.stderr)
  assert.doesNotMatch(r.stdout+r.stderr,/SECRET-9876|fingerprint/)
  const d=JSON.parse(r.stdout)
  assert.equal(d.summary.requests,2)
  assert.equal(d.sessions.length,1)
  assert.equal(d.summary.hitRate,0.2)
 }
 assert.equal(run('--path','.','--session','old','--json','sample.json').status,0)
 assert.equal(JSON.parse(readFileSync(join(cwd,'sample.json'))).summary.requests,1)
 assert.equal(run('--path','.','--session','missing','--json').status,1)
 const html=()=>run('--path','.','--no-open','--out','a b.html')
 assert.equal(html().status,0)
 assert.doesNotMatch(readFileSync(join(cwd,'a b.html'),'utf8'),/SECRET-9876|fingerprint/)
 assert.equal(html().status,1)
 const before=readFileSync(file)
 assert.equal(run('--demo','--json',file).status,1)
 assert.deepEqual(readFileSync(file),before)
})
test('ignore linked session directories',t=>{
 const {run,log,cwd}=setup(t)
 log('outside',[row])
 mkdirSync(join(cwd,'brain'))
 try {
   symlinkSync(join(cwd,'outside'),join(cwd,'brain','link'),'junction')
 } catch(error) {
   if(process.platform==='win32' && error.code==='EPERM')return t.skip('Windows denied junction creation (EPERM)')
   throw error
 }
 assert.equal(run('--path','brain','--json').status,1)
 assert.equal(run('--path',join('brain','link','.system_generated','logs','transcript.jsonl'),'--json').status,1)
})

test('CLI metadata, diagnostic contract and sanitized debug output',t=>{
 const {run,cwd}=setup(t)
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
 for(const arg of ['--version','-v'])assert.equal(run(arg).stdout.trim(),pkg.version)
 const help=run('--help').stdout
 assert.match(help,/Default: auto/)
 for(const flag of ['source','path','days','session','demo','out','no-open','json','short-paths','help','version','debug'])
   assert.ok(help.includes('--'+flag))
 assert.match(help,/codex\|dsh\|auto/)
 assert.match(help,/~\/\.dsh\/sessions/)
 assert.equal(run('--demo','--source','dsh','--json').status,1)
 const report=JSON.parse(run('--demo','--json').stdout)
 assert.deepEqual([report.schemaVersion,report.diagnosticsVersion],['1.3','0.3.0'])
 const failure=run('--debug','--path',join(cwd,'SECRET-9876'),'--json')
 assert.equal(failure.status,1)
 assert.equal(failure.stdout,'')
 assert.match(failure.stderr,/Debug: usage .*\.js:\d+:\d+/)
 assert.ok(!failure.stderr.includes(cwd))
 assert.doesNotMatch(failure.stderr,/SECRET-9876/)
})

test('local filename display requires opt-in and cannot be exported as JSON',t=>{
 const {log,run,cwd}=setup(t)
 log('test',[{...row,tool_calls:[{name:'read_file',args:{Path:'/private-area/visible.ts'}}]}])
 const html=flag=>run('--path','.', '--out',flag?'local.html':'anon.html','--no-open',...(flag?['--short-paths']:[]))
 assert.equal(html(false).status,0)
 assert.doesNotMatch(readFileSync(join(cwd,'anon.html'),'utf8'),/visible\.ts|private-area/)
 assert.equal(html(true).status,0)
 const local=readFileSync(join(cwd,'local.html'),'utf8')
 assert.match(local,/visible\.ts/)
 assert.doesNotMatch(local,/private-area/)
 assert.equal(run('--path','.','--short-paths','--json').status,1)
})

test('relative input and Windows case variants select the same ordinary log',t=>{
 const {log,run,cwd}=setup(t)
 const file=log('MixedCase',[row])
 const paths=[file.slice(cwd.length+1)]
 if(process.platform==='win32')paths.push(file.toUpperCase(),file.toLowerCase(),join(cwd,'mixedcase'))
 for(const path of paths){
   const result=run('--source','auto','--path',path,'--json')
   assert.equal(result.status,0,result.stderr)
   assert.equal(JSON.parse(result.stdout).sessions.length,1)
 }
})
