import test from 'node:test'
import assert from 'node:assert/strict'
import {usage,questionTrace} from '../dist/usage.js'
import {summarize} from '../dist/diagnostics.js'
import {parseSession} from '../dist/parser.js'

const input=(step_index)=>({step_index,type:'USER_INPUT',source:'USER_EXPLICIT',content:'PRIVATE'})
const call=(step_index)=>({step_index,type:'PLANNER_RESPONSE',source:'MODEL',status:'DONE',
  model:'gpt-5',input_tokens:step_index+1,cache_read_tokens:100})
const system=(step_index,type='SYSTEM_MESSAGE')=>({step_index,source:'SYSTEM',type,content:'PRIVATE'})
const parse=events=>parseSession('S01',events.map(e=>JSON.stringify(e)),()=>[],new Map())
test('question trace reconciles with usage and isolates sessions, boundaries and incomplete turns',async()=>{
  const s=await parse([input(0),call(1),{...call(2),status:'FAILED'},call(3),system(4,'COMPRESSION'),call(5),
    {...call(6),input_tokens:null},call(7),call(8),input(9),call(10),call(12)])
  s.findings=[]
  const row=usage([s]).prompts.find(r=>r.prompt===0)
  const q=questionTrace(s,0)
  assert.deepEqual(q.steps.map(x=>x.turn.step),[1,2,3,5,6,7,8])
  assert.deepEqual([q.uncached,q.cached,q.measured,q.peak.index],[row.uncached,row.cached,row.count,row.index])
  assert.deepEqual(q.steps.map(x=>x.change),[null,null,null,null,null,null,1])
  assert.equal(q.compressions,1)
  assert.equal(questionTrace(s,9).steps.length,1)
  assert.equal(questionTrace(s,20),null)
  assert.doesNotMatch(JSON.stringify(q),/PRIVATE/)
})
test('question trace separates group returns, estimates, failure and cross-question comparisons',()=>{
  const turn=(step,u,model='gpt-5')=>({step,model,status:'done',promptStep:4,uncachedInput:u,cacheRead:2,calls:[],results:[]})
  const first=turn(5,0)
  first.calls=[{category:'read',file:'F01'},{category:'read',file:'F01'},{category:'command'}]
  first.results=[{step:6,chars:201,estimate:51,success:false,attribution:'unattributed',callIndex:null},
    {step:7,chars:500,estimate:125,truncated:true,success:true,attribution:'exact',callIndex:0}]
  const s={turns:[{...turn(3,99),promptStep:0},first,turn(8,17),turn(9,40,'gpt-4'),turn(10,40,'gpt-4')],
    findings:[{rule:'drop',step:5,previous:3},{rule:'duplicate',step:8,file:'F01'},{rule:'drop',step:11}]}
  const q=questionTrace(s,4)
  assert.deepEqual([q.calls,q.files,q.unsuccessful,q.compressions,q.unassigned],[3,1,1,0,1])
  assert.deepEqual([q.largest.result.step,q.largest.turn.step,q.peak.index,q.growth.turn.step],[6,5,3,8])
  assert.deepEqual(q.steps.map(x=>x.change),[null,17,null,0])
  assert.equal(q.growth.previous.step,5)
  assert.deepEqual(q.frequentReads,[['F01',2]])
  assert.equal(q.steps[0].signals[0].previous,3)
  assert.equal(q.steps[1].signals[0].file,'F01')
})
test('growth reconciles total and cached input changes',()=>{
  const turns=[[7575,202464],[194267,18756]].map(([uncachedInput,cacheRead],step)=>({
    step,promptStep:0,model:'m',status:'done',uncachedInput,cacheRead,calls:[],results:[]}))
  const {growth}=questionTrace({turns,findings:[]},0)
  const cacheDelta=growth.turn.cacheRead-growth.previous.cacheRead
  assert.equal(growth.change,186692)
  assert.equal(cacheDelta,-183708)
  assert.equal(growth.change+cacheDelta,2984)
})
test('a system start lasts until explicit input or a gap, and all three groups reconcile',async()=>{
  const s=await parse([system(0),call(1),system(2,'CHECKPOINT'),call(3),call(5),system(6),call(7),
    input(8),call(9),system(10),call(11)])
  const data=usage([s])
  assert.deepEqual(data.origins,{
    prompts:{count:2,uncached:22},system:{count:2,uncached:6},unlinked:{count:2,uncached:14}
  })
  assert.equal(data.system[0].index,1)
  assert.equal(data.prompts[0].prompt,8)
  assert.equal(data.unlinked[0].index,3)
  assert.equal(Object.values(data.origins).reduce((n,g)=>n+g.uncached,0),summarize(s.turns).uncachedInput)
  assert.doesNotMatch(JSON.stringify(data),/PRIVATE/)
})
test('only an intact system opening establishes system origin',async()=>{
  for(const rows of [[system(5),call(6)],[system(0,'CHECKPOINT'),call(1)],[call(0),system(1),call(2)]]){
    const data=usage([await parse(rows)])
    assert.equal(data.system.length,0)
    assert.equal(data.unknownCount,rows.length===3?2:1)
  }
})
test('system errors preserve an active question but break diagnostics and never bridge missing steps',async()=>{
  const s=await parse([input(0),system(1,'ERROR_MESSAGE'),call(2),system(4,'ERROR_MESSAGE'),call(5),
    input(6),{...system(7,'ERROR_MESSAGE'),source:'OTHER'},call(8)])
  assert.deepEqual(s.turns.map(t=>t.promptStep),[0,undefined,undefined])
  assert.deepEqual(s.turns.map(t=>t.boundary),['gap','gap','gap'])
  assert.ok(s.warnings.includes('system-error')&&s.warnings.includes('unknown-event'))
  assert.equal(usage([s]).unknownCount,2)
})
test('latest prompt spans requests and compression, but not gaps, bad rows or unknown events',async()=>{
  const records=[call(0),input(1),input(2),call(3),{source:'SYSTEM',type:'COMPRESSION',step_index:4},
    call(5),call(7),input(8),call(9),'{',call(10),input(11),{step_index:12,type:'OTHER'},call(13)]
  const s=await parseSession('S01',records.map(r=>typeof r==='string'?r:JSON.stringify(r)),()=>[],new Map())
  assert.deepEqual(s.turns.map(t=>t.promptStep),[undefined,2,2,undefined,8,undefined,undefined])
  const data=usage([s])
  assert.equal(data.unknownCount,4)
  assert.equal(data.prompts.length,2)
  assert.equal(data.prompts[0].index,2)
  assert.doesNotMatch(JSON.stringify(data),/PRIVATE/)
})

