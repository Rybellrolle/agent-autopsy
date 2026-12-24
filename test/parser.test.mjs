import {diagnose} from '../dist/diagnostics.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSession } from '../dist/parser.js'

const request = (step_index, tool_calls=[], extra={}) => ({step_index, source:'MODEL', type:'PLANNER_RESPONSE',
  status:'DONE', model:'gemini-4-hydrogen-medium', input_tokens:200, cache_read_tokens:0, tool_calls, ...extra})
const read = {name:'read_file', args:{Path:'C:\\secret\\file', StartLine:1, EndLine:800}}
const result = (step_index, extra={}) => ({source:'MODEL', type:'GENERIC', step_index, status:'DONE', content:'secret', ...extra})
const cut = step => result(step, {truncated_fields:['content']})
const lines = events => events.map(e => typeof e === 'string' ? e : JSON.stringify(e))
const parse = (events, full=[]) => parseSession('S01', lines(events), () => lines(full), new Map())
const spanRead=(start,end)=>({name:'read_file',args:{Path:'private',StartLine:start,EndLine:end}})
const header=(range)=>'Created At: 2026-01-01T00:00:00Z\nCompleted At: 2026-01-01T00:00:01Z\nShowing lines '+range+' of 40\nprivate'
test('reordered parallel ranges and command exits are inferred after recovery',async()=>{
  const s=await parse([request(0,[spanRead(1,10),spanRead(11,80),{name:'run_command'}]),
    cut(1),result(2,{exit_code:1}),result(3,{content:header('1-10')})],[result(1,{content:header('11-40')})])
  assert.deepEqual(s.turns[0].results.map(r=>[r.callIndex,r.matchReason,r.attribution]),
    [[1,'range','inferred'],[2,'commandExit','inferred'],[0,'range','inferred']])
  assert.doesNotMatch(JSON.stringify(s),/private|Showing lines/)
})
test('no inference on tied calls, competing returns, embedded text or mismatched groups',async()=>{
  const a=spanRead(1,10),b=spanRead(11,20),x={content:header('1-10')}
  for(const [calls,rows] of [
    [[a,a],[result(1,x),result(2)]],[[a,b],[result(1,x),result(2,x)]],
    [[a,b],[result(1,{content:'quoted\n'+x.content}),result(2)]],
    [[a,b],[result(1,x)]],[[a,b],[result(1,{...x,tool_call_id:'unknown'}),result(2)]],
    [[a,b],[result(1,x),result(2),result(2)]]
  ]){
    const s=await parse([request(0,calls),...rows])
    assert.ok(s.turns[0].results.every(r=>r.callIndex===null))
  }
})
test('only a verified unique full result ID can restore exact attribution',async()=>{
  const created_at='2026-01-01T00:00:00Z'
  const main=[request(0,[{...read,id:'a'},{...read,id:'b'}]),{...cut(1),created_at},result(2)]
  const full=result(1,{created_at,tool_call_id:'b'})
  assert.equal((await parse(main,[full])).turns[0].results[0].callIndex,1)
  for(const rows of [[full,full],[{...full,created_at:null}],[{...full,status:'ERROR'}]]){
    assert.equal((await parse(main,rows)).turns[0].results[0].callIndex,null)
  }
})
test('reject conflicting recovery IDs and retain missing data flags',async()=>{
  const s=await parse([request(0,[{...read,id:'a'}]),{...cut(1),tool_call_id:'a'},
    request(2,[read]),result(3,{content:null})],[result(1,{tool_call_id:'b'})])
  assert.equal(s.coverage.recovered,0)
  assert.equal(s.turns[1].results[0].missing,true)
})

test('unique no-ID reads compare body text without volatile envelope times',async()=>{
  const body=header('1-10')
  for(const suffix of ['',' ']){
    const s=await parse([request(0,[spanRead(1,10)]),result(1,{content:body}),
      request(2,[spanRead(1,10)]),result(3,{content:body.replaceAll('2026-01-01','2026-01-02')+suffix})])
    const report=diagnose([s])[0]
    assert.equal(report.findings.some(f=>f.rule==='suspectedDuplicate'),!suffix)
    assert.equal(report.findings.some(f=>f.rule==='duplicate'),false)
    assert.doesNotMatch(JSON.stringify(report),/private|fingerprint/)
  }
})

test('truncation markers can make the visible string longer than full text',async()=>{
  const s=await parse([request(0,[read]),result(1,{content:'abc…[cut]',truncated_fields:['content']})],[result(1,{content:'abcd'})])
  assert.equal(s.coverage.recovered,1)
  assert.equal(s.turns[0].results[0].chars,4)
})

