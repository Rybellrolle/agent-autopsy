import test from 'node:test'
import assert from 'node:assert/strict'
import {matchConversation} from '../dist/conversation.js'
const time='2026-12-11T07:43:48.000Z'
const row=(step_index,type,content)=>({step_index,type,created_at:time,content,source:type==='USER_INPUT'?'USER_EXPLICIT':'MODEL',status:'DONE',input_tokens:8,cache_read_tokens:9})
const request=i=>row(i,'PLANNER_RESPONSE','private model response')
const input=(i,msg)=>row(i,'USER_INPUT','<USER_REQUEST>\n'+msg+'\n</USER_REQUEST>\n<ADDITIONAL_METADATA>secret</ADDITIONAL_METADATA>')
const rows=[input(0,'first'),request(1),row(2,'GENERIC','sensitive tool output'),input(3,'<img onerror=evil()>'),request(4),request(5)]
const session={id:'S01',source:'antigravity',turns:[1,4,5].map(step=>({step,time,uncachedInput:8,cacheRead:9,status:'done'}))}
const match=(data,sessions=[session])=>matchConversation(data.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n'),sessions)
test('maps prompts to the next and continuing requests, preserves event order without model or tool text',()=>{
 const c=match(rows)
 assert.equal(c.id,'S01')
 assert.equal(c.first.text,'first')
 assert.equal(c.frames[1].prompt.text,'<img onerror=evil()>')
 assert.equal(c.frames[1].prompt.number,2)
 assert.deepEqual(c.frames[1].events.map(x=>x.kind),['result','user'])
 assert.equal(c.frames[2].prompt.step,3)
 assert.doesNotMatch(JSON.stringify(c),/secret|private model|sensitive tool/)
})
test('rejects ambiguous, mismatched, stale and duplicate records',()=>{
 assert.equal(match(rows,[{...session,source:'dsh'}]),null)
 assert.equal(match(rows,[session,{...session,id:'S02',source:'dsh'}]).id,'S01')
 assert.equal(match(rows,[session,{...session,id:'S02'}]),null)
 for(const change of [{input_tokens:9},{created_at:'2026-12-10T00:00:00Z'},{step_index:15},{status:'ERROR'}]){
  assert.equal(match(rows.map(x=>x.step_index===4?{...x,...change}:x)),null)
 }
 assert.equal(match(rows.slice(0,-1)),null)
 assert.equal(match([...rows,rows[1]]),null)
 assert.equal(match([...rows,input(6,'newer'),request(7)]).frames.length,3)
})
test('never associates through missing steps or malformed input, and marks truncated prompts',()=>{
 for(const bad of ['{',undefined]){
  const c=match(rows.map(x=>x.step_index===3?bad:x).filter(Boolean))
  assert.equal(c.frames[1].prompt,null)
  assert.equal(c.frames[1].gap,true)
 }
 const c=match(rows.map(x=>x.step_index===3?{...x,truncated_fields:['content']}:x))
 assert.equal(c.frames[1].prompt.truncated,true)
})
test('all intervening prompts are retained and metadata-only events are not exposed',()=>{
 const c=match(rows.map(x=>x.step_index===2?input(2,'follow up'):x))
 assert.equal(c.frames[1].events[0].message.text,'follow up')
 const empty=match(rows.map(x=>x.step_index===3?row(3,'USER_INPUT','<ADDITIONAL_METADATA>secret</ADDITIONAL_METADATA>'):x))
 assert.equal(empty.frames[1].prompt.text,'')
})

test('request index verifies the full prefix without retaining messages',()=>{
  const text=rows.map(r=>JSON.stringify(r)).join('\n')
  assert.deepEqual(matchConversation(text,[session],false),{id:'S01',first:null,frames:[]})
  assert.equal(matchConversation(text,[session,{...session,id:'S02'}],false),null)
})

import {codexLog} from '../scripts/codexFixture.mjs'
import {parseCodex} from '../dist/adapters/codex/parser.js'
import {diagnose} from '../dist/diagnostics.js'
import {render,cardData} from '../dist/render.js'

const encode=items=>items.map(x=>JSON.stringify(x)).join('\n')
const sample=await parseCodex('S01',encode(codexLog()).split('\n'))
const lookup=(items,sessions=[sample])=>matchConversation(encode(items),sessions)
test('Codex confirms only visible pairs and excludes private data from the report, index and card',()=>{
 const items=codexLog()
 const c=lookup(items)
 assert.match(c.frames[0].prompt.text,/Fictional question/)
 assert.equal(c.frames[0].answer.text,'Fictional answer')
 assert.doesNotMatch(JSON.stringify(c),/HIDDEN-|fictional-turn/)
 const sessions=diagnose([sample])
 const report={sources:['codex'],sessions,summary:sessions[0].summary,warnings:[],demo:false}
 for(const data of [JSON.stringify(report),render(report),JSON.stringify(cardData(report)),JSON.stringify(matchConversation(encode(items),[sample],false))])
   assert.doesNotMatch(data,/Fictional question|Fictional answer|HIDDEN-|fictional-turn/)
})
test('Codex rejects ambiguous, wrong source, short or changed request prefixes',()=>{
 const items=codexLog()
 assert.equal(lookup(items,[sample,{...sample,id:'S02'}]),null)
 assert.equal(lookup(items,[{...sample,source:'antigravity'}]),null)
 assert.equal(lookup(items.slice(0,11)),null)
 for(const change of [{time:null},{step:1},{reasoning:9},{output:9},{cacheRead:1},{model:'o4-mini'},{promptStep:99}])
   assert.equal(lookup(items,[{...sample,turns:[{...sample.turns[0],...change}]}]),null)
 assert.equal(lookup([...items,items[1]]).frames.length,1)
})
test('Codex withholds unconfirmed roles, task conflicts, cancellations and hidden answers',()=>{
 for(const mutate of [
   x=>x[4].payload.turn_id='different',
   x=>x[10].payload.turn_id='different',
   x=>x[5]={type:'event_msg',payload:{type:'turn_aborted'}},
   x=>x[10].payload.usage={},
 ]){
   const data=codexLog()
   mutate(data)
   assert.doesNotMatch(JSON.stringify(lookup(data)),/Fictional|HIDDEN-/)
 }
 const items=codexLog()
 delete items[4].payload.item.client_id
 items[9].payload.content[0].text='HIDDEN-UNCONFIRMED'
 assert.equal(lookup(items).frames[0].prompt,null)
 assert.equal(lookup(items).frames[0].answer,null)
})

test('Codex progress and final answer attach to separate requests of the same task',async()=>{
 const items=codexLog()
 const next=codexLog().slice(8)
 items.pop()
 items[8].payload.item.phase=items[9].payload.phase='commentary'
 items[8].payload.item.content[0].text=items[9].payload.content[0].text='Progress only'
 const info=next[3].payload.info
 info.total_token_usage=Object.fromEntries(Object.entries(info.last_token_usage).map(([k,v])=>[k,v*2]))
 items.push(structuredClone(items.at(-1)),...next)
 const s=await parseCodex('S01',encode(items).split('\n'))
 const c=lookup(items,[s])
 assert.equal(c.frames.length,2)
 assert.equal(c.frames[0].commentary,true)
 assert.equal(c.frames[0].answer.text,'Progress only')
 assert.equal(c.frames[1].commentary,false)
 assert.equal(c.frames[1].answer.text,'Fictional answer')
 assert.equal(c.frames[1].prompt,c.frames[0].prompt)
})
