import test from 'node:test'
import assert from 'node:assert/strict'
import { render, cardData } from '../dist/render.js'

const summary = {requests:1,complete:1,cacheRead:0,uncachedInput:50,hitRate:0}
const session = {id:'S01',summary,warnings:[],findings:[{rule:'attempt',file:'F01'}],
  turns:[{model:'</script><script>evil()</script>', step:1}]}
const report = {demo:true,summary,warnings:[],sessions:[session]}
test('offline document protects embedded JSON, contains bilingual UI and executable standalone JS',()=>{
  const html = render(report)
  assert.match(html,/default-src 'none'/)
  assert.doesNotMatch(html,/innerHTML|<script>evil|\bfetch\(|\bsrc=/)
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
  assert.equal(scripts.length,2)
  assert.deepEqual(JSON.parse(scripts[0][1]),report)
  assert.doesNotThrow(()=>new Function(scripts[1][1]))
  for(const label of ['Session','会话','createElementNS','toDataURL','image/png','clipboard']) assert.ok(html.includes(label),label)
})

test('real viewer excludes synthetic messages and suspected reads from the share card',()=>{
  const real={...report,demo:false,sessions:[{...session,findings:[{rule:'suspectedDuplicate'}]}]}
  const html=render(real)
  assert.doesNotMatch(html,/Review the example module|sample build|\/demo\/example\.ts|DEMO_BUILD/)
  assert.equal(cardData(real).duplicates,0)
  assert.equal(html.match(/<script[ >]/g).length,2)
})
test('card only contains aggregate values and controlled flags',()=>{
  const safe = {demo:true,sessions:1,requests:1,hitRate:0,input:50,duplicates:0,drops:0}
  assert.deepEqual(cardData(report),safe)
  assert.deepEqual(cardData({...report,sessions:[session,{...session,findings:[{rule:'duplicate'},{rule:'drop'}]}]},0),safe)
  assert.deepEqual(cardData({...report,sessions:[{...session,findings:[{rule:'duplicate'},{rule:'drop'}]}]}),{...safe,duplicates:1,drops:1})
})
