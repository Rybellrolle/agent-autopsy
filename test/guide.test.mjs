import test from 'node:test'
import assert from 'node:assert/strict'
import {guide} from '../dist/guide.js'

test('cache clues use measured shares, baseline and observed boundaries',()=>{
  const sample={evidence:{beforeTotal:184678,beforeCache:182432,total:186239,cacheRead:0,baseline:3222,seconds:276}}
  const first=guide('drop',sample,true)
  assert.match(first.clue,/98.8%.*0%.*57.8 倍.*4.6 分钟/)
  assert.doesNotMatch(first.clue,/换模型|压缩|过期/)
  const other=guide('check',{evidence:{modelChanged:true,shrink:true,total:0,seconds:null}},true,true)
  assert.match(other.clue,/不同的模型.*压缩.*四成/)
  assert.doesNotMatch(other.clue,/NaN|Infinity|相隔|倍/)
  assert.match(other.action,/换模型/)
})

test('all guides supply bilingual instructions and log-free prompts',()=>{
  const sample={step:12,file:'private',evidence:{tools:'private',chars:5000,estimate:10000,carry:60000,requests:6,total:300,median:150,samples:12}}
  for(const kind of ['drop','check','idle','mediumGap','startup','output','carry','groupOutput','groupCarry','duplicate','suspectedDuplicate','review']){
    const en=guide(kind,sample,false),zh=guide(kind,sample,true)
    for(const item of [en,zh]){
      assert.equal(item.steps.length,3)
      assert.ok(item.title && item.clue && item.why && item.prompt && item.action)
      assert.doesNotMatch(JSON.stringify(item),/private|undefined|NaN|Infinity/)
    }
    const expected=['drop','check','idle','mediumGap'].includes(kind)?['handoff summary','交接摘要']:
      kind==='startup'?['Paste in a new conversation','新开一个对话发送']:
      kind==='output'?['new or existing conversations','新旧对话都能用']:['where this content is available','相关内容就在那段对话里']
    assert.ok(en.where.includes(expected[0]) && zh.where.includes(expected[1]),kind)
    for(const item of [en,zh])assert.ok(!item.prompt.includes(item.where))
    assert.notEqual(en.why,zh.why)
    assert.doesNotMatch(en.clue+zh.clue,/token/i)
    assert.notEqual(en.prompt,zh.prompt)
  }
  assert.match(guide('startup',sample,true).clue,/2 倍/)
  assert.match(guide('carry',sample,true).clue,/5,000.*6 次/)
})
