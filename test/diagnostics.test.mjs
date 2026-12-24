import test from 'node:test'
import assert from 'node:assert/strict'
import { diagnose, summarize } from '../dist/diagnostics.js'

const turn = (step, uncachedInput = 10, cacheRead = 0, extra = {}) => ({
  step, uncachedInput, cacheRead, cacheWrite: 1000, reasoning: null, output: null,
  status:'done', model:'M', boundary:null, time:null, calls:[], results:[], ...extra
})
const session = (turns, id = 'S1') => ({
  id, turns, warnings:[], startKnown:true, coverage:{truncated:0,recovered:0,fullScans:0}
})
const findings = (...turns) => diagnose([session(turns)])[0].findings
const drops = (...turns) => findings(...turns).filter(f => f.rule === 'drop')
test('unknown model prevents same-model inference and missing content has no estimate',()=>{
  const a=turn(1,100,3000,{model:'unknown',results:[{...result,missing:true}]})
  const b=turn(2,3100,0,{model:'unknown'})
  const e=drops(a,b)[0].evidence
  assert.equal(e.modelChanged,null)
  assert.equal(e.highImpact,false)
  assert.equal(findings(a,b).some(f=>f.rule==='carry'),false)
  assert.equal(drops(a,turn(2,3100))[0].evidence.modelChanged,null)
})
const result = {
  attribution:'exact', chars:40000, estimate:10000, otherChars:0, truncated:false,
  success:true, exitCode:0, fingerprint:'SECRET', callIndex:0
}
const read = (step, start, end, overrides = {}) => turn(step, 10, 0, {
  calls:[{category:'read', file:'F1', start, end}], results:[{step:step+1,...result,...overrides}]
})

test('whole reads cover later ranges only within returned bounds',()=>{
  const whole=read(1,undefined,undefined)
  whole.calls[0].whole=true
  const overlap=()=>findings(whole,read(3,10,50)).find(f=>f.rule==='overlap')
  assert.equal(overlap().evidence.overlapLines,41)
  whole.results[0].span={start:1,end:20,total:80}
  assert.equal(overlap().evidence.overlapLines,11)
  whole.results[0].truncated=true
  assert.equal(overlap(),undefined)
})
test('weighted hit rate uses complete pairs only and ignores other fields', () => {
  assert.deepEqual(summarize([turn(1,1,0),turn(2,0,9),turn(3,null,40),turn(4,2,0,{status:'conflict'})]),
    {requests:3,complete:2,cacheRead:9,uncachedInput:1,hitRate:0.9})
  assert.equal(summarize([turn(1,0,0)]).hitRate,null)
})

test('step 29 separates adjacent change from prior normal median', () => {
  const [first,drop] = findings(turn(1,20941),turn(21,2147,26165),turn(23,2437,26263),
    turn(25,4074,28617),turn(27,2494,30642),turn(29,33804))
  assert.equal(first.evidence.total,20941)
  assert.deepEqual([drop.step,drop.previous],[29,27])
  const e = drop.evidence
  assert.deepEqual([e.totalDelta,e.uncachedDelta,e.highImpact,e.baseline,e.baselineDelta],
    [668,31310,true,2465.5,31338.5])
})

test('drop boundaries, concurrent clues, insufficient baseline and continuity', () => {
  const a = turn(1,3000,2000)
  assert.equal(drops(turn(1,3000,1999),turn(2)).length,0)
  assert.equal(drops(a,turn(2,3000,1001)).length,0)
  const e = drops(a,turn(2,2000,1000))[0].evidence
  assert.equal(e.shrink,false)
  assert.equal(e.baselineDelta,null)
  const both = drops(a,turn(2,1999,1000,{model:'N'}))[0].evidence
  assert.ok(both.shrink && both.modelChanged && !both.highImpact)
  for(const extra of [{boundary:'gap'},{status:'cancelled'},{cacheRead:null},{uncachedInput:null}])
    assert.equal(drops(a,turn(2,10,0,extra),turn(3)).length,0)
})

test('startup excludes self, other models, cached starts and missing beginnings', () => {
  const peers = Array.from({length:21},(_,i)=>session([turn(1,21-i)],'S'+i))
  const sample = n => diagnose([...peers.slice(0,n+1),session([turn(1,1,2)]),
    session([turn(1,3,0,{model:'N'})]),{...session([turn(1)]),startKnown:false}])[0].findings[0].evidence
  assert.equal(sample(9).median,null)
  assert.equal(sample(10).median,15.5)
  assert.equal(sample(19).p90,null)
  assert.deepEqual(sample(20),{total:21,cached:false,samples:20,median:10.5,p90:18,percentile:100})
})