test('full log scanned once in arbitrary order without importing usage', async () => {
  let scans=0
  const s = await parseSession('S01',lines([request(0,[read]),cut(1),request(2,[read]),cut(3)]),
    async function* () { scans++; yield* lines([result(3),request(8),result(1,{content:'abcd中文한🙂'})]) }, new Map())
  assert.equal(scans,1)
  assert.deepEqual(s.coverage,{fullScans:1,truncated:2,recovered:2})
  assert.equal(s.turns.length,2)
  const r=s.turns[0].results[0]
  assert.deepEqual([r.chars,r.estimate,r.otherChars,r.truncated,r.attribution,r.success],[8,3,1,false,'inferred',true])
  assert.ok(r.fingerprint)
  assert.doesNotMatch(JSON.stringify(s), /secret/)
})

test('unavailable, duplicate, wrong type, still cut and partial full scans retain visible data',async () => {
  for (const full of [[],[result(1),result(1)],[request(1)],[cut(1)],['{'],[result(1,{source:'USER_EXPLICIT'})]]) {
    const s = await parse([request(0,[read]),cut(1)],full)
    const r=s.turns[0].results[0]
    assert.deepEqual([r.chars,r.truncated,r.fingerprint],[6,true,undefined])
    assert.ok(s.warnings.length)
  }
  const s=await parseSession('S01',lines([request(0,[read]),cut(1)]),function*(){yield JSON.stringify(result(1));throw Error('secret')},new Map())
  assert.equal(s.coverage.recovered,0)
  assert.deepEqual(s.warnings,['full-unavailable','full-incomplete','full-discarded'])
  assert.doesNotMatch(JSON.stringify(s), /secret/)
})

test('parallel results require unique IDs, including reordered matches',async () => {
  const calls=[{...read,id:'a'},{name:'run_command',id:'b'}]
  const s=await parse([request(0,calls),result(1,{tool_call_id:'b',exit_code:1}),result(2,{tool_call_id:'a'}),
    request(3,calls),result(4),result(5),request(6,calls),result(7,{tool_call_id:'a'}),result(8,{tool_call_id:'a'}),
    request(9,[calls[0]]),result(10,{tool_call_id:'z'})])
  assert.deepEqual(s.turns.flatMap(t=>t.results.map(r=>r.callIndex)),[1,0,null,null,null,null,null])
  assert.equal(s.turns[0].results[0].success,false)
  assert.equal(s.turns[0].results[1].attribution,'exact')
  assert.equal(s.coverage.fullScans,0)
})

test('media options stay separate from text reads and malformed full lines have their own warning',async()=>{
 const media={name:'read_file',args:{Path:'private',ImageOptions:{}}}
 const s=await parse([request(0,[media]),cut(1),request(2,[media]),result(3)],['{',result(1)])
 assert.deepEqual(s.turns[0].calls,[{category:'media',file:'F01'}])
 assert.deepEqual(s.warnings,['full-malformed'])
 assert.equal(s.coverage.recovered,1)
 assert.ok(!diagnose([s])[0].findings.some(f=>f.rule.includes('uplicate')))
})

test('unknown events and user input end attribution, checkpoint does not imply compression',async () => {
  const s=await parse([request(0,[read]),{step_index:1,source:'USER_EXPLICIT',type:'USER_INPUT'},result(2),
    request(3,[read]),{step_index:4,source:'SYSTEM',type:'CHECKPOINT'},result(5),request(6),
    {step_index:7,source:'SYSTEM',type:'CONTEXT_COMPRESSION'},request(8)])
  assert.equal(s.turns.flatMap(t=>t.results).length,0)
  assert.notEqual(s.turns[2].boundary,'compression')
  assert.equal(s.turns[3].boundary,'compression')
  assert.ok(s.warnings.length)
})

test('invalid usage, cancelled and conflicting requests stay out of normal baseline',async()=>{
  const s=await parse([request(3),'{',request(4,[],{input_tokens:-2,cache_read_tokens:undefined,model:'gemini-secret'}),
    request(5,[],{status:'CANCELED'}),request(6),request(6,[],{input_tokens:8}),request(7,[],{status:'ERROR'}),'{"'])
  assert.equal(s.startKnown,false)
  assert.equal(s.turns[0].cacheRead,0)
  assert.equal(s.turns[0].model,'gemini-4-hydrogen-medium')
  assert.deepEqual([s.turns[1].uncachedInput,s.turns[1].cacheRead,s.turns[1].boundary],[null,null,'gap'])
  assert.deepEqual(s.turns.map(t=>t.status),['done','done','cancelled','conflict','failed'])
  assert.doesNotMatch(JSON.stringify(s), /secret/)
  assert.ok(s.warnings.length)
})