test('local calendar days and model groups reconcile with measured totals and weighted rates',()=>{
  const turn=(uncachedInput,cacheRead,extra={})=>({status:'done',model:'m',uncachedInput,cacheRead,...extra})
  const a=new Date(2026,11,23,23,59).toISOString(),b=new Date(2026,11,24,0,1).toISOString()
  const sessions=[
    {id:'A',turns:[turn(100,900,{time:a,promptStep:0}),turn(200,0,{time:b,promptStep:0}),
      turn(110,0,{status:'cancelled'}),turn(null,10),turn(150,0,{status:'failed'})]},
    {id:'B',turns:[turn(0,0,{model:'unknown',promptStep:0}),turn(300,0,{time:b,model:'fast'})]}
  ]
  const data=usage(sessions),total=summarize(sessions.flatMap(s=>s.turns))
  assert.deepEqual(data.days.map(d=>d.key),['2026-12-24','2026-12-23',''])
  assert.deepEqual(data.models.map(r=>[r.key,r.average,r.rate]),[['fast',300,0],['m',150,.75],['unknown',0,null]])
  assert.deepEqual(data.prompts.map(r=>[r.key,r.count,r.index]),[['A #0',2,1],['B #0',1,0]])
  for(const rows of [data.models,data.days,data.prompts]){
    const prompts=rows===data.prompts
    assert.equal(rows.reduce((n,r)=>n+r.uncached,prompts?data.unknown:0),total.uncachedInput)
    assert.equal(rows.reduce((n,r)=>n+r.count,prompts?data.unknownCount:0),total.complete)
  }
  assert.deepEqual(usage([]).models,[])
})
