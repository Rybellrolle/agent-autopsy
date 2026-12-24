import test from 'node:test'
import assert from 'node:assert/strict'
import {explain} from '../dist/explain.js'

const read=(rule,evidence={},confidence='measured')=>({rule,evidence,step:190,previous:188,confidence})
const drop=read('drop',{beforeTotal:184678,total:186239,beforeCache:182432,cacheRead:0,uncachedDelta:183993,
  totalDelta:1561,modelChanged:false,shrink:false,seconds:276,baseline:3222,baselineDelta:183017,highImpact:true})
test('real example separates total, uncached, rate, time and comparison with typical requests',()=>{
 const {what,impact,action}=explain(drop,true)
 for(const n of ['98.78%','0%','4 分 36 秒'])assert.ok(what.includes(n),what)
 for(const n of ['1,561','2,246','186,239','183,993','3,222','183,017'])assert.ok(impact.includes(n),impact)
 assert.doesNotMatch(impact+action,/额度|可节省量|仅凭时间间隔/)
 assert.doesNotMatch(JSON.stringify(explain(drop,false)),/quota use|savings|Timing alone/)
 assert.doesNotMatch(what+action,/已过期|导致|故障/)
})
test('simultaneous clues, zero denominator and negative change are not a cache loss bill',()=>{
 const f=read('drop',{...drop.evidence,modelChanged:true,shrink:true,total:0,cacheRead:0,totalDelta:-184678,uncachedDelta:-2246,baseline:null,baselineDelta:null,seconds:null})
 const {what,impact}=explain(f,true)
 assert.match(what,/模型切换/)
 assert.match(what,/缩减/)
 assert.match(impact,/减少了 2,246/)
 assert.doesNotMatch(what+impact,/NaN|Infinity|0 秒|增多|0%$/)
})
test('Chinese summaries keep technical terms and arithmetic in the evidence',()=>{
 const e={beforeTotal:210039,total:213023,beforeCache:202464,cacheRead:18756,seconds:19}
 const info=explain(read('drop',e),true)
 assert.match(info.plain.what,/总量差不多/)
 assert.match(info.plain.impact,/旧内容/)
 assert.match(info.impact,/186,692/)
 assert.match(explain(read('drop',{...e,seconds:7200}),true).plain.action,/休息/)
 assert.match(explain(read('drop',{...e,total:20000}),true).plain.impact,/没有增加/)
 const group=explain(read('carry',{chars:41222,requests:6,carry:61056,estimate:10176,attribution:'unattributed'}),true)
 assert.match(group.plain.what,/合起来/)
 assert.match(group.plain.impact,/看不出/)
 assert.match(group.impact,/61,056/)
 for(const item of [info,group])assert.doesNotMatch(JSON.stringify(item.plain),/Token|中位数|复用|携带量|×|未归属|未缓存/)
})
test('startup distinguishes unknown first request, small cohorts and meaningful median',()=>{
 const startup=e=>explain(read('startup',e),true)
 assert.match(startup({total:null}).what,/无法确认/)
 assert.match(startup({total:50000,samples:9,cached:false,median:null}).impact,/不足/)
 assert.match(startup({total:15000,samples:15,cached:true,median:10000}).impact,/50%/)
 assert.doesNotMatch(startup({total:8,samples:10,cached:false,median:0}).impact,/Infinity|NaN/)
})
test('tool burden accounts for later requests, grouping, covered text and zero retention window',()=>{
 const e={chars:40000,estimate:10000,requests:3,carry:30000,truncated:true,otherChars:2,attribution:'unattributed'}
 const {what,impact}=explain(read('carry',e),true)
 assert.match(what,/截断/)
 assert.match(what,/组/)
 assert.match(impact,/30,000/)
 assert.match(impact,/2 个字符/)
 assert.match(explain(read('carry',{...e,requests:0,carry:0}),true).impact,/没有后续/)
})
test('all file situations have distinct bilingual explanations and evidence boundaries',()=>{
 const rules=['duplicate','overlap','page','modified','restored','attempt','uncertain']
 for(const zh of [true,false]){
  const rows=rules.map(rule=>explain(read(rule,{start:1,end:100,overlapLines:40,attribution:'exact'}),zh))
  for(const field of ['what','impact','action']){
   assert.equal(new Set(rows.map(x=>x[field])).size,rules.length)
   for(const row of rows)assert.ok(row[field]&&!/undefined|NaN|null/.test(row[field]))
  }
  assert.match(rows[1].impact,/40/)
  for(const row of rows)assert.doesNotMatch(row.impact,/不能|无法|Savings are unknown|Neither a redundant read/)
 }
 assert.match(explain(read('uncertain',{attribution:'unattributed'}),true).what,/无法/)
 assert.match(explain(read('overlap',{overlapLines:5,attribution:'inferred'},'uncertain'),true).what,/推断/)
})