test('one-sided ranges use matching headers and retain ambiguity on collisions',async()=>{
  const start={name:'read_file',args:{Path:'a',StartLine:11}}
  const end={name:'read_file',args:{Path:'b',EndLine:10}}
  const s=await parse([request(0,[start,end],{model:'gpt-5-codex-xhigh'}),
    result(1,{content:header('1-10')}),result(2,{content:header('11-40')}),
    request(3,[start,spanRead(11,40)],{model:'gemini-4-orchestrator'}),
    result(4,{content:header('11-40')}),result(5,{content:header('11-40')})])
  assert.deepEqual(s.turns.map(t=>t.model),['gpt-5-codex-xhigh','gemini-4-orchestrator'])
  assert.ok(!s.warnings.includes('invalid-call'))
  assert.deepEqual(s.turns.map(t=>t.results.map(r=>r.callIndex)),[[1,0],[null,null]])
})
test('malformed ranges block competing matches unless already paired by unique ID',async()=>{
  for(const id of [undefined,'a']){
    const s=await parse([request(0,[{...spanRead(0,8),id},spanRead(1,10)]),
      result(1,{tool_call_id:id}),result(2,{content:header('1-10')})])
    assert.ok(s.warnings.includes('invalid-call'))
    assert.equal(s.turns[0].results[1].callIndex,id?1:null)
  }
})
test('normalize paths lexically and keep partial coordinates unknown',async()=>{
  const s=await parse([request(0,[read,{name:'read_file',args:{Path:'C:/secret/./file',ByteOffset:0}},
    {name:'read_file',args:{Path:'other',StartLine:4}}])])
  const [a,b,c]=s.turns[0].calls
  assert.equal(a.file,'F01')
  assert.equal(a.file,b.file)
  assert.equal(a.start,1)
  assert.equal(b.offset,0)
  assert.ok(!b.whole && !c.whole)
})

test('duplicate main result cannot be recovered or used as evidence',async()=>{
  const s=await parse([request(0,[read]),cut(1),result(1),request(3)],[result(1)])
  const r=s.turns[0].results[0]
  assert.equal(r.attribution,'unattributed')
  assert.equal(r.fingerprint,undefined)
  assert.equal(s.turns[1].boundary,'gap')
  assert.ok(s.warnings.includes('duplicate-step'))
})

test('only explicit mapped parents and known model names survive normalization',async()=>{
  const parents=new Map([['secret','S02'],['other','S03']])
  const run=events=>parseSession('S01',lines(events),()=>[],new Map(),parents)
  const first=request(0,[],{parent_session_id:'secret',model:'gpt-secret',created_at:'secret'})
  const s=await run([first])
  assert.equal(s.parent,'S02')
  assert.equal(s.startKnown,true)
  assert.equal(s.turns[0].time,null)
  assert.doesNotMatch(JSON.stringify(s), /secret/)
  assert.equal((await run([first,request(1,[],{parent_session_id:'other'})])).parent,undefined)
})

test('missing and surplus returns cannot establish a unique group',async()=>{
  const s=await parse([request(0,[read]),result(1),result(2),request(3,[read,read]),result(4)])
  assert.ok(s.warnings.includes('group-mismatch'))
  assert.ok(s.turns.every(t=>t.results.every(r=>r.attribution==='unattributed')))
})

test('known model variants, browser and system messages retain continuity', async()=>{
  const models=['gemini-helium-high','gemini-4-hydrogen-tiered-high','gemini-4-neon-medium']
  const s=await parse([request(0,[{name:'webview_browser'}],{model:models[0]}),
    {step_index:1,source:'SYSTEM',type:'SYSTEM_MESSAGE'}, request(2,[],{model:models[1]}), request(3,[],{model:models[2]})])
  assert.deepEqual(s.turns.map(t=>t.model),models)
  assert.equal(s.turns[0].calls[0].category,'web')
  assert.equal(s.turns[1].boundary,null)
})

test('unique IDs survive partial groups and surplus responses, duplicates stay ambiguous',async()=>{
  const a={...read,id:'a'},b={...read,id:'b'}
  const s=await parse([request(0,[a,b]),result(1,{tool_call_id:'b'}),
    request(2,[a]),result(3),result(4,{tool_call_id:'a'}),
    request(5,[a]),result(6,{tool_call_id:'a'}),result(7,{tool_call_id:'a'})])
  assert.deepEqual(s.turns.flatMap(t=>t.results.map(r=>r.callIndex)),[1,null,0,null,null])
  assert.ok(s.warnings.includes('missing-result')&&s.warnings.includes('surplus-result'))
})
test('normalize model paths conservatively and preserve Unicode counts',async()=>{
  const s=await parse([request(0,[read],{model:' models/GPT_5_NANO '}),result(1,{content:'中文𠀀😀A'}),
    request(2,[],{model:'private/gpt-5-nano'})])
  assert.deepEqual(s.turns.map(t=>t.model),['gpt-5-nano','unknown'])
  const r=s.turns[0].results[0]
  assert.deepEqual([r.chars,r.estimate,r.otherChars],[5,3,1])
})
