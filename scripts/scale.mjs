import {DIAGNOSTICS_VERSION,SCHEMA_VERSION} from '../dist/versions.js'
import assert from 'node:assert/strict'
import {parseDsh} from '../dist/adapters/dsh/parser.js'
import {parseCodex} from '../dist/adapters/codex/parser.js'
import {parseSession} from '../dist/parser.js'
import {diagnose,summarize} from '../dist/diagnostics.js'
import {render} from '../dist/render.js'

const count=10000
const content='中文'.repeat(5000)
function* events(){
  for(let i=0;i<count;i++){
    yield JSON.stringify({step_index:i*2,source:'MODEL',type:'PLANNER_RESPONSE',status:'DONE',
      model:'models/GPT_5_NANO',input_tokens:200,cache_read_tokens:2000,tool_calls:[{name:'run_command',id:'a'}]})
    yield JSON.stringify({step_index:i*2+1,source:'MODEL',type:'GENERIC',status:'DONE',tool_call_id:'a',content})
  }
}
const start=performance.now()
const sessions=diagnose([await parseSession('S01',events(),()=>[],new Map())])
const [s]=sessions
assert.deepEqual(s.warnings,[])
assert.equal(s.turns.length,count)
assert.ok(s.turns.every(t=>t.results[0].estimate===6667 && t.results[0].attribution==='exact'))
const findings=s.findings.filter(f=>f.rule==='carry')
assert.equal(findings.length,count)
assert.equal(findings[0].evidence.carry,(count-1)*6667)
const summary=summarize(s.turns)
const html=render({sessions,summary,warnings:[],demo:false,days:null,sources:['antigravity'],warnings:[],schemaVersion:SCHEMA_VERSION,diagnosticsVersion:DIAGNOSTICS_VERSION})
assert.ok(!html.includes(content))
console.log({requests:count,characters:count*content.length,htmlBytes:Buffer.byteLength(html),
  elapsedMs:Math.round(performance.now()-start),peakMiB:Math.round(process.resourceUsage().maxRSS/1024)})

function* codexEvents(){
  yield JSON.stringify({type:'session_meta',payload:{id:'synthetic'}})
  yield JSON.stringify({type:'turn_context',payload:{model:'o3'}})
  const usage=n=>({input_tokens:n*100,cached_input_tokens:n*80,output_tokens:n*10,reasoning_output_tokens:n*5,total_tokens:n*110})
  for(let n=1;n<=count;n++){
    const snapshot=JSON.stringify({type:'event_msg',payload:{type:'token_count',info:{last_token_usage:usage(1),total_token_usage:usage(n)}}})
    yield snapshot
    if(n%100===0)yield snapshot
  }
}
const codexStart=performance.now()
const codex=await parseCodex('S02',codexEvents())
assert.equal(codex.warnings.length,1)
assert.equal(codex.warningCounts['duplicate-usage'],count/100)
assert.ok(codex.warnings.every(w=>w==='duplicate-usage'))
assert.deepEqual(summarize(codex.turns),{requests:count,complete:count,uncachedInput:count*20,cacheRead:count*80,hitRate:.8})
console.log({codexRequests:count,ignoredDuplicates:codex.warningCounts['duplicate-usage'],elapsedMs:Math.round(performance.now()-codexStart)})

function* dshEvents(){
  yield JSON.stringify({type:'session',version:4,id:'synthetic'})
  const usage={inputTokens:20,outputTokens:10,cacheReadTokens:80,cacheWriteTokens:2,totalTokens:112}
  for(let seq=1;seq<=count;seq++){
    const message={id:String(seq),source:{model:'deepseek-flash'}}
    yield JSON.stringify({type:'assistant/message',seq,data:{message,usage}})
    yield JSON.stringify({type:'tool/call',data:{name:'pwsh',callId:message.id}})
    yield JSON.stringify({type:'tool/result',data:{message:{toolCallId:message.id,content:'synthetic'}}})
  }
}
const dshStart=performance.now()
const dsh=await parseDsh('S03',dshEvents())
assert.deepEqual(dsh.warnings,[])
assert.deepEqual(summarize(dsh.turns),summarize(codex.turns))
assert.ok(dsh.turns.every(t=>t.results.length===1&&t.results[0].attribution==='exact'))
console.log({dshRequests:count,elapsedMs:Math.round(performance.now()-dshStart)})
