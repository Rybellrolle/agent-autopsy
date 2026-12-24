import test from 'node:test'
import assert from 'node:assert/strict'
import {recommend} from '../dist/recommendations.js'
import {diagnose} from '../dist/diagnostics.js'

const f=(rule,evidence={},step=1)=>({rule,step,evidence})
const plan=(...findings)=>recommend([{id:'S01',findings}],true)
const carry=(estimate,requests,extra={})=>f('carry',{estimate,requests,carry:estimate*requests,attribution:'exact',truncated:false,...extra})
test('no recommendations without actionable evidence',()=>{
  const r=plan(f('startup',{total:90000,samples:9,median:null}),f('attempt'),f('modified'),f('page'),carry(9999,3),carry(20000,4,{truncated:true}))
  assert.deepEqual(r.items,[])
  assert.equal(r.markdown,'')
})
test('unassigned groups have their own cards but never generate project rules',()=>{
  const r=plan(f('uncertain',{attribution:'unattributed'}),carry(20000,4,{attribution:'unattributed'}))
  assert.deepEqual(r.items.map(i=>i.kind),['groupOutput','groupCarry','review'])
  assert.match(r.items[0].metric,/合计/)
  assert.equal(r.markdown,'')
})
test('snapshot-sized group totals include each complete unassigned result once',()=>{
  const sizes=[2479,2571,2548,2578]
  const results=sizes.map(estimate=>({estimate,chars:estimate*4,otherChars:0,truncated:false,attribution:'unattributed',callIndex:null}))
  results.push({...results[0],truncated:true,estimate:50000})
  const turns=Array.from({length:7},(_,step)=>({step,status:'done',model:'M',uncachedInput:1,cacheRead:0,calls:[],results:step?[]:results}))
  const report=diagnose([{id:'S',turns,coverage:{},warnings:[],startKnown:false}])
  const [output,burden]=recommend(report,false).items
  assert.deepEqual([output.kind,output.count,output.sample.evidence.estimate,output.sample.file],['groupOutput',1,10176,undefined])
  assert.deepEqual([burden.kind,burden.count,burden.sample.evidence.carry],['groupCarry',1,61056])
})
test('group by issue, select strongest evidence, sort and export only fixed rules',()=>{
  const r=plan(f('duplicate',{attribution:'exact'}),f('drop',{highImpact:true,seconds:20,uncachedDelta:2500}),
    f('drop',{highImpact:true,seconds:30,uncachedDelta:40000,tools:'secret'},29),carry(10000,3),
    f('startup',{total:15000,samples:10,median:10000}))
  assert.equal(r.items.length,4)
  const merged=r.items.find(i=>i.kind==='output')
  assert.equal(merged.count,1)
  assert.match(merged.metric,/10,000.*30,000/)
  assert.equal(r.items[0].kind,'drop')
  assert.equal(r.items[0].sample.step,29)
  assert.equal(r.items[0].count,2)
  assert.match(r.markdown,/上下文使用规范/)
  assert.doesNotMatch(r.markdown,/S01|secret|40000/)
  assert.equal(new Set(r.markdown.split('\n').filter(x=>x.startsWith('- '))).size,5)
})
test('model switches and shrinking input prompt checks without speculative rules',()=>{
  const r=plan(f('drop',{modelChanged:true,shrink:true,highImpact:false}))
  assert.equal(r.markdown,'')
  assert.match(r.items[0].action,/模型/)
})
test('English and Chinese reflect scoped evidence and respect thresholds',()=>{
  const a={id:'S01',findings:[carry(10000,1)]},b={id:'S02',findings:[carry(5000,6),f('startup',{total:14999,samples:12,median:10000})]}
  assert.deepEqual(recommend([b],false).items.map(x=>x.kind),['carry'])
  assert.match(recommend([a],false).markdown,/Context/)
  assert.equal(recommend([a,b],true).items.length,2)
})

test('suspected repeats stay out of rules and review exports',()=>{
  const r=plan(f('suspectedDuplicate',{attribution:'inferred'}))
  assert.equal(r.items[0].kind,'suspectedDuplicate')
  assert.equal(r.items[0].rule,'')
  assert.equal(r.review,'')
  assert.equal(r.markdown,'')
})

test('review counts every carry hit before output cards merge',()=>{
  for(const zh of [true,false])for(const extra of [false,true]){
    const findings=[carry(22000,5),carry(10000,3)]
    if(extra)findings.push(carry(6000,8))
    const {items,review,markdown}=recommend([{id:'private',findings}],zh)
    assert.equal(items.length,extra?2:1)
    assert.equal(items[0].count,2)
    if(extra)assert.equal(items[1].count,1)
    assert.equal(markdown.split('\n').filter(line=>line.startsWith('- ')).length,2)
    assert.deepEqual(review.split('\n').filter(line=>line.startsWith('- ')),zh?
      ['- 单次返回内容较多：2 次','- 长结果后还有多次请求：'+findings.length+' 次']:
      ['- Long results: 2','- Long results followed by several requests: '+findings.length])
    if(!zh)assert.doesNotMatch(review,/[【】\u4e00-\u9fff]/)
  }
})

