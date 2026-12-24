import {ui,report,breakdown,byId,node,t,num,rate,delta,current,currentOnly,session,timelineBox,diagnostics} from './state.js'
import {questionTrace as trace} from '../usage.js'
import {label} from './labels.js'
import {draw,findings} from './timeline.js'
import {recommendations} from './plan.js'

let dimension:'prompts'|'models'|'days'='prompts'
let origin:keyof typeof breakdown.origins='prompts'
export function questionPanel(){
  const box=byId('question')
  box.replaceChildren()
  box.hidden=true
  if(!ui.activeQuestion)return
  const {id,prompt}=ui.activeQuestion
  const s=current()
  if(s?.id!==id)return
  const q=trace(s,prompt)
  if(!q)return
  box.hidden=false
  const header=node('div','','row')
  const heading=node('h2',t('Question details','提问详情')+' · '+id+' #'+prompt)
  heading.tabIndex=-1
  heading.id='questionTitle'
  const back=node('button',t('Back to questions','返回提问列表'))
  back.onclick=()=>{
    ui.activeQuestion=undefined
    questionPanel()
    byId('question-'+id+'-'+prompt)?.focus()
  }
  header.append(heading,back)
  const stats=node('div','','traceStats')
  function metric(title:string,value:string){
    const cell=node('div')
    cell.append(node('small',title),node('strong',value))
    stats.append(cell)
  }
  metric(t('Uncached input','未缓存输入'),num(q.uncached))
  metric(t('Cache read','缓存读取'),num(q.cached))
  metric(t('Reused','复用比例'),rate(q.cached+q.uncached?q.cached/(q.cached+q.uncached):null))
  metric(t('Measured / recorded','可计量 / 已记录请求'),num(q.measured)+' / '+num(q.steps.length))
  const peak=q.peak
  const summary=node('div','','traceNotes')
  function locate(index:number,text:string){
    const link=node('button',text)
    link.onclick=()=>{
      const target=byId('trace-'+index)
      target.focus()
      target.scrollIntoView({block:'center'})
    }
    summary.append(link)
  }
  locate(peak.index,t('Peak uncached input','未缓存输入峰值')+' #'+peak.turn.step+' · '+num(peak.input)+' Token'+
    (q.uncached?t(' ('+rate(peak.input!/q.uncached)+' of this question)','（占本次提问的 '+rate(peak.input!/q.uncached)+'）'):''))
  if(q.growth?.previous){
    const {index,turn,change,previous}=q.growth
    const cacheChange=turn.cacheRead!-previous.cacheRead!
    locate(index,t('Largest increase','未缓存输入最大增量')+' #'+previous.step+' → #'+turn.step+' · +'+num(change)+' Token')
    summary.append(node('small',t('Total input ','总输入 ')+delta(change!+cacheChange)+' · '+t('Cache read ','缓存读取 ')+delta(cacheChange)+' Token'))
  }
  if(q.largest){
    const {index,result,turn}=q.largest
    locate(index,t('Longest complete result','最长完整返回')+' #'+result.step+t(' from request #','，来自请求 #')+turn.step+' · '+num(result.chars)+t(' chars',' 字符')+' · '+label(result.attribution))
  }
  if(q.frequentReads.length)summary.append(node('small',t('Most read files (calls, not confirmed duplicates) · ','读取较多的文件（按调用次数，未必重复） · ')+q.frequentReads.map(([file,n])=>file+' × '+n).join(' · ')))
  const totals=[t('Calls','工具调用')+' '+q.calls,...Array.from(q.categories,([k,v])=>label(k)+' '+v),
    t('Distinct files','涉及文件')+' '+q.files,t('Compressions','压缩')+' '+q.compressions]
  if(q.unsuccessful)totals.push(t('Unsuccessful results','未成功返回')+' '+q.unsuccessful)
  if(q.unassigned)totals.push(t('Unattributed results','未归属返回')+' '+q.unassigned)
  if(q.truncated)totals.push(t('Truncated results','截断返回')+' '+q.truncated)
  box.append(header,stats,summary,node('p',totals.join(' · ')),node('h3',t('Execution in order','执行过程')),
    node('p',t('Bars show uncached input. Changes compare adjacent measured requests on the same model without a break. Select a step to inspect its timeline.','横条表示未缓存输入。增量只对比连续、同模型且可计量的相邻请求。点击步骤查看时间线。')))
  if(q.measured!==q.steps.length)box.append(node('p',t('Unmeasured requests appear below but are excluded from token totals.','未计量请求保留在下方记录里，不计入 Token 总量。')))
  const list=node('div','','traceList')
  for(const {turn:r,index,input,change,signals} of q.steps){
    const row=node('div','','traceRow')
    const jump=node('button','#'+r.step+(index===peak.index?t(' · Peak',' · 峰值'):''))
    jump.id='trace-'+index
    jump.onclick=()=>{
      ui.selected=index
      timelineBox.open=true
      draw()
      byId('r'+index).focus()
      timelineBox.scrollIntoView({block:'start'})
    }
    const info=node('div','','traceInfo')
    const bar=node('div','','usageBar')
    const fill=node('i')
    fill.style.width=(input!==null && peak.input?100*input/peak.input:0)+'%'
    bar.append(fill,node('span',input===null?t('Unmeasured','未计量'):num(input)+' Token'+(change===null?'':'  ('+delta(change)+')')))
    const context=[r.model,label(r.status)]
    if(r.boundary)context.push(r.boundary==='compression'?t('Compression','上下文压缩'):t('Continuity break','连续性中断'))
    if(input!==null)context.push(t('Cached ','缓存读取 ')+num(r.cacheRead))
    if(r.output!=null)context.push(t('Output ','输出 ')+num(r.output))
    if(r.reasoning!=null)context.push(t('Reasoning ','推理 ')+num(r.reasoning))
    info.append(bar,node('small',context.join(' · ')))
    const events=node('div','','traceEvents')
    const calls=r.calls.map(c=>label(c.category)+(c.file?' '+c.file:''))
    events.append(node('div',calls.join(' · ')||t('No tool calls','无工具调用')))
    for(const result of r.results){
      const parts=['#'+result.step,label(result.attribution)]
      if(result.attribution!=='unattributed' && result.callIndex!=null && calls[result.callIndex])parts.push(calls[result.callIndex])
      if(result.missing)parts.push(t('Missing content','内容缺失'))
      else parts.push(num(result.chars)+t(' chars',' 字符')+(result.estimate==null?'':' · ≈ '+num(result.estimate)+' Token'))
      if(result.truncated)parts.push(t('Truncated','已截断'))
      if(!result.success)parts.push(t('Unsuccessful','未成功'))
      if(result.exitCode!=null)parts.push(t('Exit ','退出码 ')+result.exitCode)
      events.append(node('small',parts.join(' · '),result.success?'':'failedResult'))
    }
    for(const f of signals){
      const title=f.rule==='carry'?(f.evidence.attribution==='unattributed'?t('Group output','组级输出'):t('Tool output','工具输出'))+' ≈ '+num(Number(f.evidence.estimate))+' Token':label(f.rule)
      const evidence=node('button',title+(f.file?' '+f.file:'')+(f.previous!=null?' · #'+f.previous+' → #'+r.step:''))
      evidence.onclick=()=>{
        ui.selected=index
        ui.tab=f.rule==='drop'?0:f.rule==='carry'?2:1
        draw()
        diagnostics.open=true
        findings(f)
        byId('targetEvidence').focus()
      }
      events.append(evidence)
    }
    row.append(jump,info,events)
    list.append(row)
  }
  box.append(list)
  box.append(node('small',t('Tool estimates are separate from measured input. Diagnostic links may compare with an earlier question.','工具返回估算不计入上方实测输入。诊断证据可能引用此前提问的步骤。')))
}

