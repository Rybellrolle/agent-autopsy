import {ui,report,source,byId,node,t,num,current,currentOnly,copyText,session,timelineBox,diagnostics} from './state.js'
import type {Finding} from '../types.js'
import {recommend as plan} from '../recommendations.js'
import {guide as advice} from '../guide.js'
import {explain as describe} from '../explain.js'
import {explanation} from './labels.js'
import {showConversation} from './messages.js'
import {draw,findings} from './timeline.js'

const drafts=new Map<string,string>()
export function recommendations(){
  const box=byId('plan')
  const scope=plan(ui.single&&current()?[current()]:report.sessions,ui.chinese)
  const {items}=scope
  const markdown=ui.expert?scope.markdown:scope.review
  if(!ui.expert){
    const first=items[0]
    byId('title').textContent=first?.priority===0?t('Start here — ','建议先看这项：')+advice(first.kind,first.sample,ui.chinese).title:
      first?.priority===1?t('A few small changes may help.','有些地方可以顺手优化。'):
      t('No obvious issues in the available records.','现有记录里没发现明显问题。')
  }
  const top=node('div','','row')
  const filter=node('input')
  filter.type='checkbox'
  filter.id='planScope'
  filter.checked=ui.single
  filter.onchange=()=>{ui.single=filter.checked;ui.expanded=false;recommendations();byId('planScope').focus()}
  const choice=node('label','','row')
  const caption=node('span',currentOnly())
  caption.id='planCaption'
  choice.append(filter,caption)
  const jump=node('button',t('Change conversation ↓','换会话 ↓'),'quiet')
  jump.onclick=()=>{
    timelineBox.open=true
    session.focus()
    session.scrollIntoView({block:'center'})
  }
  const generate=node('button',ui.expert?t('Generate rules','生成优化规则'):t('Prepare for AI review','打包给 AI 审阅'),'active')
  generate.id='generate'
  generate.disabled=!markdown
  generate.onclick=()=>{
    const dialog=byId('rules') as HTMLDialogElement
    const text=node('pre',markdown)
    const copy=node('button',ui.expert?t('Copy Markdown','复制 Markdown'):t('Copy review prompt','复制审阅提示词'),'active')
    copy.id='copyRules'
    copy.onclick=()=>copyText(copy,markdown)
    const save=node('button',t('Download .md','下载 .md'))
    save.id='saveRules'
    const note=node('p',t('Ask AI to review this first. Do not paste it directly into a project rules file (such as AGENTS.md). Nothing is sent or edited automatically.','先交给 AI 审阅，不要直接贴进项目规则文件（如 AGENTS.md）。本工具不会自动发送或修改文件。'))
    note.setAttribute('role','status')
    save.onclick=()=>{
      try{
        const link=node('a')
        link.href=URL.createObjectURL(new Blob([markdown],{type:'text/markdown;charset=utf-8'}))
        link.download=ui.expert?'agent-autopsy-rules.md':'agent-autopsy-review.md'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),10000)
      }catch{note.textContent=t('Download unavailable. Copy the text manually.','无法下载，请手动复制文本。')}
    }
    const close=node('button',t('Close','关闭'))
    close.onclick=()=>dialog.close()
    const title=node('h2',ui.expert?t('Suggested rules','建议规则'):t('AI review prompt','给 AI 的审阅提示词'))
    title.id='rulesTitle'
    dialog.replaceChildren(title,note,text,copy,save,close)
    if(!ui.expert)title.after(node('small',t('Paste this into a new conversation in the same project.',
      '在同一项目中新开一个对话，粘贴并发送。'),'promptWhere'))
    dialog.showModal()
  }
  top.append(node('h2',ui.expert?t('Recommended actions','诊断结论与优化建议'):t('What to do first','我现在应该做什么？')),choice,jump,generate)
  box.replaceChildren(top)
  if(!items.length){
    box.append(node('p',!ui.expert?t('No suggestions for this selection. Check coverage for gaps.','当前范围暂无建议，可展开「说明与判断依据」查看覆盖情况。'):t('No findings meet the action thresholds. Check coverage for missing data.','没有达到建议门槛的发现。可在覆盖情况中检查数据缺口。')))
    return
  }
  if(!ui.expert)box.append(node('p',t('Try one suggestion at a time. Before changing project rules, ask AI to review the anonymous summary.','先挑一项试试。想调整项目规则时，先把匿名摘要交给 AI 审阅。')))
  const list=node('div','','actions')
  function guidance(kind:string,id:string,sample:Finding){
    const turn=report.sessions.find(s=>s.id===id)?.turns.find(r=>r.step===sample.step)
    return advice(kind,sample,ui.chinese,turn?.boundary==='compression')
  }
  for(const item of items.slice(0,ui.expanded?items.length:3)){
    const help=guidance(item.kind,item.id,item.sample)
    const card=node('article','','priority'+item.priority)
    const level=!ui.expert&&item.kind==='suspectedDuplicate'?t('Worth checking','建议核对'):ui.expert?[t('High','高优先级'),t('Medium','中优先级'),t('Review only','仅复核')][item.priority]:
      [t('Start here','建议先看'),t('Worth a quick adjustment','可以顺手优化'),t('No rush','先留着不用急')][item.priority]
    card.append(node('small',level+' · '+num(item.count)+t(item.count===1?' finding':' findings',' 项发现')+
      ' · '+t(num(item.sessionCount)+(item.sessionCount===1?' session':' sessions'),'涉及 '+num(item.sessionCount)+' 个会话')),
      node('h3',ui.expert?item.title:help.title,ui.expert?'':'issueTitle'))
    if(ui.expert)card.append(node('div',item.metric,'clue'),node('p',item.action,'nextStep'))
    else{
      for(const [label,text] of [[t('What happened','发生了什么'),help.clue],[t('Why it matters','为什么值得看'),help.why],[t('What to do now','现在怎么做'),help.action]]){
        card.append(node('b',label),node('p',text,'nextStep'))
      }
    }
    const how=node('details','','how')
    const prompt=node('textarea')
    prompt.setAttribute('aria-label',t('Prompt for AI','给 AI 的提示词'))
    const key=[ui.chinese,ui.single?item.id:source,item.kind].join('/')
    prompt.value=drafts.get(key)??help.prompt
    prompt.rows=4
    const copy=node('button',t('Copy prompt','复制提示词'),'active copyPrompt')
    copy.onclick=async()=>{
      if(!await copyText(copy,prompt.value)){how.open=true;prompt.select()}
    }
    prompt.oninput=()=>{
      drafts.set(key,prompt.value)
      copy.disabled=!prompt.value.trim()
      copy.textContent=t('Copy prompt','复制提示词')
    }
    copy.disabled=!prompt.value.trim()
    const steps=node('ol')
    for(const step of help.steps)steps.append(node('li',step))
    how.append(node('summary',t('Edit prompt and see instructions','编辑提示词与操作步骤')),prompt,
      node('b',t('Try it yourself','手动调整')),steps)
    if(ui.expert && item.rule){
      const rule=node('p',item.rule,'ruleText')
      const save=node('button',t('Copy project rule','复制项目规则'))
      save.onclick=()=>copyText(save,item.rule)
      how.append(node('b',t('For future tasks','以后也这样做')),node('p',t(
        'Ask AI to review this before changing a project rules file (such as AGENTS.md). Do not paste it directly.',
        '先请 AI 审阅，不要直接贴进项目规则文件（如 AGENTS.md）。')),rule,save)
    }
    card.append(copy,node('small',help.where,'promptWhere'),how)
    const rest=node('details','','moreExamples')
    const n=item.examples.length-1
    rest.append(node('summary',t('Show '+n+' more '+(n===1?'example':'examples'),'其余 '+n+' 个代表案例')))
    for(const [i,{id,sample,reason}] of item.examples.entries()){
      const row=node('div','','example')
      const view=node('button',(ui.expert?t('Evidence','查看证据'):t('Technical details','查看技术详情'))+' · '+id+' #'+sample.step+(sample.file?' · '+sample.file:''),'viewEvidence')
      const chat=node('button',t('View conversation','查看当时的对话'),'viewChat')
      function locate(){
        session.value=String(report.sessions.findIndex(s=>s.id===id))
        caption.textContent=currentOnly()
        ui.selected=current().turns.findIndex(r=>r.step===sample.step)
        ui.tab=sample.rule==='drop'?0:sample.rule==='carry'?2:sample.rule==='startup'?3:1
        draw()
        findings(sample)
      }
      chat.onclick=()=>{
        locate()
        showConversation.focusPicker()
        byId('conversation').scrollIntoView({block:'start'})
      }
      view.onclick=()=>{
        diagnostics.open=true
        locate()
        byId('targetEvidence').focus()
        byId('targetEvidence').scrollIntoView({block:'center'})
      }
      const example=node('details')
      const focus=item.kind
      example.append(node('summary',ui.expert?reason+' · '+t('Plain-language example','通俗解读'):t('How we assessed this','说明与判断依据')))
      example.append(explanation(describe(sample,ui.chinese,focus)))
      if(!ui.expert)example.append(node('small',t('Counts and estimates cannot establish actual retention or billing.','次数和估算值不能确认实际保留量，也不代表账单金额。')))
      row.append(example,view)
      row.append(chat)
      ;(i?rest:card).append(row)
    }
    if(n>0)card.append(rest)
    list.append(card)
  }
  box.append(list)
  const bottom=node('div','','row')
  if(items.length>3){
    const more=node('button',ui.expanded?t('Show top 3','只看前三项'):t('Show all ','查看全部 ')+items.length)
    more.id='moreActions'
    more.onclick=()=>{ui.expanded=!ui.expanded;recommendations();byId('moreActions').focus()}
    bottom.append(more)
  }
  bottom.append(node('small',!ui.expert?(markdown?t('Includes only anonymous categories and counts from eligible cards, even when collapsed.','仅汇总可供规则审阅的匿名分类和次数，含折叠项。'):t('No suggestions for a rules review.','暂无适合交给 AI 审阅的规则建议。')):markdown?t('Only cards with a project rule are exported, including collapsed cards.','仅导出含项目规则的卡片，包括折叠项。'):t('No rules to export.','暂无可导出的规则。')))
  box.append(bottom)
}