test('carry spans subsequent valid turns, excludes the boundary and ranks within visibility', () => {
  for(const end of [turn(9,10,0,{boundary:'compression'}),turn(9,1),turn(9,10,0,{model:'N'}),turn(9,null)]) {
    const list = findings(read(1,1,3),read(3,1,4,{truncated:true,callIndex:null,attribution:'unattributed'}),
      read(5,5,6),turn(7),end,turn(10)).filter(f=>f.rule==='carry')
    assert.deepEqual(list.map(f=>f.evidence.carry),[30000,10000,20000])
    assert.equal(list[2].file,undefined)
    assert.ok(list[2].evidence.truncated)
  }
})

test('union intersections, paging, strong duplicate evidence and safe report projection', () => {
  const first = read(1,1,800)
  first.calls[0].raw = first.raw = 'SECRET'
  const out = diagnose([session([first,read(3,801,1600),read(5,301,1200),read(7,1,800)])])
  assert.ok(!JSON.stringify(out).includes('SECRET'))
  const list = out[0].findings
  assert.deepEqual(list.filter(f=>f.rule==='duplicate').map(f=>f.step),[7])
  assert.equal(list.find(f=>f.rule==='page').step,3)
  assert.equal(list.find(f=>f.rule==='overlap').evidence.overlapLines,900)
})

test('parallel unlinked responses rank as a group, with truncated responses separate', () => {
  const t = turn(1,10,0,{
    calls:['F1','F2','F3'].map(file=>({category:'read',file,whole:true})),
    results:[2,3,4].map(step=>({...result,step,truncated:step===4,attribution:'unattributed',callIndex:null}))
  })
  const list = findings(t,turn(5)).filter(f=>f.rule==='carry')
  assert.deepEqual(list.map(f=>[f.file,f.evidence.chars,f.evidence.carry]),[
    [undefined,80000,20000],[undefined,40000,10000]
  ])
})

test('inferred reads keep previous attempts and tentative ranges across repeat checks', () => {
  const inferred = (step,start=1,end=10) => read(step,start,end,{attribution:'inferred'})
  const list = findings(inferred(1),inferred(3),inferred(5,11,20),inferred(7,8,17),
    turn(9,10,0,{calls:[{category:'write',file:'F1'}]}),inferred(10),
    {...inferred(12),boundary:'compression'},{...inferred(14),results:[]},inferred(16))
    .filter(f=>f.file && f.rule!=='carry')
  assert.ok(list.every(f=>f.confidence==='uncertain'))
  assert.deepEqual(list.map(f=>[f.rule,f.previous]),[
    ['uncertain',undefined],['suspectedDuplicate',1],['page',3],['overlap',5],['modified',7],
    ['restored',10],['attempt',12],['uncertain',14]
  ])
  assert.equal(list[3].evidence.overlapLines,10)
})

test('writes, compression, missing evidence, offsets and truncated results prevent duplicate claims', () => {
  for(const [rule,next] of [
    ['modified',[turn(3,10,0,{calls:[{category:'write',file:'F1'}]}),read(4,1,3)]],
    ['restored',[{...read(3,1,3),boundary:'compression'}]],
    ['attempt',[{...read(3,1,3),results:[]}]],
    ['uncertain',[read(3,1,3,{truncated:true})]],
    ['suspectedDuplicate',[read(3,1,3,{attribution:'inferred'})]],
    ['uncertain',[read(3,1,3,{attribution:'unattributed',callIndex:null})]],
    ['uncertain',[{...read(3,1,3),calls:[{category:'read',file:'F1',offset:0}]}]]
  ]) {
    const list = findings(read(1,1,3),...next)
    assert.ok(list.some(f=>f.rule===rule),rule)
    assert.ok(!list.some(f=>f.rule==='duplicate'))
  }
})

test('only contributing ranges affect overlap confidence',()=>{
  const list=findings(read(1,1,100,{attribution:'inferred'}),read(3,201,300),read(5,251,350),
    read(7,81,220),read(9,400,420)).filter(f=>['page','overlap'].includes(f.rule))
  assert.deepEqual(list.map(f=>[f.rule,f.confidence,f.evidence.overlapLines]),[
    ['page','uncertain',0],['overlap','measured',50],['overlap','uncertain',40],['page','measured',0]])
})
test('suspected repeats require equal complete text and uninterrupted reads',()=>{
  const tentative=(step,extra={})=>read(step,1,3,{attribution:'inferred',...extra})
  for(const pair of [[tentative(1),read(3,1,3)],[tentative(1),tentative(3)]]){
    const hit=findings(...pair).find(f=>f.rule==='suspectedDuplicate')
    assert.equal(hit.previous,1)
    assert.equal(hit.confidence,'uncertain')
  }
  for(const next of [tentative(3,{fingerprint:'different'}),tentative(3,{truncated:true}),
    {...tentative(3),boundary:'gap'},tentative(3,{success:false}),tentative(3,{span:{start:2,end:3,total:3}})]){
    assert.ok(!findings(tentative(1),next).some(f=>['duplicate','suspectedDuplicate'].includes(f.rule)))
  }
})