export function usagePanel(){
  if(ui.activeQuestion && (dimension!=='prompts' || origin!=='prompts')){
    ui.activeQuestion=undefined
    questionPanel()
  }
  const box=byId('usage')
  const top=node('div','','row')
  top.append(node('h2',ui.expert?t('Uncached input','未缓存输入分析'):t('Where did AI process the most text?','哪些请求需要 AI 处理更多内容？')))
  const titles={prompts:t('Request sources','请求来源'),models:t('By model','模型对比'),days:t('Daily trend','历史趋势')}
  for(const k of ['prompts','models','days'] as const){
    const b=node('button',titles[k],dimension===k?'active':'')
    b.id='usage-'+k
    b.setAttribute('aria-pressed',String(k===dimension))
    b.onclick=()=>{dimension=k;ui.page=0;usagePanel();byId(b.id).focus()}
    top.append(b)
  }
  box.replaceChildren(top)
  const rows=breakdown[dimension==='prompts'?origin:dimension],model=dimension==='models',daily=dimension==='days'
  if(dimension==='prompts'){
    const sources=node('div','','origins')
    const names={prompts:t('User questions','用户提问'),system:t('System start','系统消息启动'),unlinked:t('Unknown source','归属未知')}
    for(const key of ['prompts','system','unlinked'] as const){
      const sum=breakdown.origins[key]
      const total=report.summary.uncachedInput
      const share=total?(sum.uncached/total*100).toFixed(2)+'%':'—'
      const b=node('button')
      b.id='origin-'+key
      b.setAttribute('aria-pressed',String(origin===key))
      b.append(node('span',names[key]),node('strong',num(sum.count)+t(' requests',' 次请求')),
        node('small',num(sum.uncached)+' Token · '+share))
      b.onclick=()=>{origin=key;ui.page=0;usagePanel();byId(b.id).focus()}
      sources.append(b)
    }
    box.append(node('p',t('Select a source to explore its requests and share of uncached input.','按来源查看请求次数、未缓存输入量及其占比。点击分类查看明细。')),sources)
  }
  const note=model?t('Compare average uncached input per request. Check sample sizes and task mix.','按每次请求平均需要处理的输入量排序。比较时请留意请求次数和任务类型。'):
    daily?t('Daily totals by local request time, newest first. Only dates with measured requests are shown.','按请求发生的本地日期汇总，最近的日期排在前面。仅列出有可计量请求的日期。'):
    origin==='system'?t('Sessions beginning with a system message. Counts stop at the first user question or log gap. Select a session to inspect its timeline.',
      '会话从系统消息开始，统计到首次用户提问或日志断点前。点击会话查看执行步骤。'):
    origin==='unlinked'?t('Requests without a confirmed source, grouped by session. Check for missing opening records or gaps.',
      '按会话汇总缺少来源的请求。可检查会话开头和日志断点。'):
    t('Select a question to see its execution steps and peak request.','点击提问查看逐步执行过程、工具返回和消耗峰值。')
  box.append(node('p',t('All sessions · ','全部会话 · ')+note))
  if(!rows.length){
    box.append(node('p',dimension==='prompts'&&origin==='unlinked'&&report.summary.complete?
      t('Every measured request has a source.','所有可计量请求均已归类。'):t('No measured requests in this group.','此分类暂无可计量请求。')))
    return
  }
  const metric=(r:typeof rows[number])=>model?r.average:r.uncached
  const peak=rows.reduce((max,r)=>Math.max(max,metric(r)),0)
  const name=(key:string)=>!key?t('Unknown date','日期未知'):key==='unknown'?t('Unknown model','模型未知'):key
  const size=7,start=ui.page*size
  if(daily){
    const dated=rows.filter(r=>r.key)
    if(dated.length){
      // Calendar arithmetic on date labels keeps DST changes from adding or losing days.
      const dayMs=86400000
      const last=Date.parse(dated[0].key)
      const first=Math.max(Date.parse(dated[dated.length-1].key),last-29*dayMs)
      const max=Math.max(1,...dated.slice(0,30).filter(r=>Date.parse(r.key)>=first).map(r=>r.uncached))
      const bars=node('div','','dailyBars')
      const hint=node('small',t('Last 30 calendar days through the latest request. A dash marks a day without data.','截至最近一次请求，最多展示 30 个自然日。短横线表示当天没有记录。'))
      const axis=node('div','','row usageFoot')
      axis.append(node('small',new Date(first).toISOString().slice(0,10)),node('small',dated[0].key))
      for(let time=first;time<=last;time+=dayMs){
        const date=new Date(time).toISOString().slice(0,10)
        const index=dated.findIndex(r=>r.key===date)
        if(index<0){
          const gap=node('span','–')
          gap.title=date+t(' · No data',' · 无记录')
          bars.append(gap)
          continue
        }
        const day=dated[index]
        const b=node('button','','dayBar')
        b.title=date+' · '+num(day.uncached)+' Token'
        b.setAttribute('aria-label',b.title)
        b.setAttribute('aria-pressed',String(index>=start&&index<start+size))
        const fill=node('i')
        fill.style.height=Math.max(3,day.uncached/max*100)+'%'
        b.append(fill)
        const show=()=>{hint.textContent=b.title}
        b.onfocus=b.onmouseenter=show
        b.onclick=()=>{
          ui.page=Math.floor(index/size)
          usagePanel()
          const row=box.querySelectorAll<HTMLButtonElement>('button.usageRow')[index%size]
          row.focus()
        }
        bars.append(b)
      }
      box.append(hint,bars,axis)
    }
  }
  const list=node('div','','usageRows')
  const head=node('div','','usageRow usageHead')
  const unit=model?t('Mean / request','单次平均'):t('Total','合计')
  head.append(node('span',daily?t('Local date','本地日期'):model?t('Model','模型'):origin==='prompts'?t('Session · question step','会话 · 提问步骤'):t('Session','会话')),
    node('span',unit+' · Token'),node('span',t('Requests','请求次数')),node('span',model?t('Total','合计'):t('Mean','单次平均')),node('span',t('Reused','复用比例')))
  list.append(head)
  for(const r of rows.slice(start,start+size)){
    const b=node('button','','usageRow')
    const bar=node('span','','usageBar')
    const fill=node('i')
    fill.style.width=(peak?metric(r)/peak*100:0)+'%'
    bar.append(fill,node('span',num(Math.round(metric(r)))))
    const caption=node('span',name(r.key),'usageKey')
    const stat=(label:string,value:string)=>{
      const cell=node('span',value)
      cell.prepend(node('span',label+' ','compactLabel'))
      return cell
    }
    b.append(caption,bar,stat(t('Requests','请求'),num(r.count)),stat(model?t('Total','合计'):t('Mean','平均'),num(model?r.uncached:Math.round(r.average))),stat(t('Reused','复用'),rate(r.rate)))
    const s=report.sessions[r.session],turn=s.turns[r.index]
    if(r.prompt!=null)b.id='question-'+s.id+'-'+r.prompt
    b.title=t('View peak request · ','查看最高消耗请求 · ')+s.id+' #'+turn.step
    if(ui.expert)b.append(node('small',t('Cached','缓存读取')+' '+num(r.cached)+' · '+t('Total input','总输入')+' '+num(r.cached+r.uncached)+' · '+b.title))
    b.onclick=()=>{
      session.value=String(r.session)
      ui.selected=r.index
      ui.activeQuestion=r.prompt==null?undefined:{id:s.id,prompt:r.prompt}
      questionPanel()
      ui.tab=0
      if(ui.single)recommendations()
      else byId('planCaption').textContent=currentOnly()
      timelineBox.open=true
      draw()
      findings()
      if(ui.activeQuestion){
        byId('questionTitle').focus()
        byId('question').scrollIntoView({block:'start'})
        return
      }
      const target=byId('r'+ui.selected)
      target.focus()
      byId('timelineBox').scrollIntoView({block:'start'})
    }
    list.append(b)
  }
  const foot=node('div','','row usageFoot')
  foot.append(node('small',dimension==='prompts' && origin==='prompts'?t('Select a question for details ↓','点击提问展开详情 ↓'):t('Uncached input in tokens. Select a row for its peak request.','仅统计未缓存输入，单位为 Token。点击一行查看该组消耗最高的请求。')))
  if(rows.length>size){
    const move=(offset:number)=>{
      const b=node('button',offset<0?t('Previous','上一页'):t('Next','下一页'))
      b.disabled=offset<0?ui.page===0:start+size>=rows.length
      b.onclick=()=>{ui.page+=offset;ui.activeQuestion=undefined;questionPanel();usagePanel();byId('usage-page').focus()}
      return b
    }
    const status=node('select')
    status.id='usage-page'
    status.setAttribute('aria-label',t('Select rows','选择记录区间'))
    for(let i=0;i<rows.length;i+=size)status.add(new Option((i+1)+'–'+Math.min(i+size,rows.length)+' / '+rows.length))
    status.selectedIndex=ui.page
    status.onchange=()=>{ui.page=status.selectedIndex;ui.activeQuestion=undefined;questionPanel();usagePanel();byId('usage-page').focus()}
    foot.append(move(-1),status,move(1))
  }
  box.append(list,foot)
}