test('review prompts contain only eligible category counts in both languages',()=>{
  const drop=f('drop',{highImpact:true,seconds:20,tools:'private-tool',uncachedDelta:12345})
  const session={id:'private-session',findings:[{...drop,file:'private.txt'},drop,carry(20000,4,{attribution:'unattributed'})]}
  for(const zh of [true,false]){
    const {review}=recommend([session],zh)
    assert.ok(review.startsWith(zh?'本轮只读不改文件':'Read only'))
    assert.ok(review.includes(zh?'无需入规':'No rule needed'))
    assert.ok(review.includes(zh?'停下':'stop'))
    assert.ok(review.includes(zh?'代价':'trade-offs'))
    assert.doesNotMatch(review,/private|AGENTS|12345|\.md/)
    assert.equal(review.split(zh?'【报告摘要开始】\n':'[Report summary start]\n')[1].split(zh?'\n【报告摘要结束】':'\n[Report summary end]')[0],
      zh?'- 一分钟内复用量明显下降：2 次':'- Less input reused within a minute: 2')
    assert.equal(recommend([{...session,findings:session.findings.slice(2)}],zh).review,'')
  }
})

test('distinct strongest results keep separate cards even at the same step',()=>{
  const r=plan(carry(20000,1),carry(11000,6))
  assert.deepEqual(r.items.map(i=>i.kind),['output','carry'])
})

test('cache examples cover impact, rate decline, intervals and frequent sessions',()=>{
  const drop=(uncachedDelta,cacheRead,seconds,step=1)=>f('drop',{
    highImpact:true,uncachedDelta,beforeTotal:50000,beforeCache:40000,total:50000,cacheRead,seconds
  },step)
  const sessions=[
    [drop(44000,2000,20)], [drop(40000,0,30)], [drop(30000,10000,0)],
    [drop(30000,10000,59)], [drop(30000,10000,12),drop(31000,9000,22,2)],
    [drop(32000,8000,33)]
  ].map((findings,i)=>({id:'S'+i,findings}))
  const card=recommend(sessions,true).items[0]
  assert.equal(card.count,7)
  assert.equal(card.sessionCount,6)
  assert.deepEqual(card.examples.map(h=>h.id),['S0','S1','S2','S3','S4'])
  assert.equal(card.examples[0].sample,card.sample)
  const local=recommend([sessions[4]],false).items[0]
  assert.equal(local.sessionCount,1)
  assert.deepEqual(local.examples.map(h=>h.sample.step),[2,1])
})

test('carry-only hits retain their own priority and ranking',()=>{
  const a=carry(22000,5),b=carry(18000,1),c=carry(6000,8)
  const [card,other]=plan(a,b,c).items
  assert.equal(card.count,2)
  assert.deepEqual(card.examples.map(h=>h.sample),[a,b])
  assert.equal(other.priority,1)
  assert.deepEqual(other.examples.map(h=>h.sample),[c])
  assert.match(card.rule,/^- .+\n- .+/)
  assert.equal(card.sessionCount,1)
})

test('cache gap boundaries preserve impact but change priority',()=>{
  for(const [seconds,kind,priority] of [[59,'drop',0],[60,'mediumGap',1],[300,'mediumGap',1],[301,'idle',2],[null,'check',2]]){
    const [card]=plan(f('drop',{highImpact:true,seconds})).items
    assert.deepEqual([card.kind,card.priority],[kind,priority])
  }
})
test('whole-file duplicates outrank one-line duplicates',()=>{
  const whole=f('duplicate',{whole:true,attribution:'exact'})
  assert.equal(plan(f('duplicate',{overlapLines:1,attribution:'exact'}),whole).items[0].sample,whole)
})
test('each remaining category keeps all small sets and caps large sets at five',()=>{
  for(const sample of [f('uncertain',{attribution:'unattributed'}),f('duplicate',{attribution:'exact'}),
    f('startup',{total:200,samples:12,median:100}),f('drop',{highImpact:false}),carry(11000,1),carry(6000,6)]){
    for(const count of [1,4,8]){
      const hits=Array.from({length:count},(_,step)=>({...sample,step}))
      const card=plan(...hits).items[0]
      assert.equal(card.count,count)
      assert.equal(new Set(card.examples.map(x=>x.sample)).size,Math.min(5,count))
    }
  }
})
