import {ui,report,full,source,sources,sourceOrder,shortLabel,setSource,byId,node,t,num,rate,mode} from './state.js'
import {localDay} from '../usage.js'
import {label,warningHelp} from './labels.js'
import {recommendations} from './plan.js'
import {usagePanel,questionPanel} from './activity.js'
import {draw,findings,chooseSession} from './timeline.js'

function sourceControls(){
  const bar=byId('sourceFilter')
  bar.replaceChildren()
  if(full.sources.length<2)return
  const label=node('label',t('Agent platform','Agent 平台'))
  const select=node('select')
  label.htmlFor=select.id='platform'
  bar.setAttribute('aria-label',label.textContent!)
  const keys=['all',...sourceOrder.filter(key=>full.sources.includes(key))] as const
  for(const key of keys){
    const name=key==='all'?t('All','全部'):shortLabel(key)
    select.add(new Option(name,key,false,key===source))
  }
  select.onchange=()=>{
    const key=keys[select.selectedIndex]
    if(!key||key===source)return
    setSource(key)
    chooseSession(true)
    byId('platform').focus()
  }
  bar.append(label,select)
}
export function refresh(openFindings?:boolean[]) {
  document.documentElement.lang=t('en','zh-CN')
  byId('language').textContent=t('中文','English')
  mode.setAttribute('aria-label',t('Report mode','报告模式'))
  mode.options[0].text=t('Beginner','新手模式')
  mode.options[1].text=t('Expert','专业模式')
  byId('timelineHeading').textContent=t('Request timeline and token counts','请求时间线与 Token 明细')
  byId('diagnosticHeading').textContent=t('All diagnostic records for this session','当前会话的全部诊断记录')
  byId('share').textContent=t('Share card ↗','分享卡片 ↗')
  byId('demo').textContent=report.demo?t('Demo data','演示数据'):''
  byId('title').textContent=ui.expert?t('Context diagnostics','上下文诊断'):''
  sourceControls()
  const dates=report.sessions.flatMap(s=>s.turns.map(r=>localDay(r.time)).filter(Boolean)).sort()
  const period = dates.length ? [...new Set([dates[0],dates.at(-1)])].join(' → ')+t(' · Local dates',' · 本地日期') : t('Dates unknown','日期未知')
  byId('period').textContent=sources+'   /   '+period+'   /   '+(report.days?
    t('Full sessions updated in the last '+report.days+' days','最近 '+report.days+' 天更新的完整会话'):
    t('Full session history','所选会话全文'))
  const summary=report.summary
  const stats=byId('stats')
  stats.replaceChildren()
  function metric(title:string,value:string,note:string) {
    const item=node('div')
    item.append(node('span',title),node('strong',value),node('small',note))
    stats.append(item)
  }
  if(!ui.expert){
    const all=report.sessions.flatMap(s=>s.findings)
    metric(t('Conversations','对话数'),num(report.sessions.length),t('Conversations included in this report.','本次报告分析的对话总数。'))
    metric(t('Completed requests','已完成的请求'),num(summary.requests),summary.requests===summary.complete?
      t('One question can trigger several requests.','一次提问可能触发多次请求。'):
      t('Usage recorded for '+num(summary.complete)+' of these requests.','其中 '+num(summary.complete)+' 次有完整用量记录。'))
    metric(t('Drops in reuse','复用量骤降次数'),num(all.filter(f=>f.rule==='drop').length),t('For consecutive measured requests, reuse fell by at least half from 2,000 tokens or more.','连续两次请求均可计量，前次复用至少 2,000 个词元，本次至少减半。'))
    metric(t('Input reused','输入复用比例'),rate(summary.hitRate),t('Share of input served from cache across '+num(summary.complete)+' measured requests.','按 '+num(summary.complete)+' 次可计量请求的输入总量计算缓存复用比例。'))
  }else{
    metric(t('Sessions','会话数'),num(report.sessions.length),sources)
    metric(t('Measured requests','可计量请求'),num(summary.complete),t('Of ','共 ')+num(summary.requests)+t(' completed',' 次已完成请求'))
    metric(t('Total input','输入总量'),summary.complete?num(summary.cacheRead+summary.uncachedInput):'—',
      t('Tokens · uncached + cached','Token · 未缓存 + 缓存读取'))
    metric(t('Cache hit rate','缓存命中率'),rate(summary.hitRate),summary.complete?
      num(summary.cacheRead)+t(' tokens read',' 缓存读取 Token'):t('No data','暂无数据'))
  }
  const warnings=report.warnings.map(code=>{
    const match=/^dsh-unreadable-(S\d+)$/.exec(code)
    return {code:match?'dsh-unreadable':code,id:match?.[1]??'',count:1}
  })
  for(const s of report.sessions){
    for(const code of s.warnings)warnings.push({code,id:s.id,count:s.warningCounts?.[code]??1})
  }
  const coverage=byId('coverage')
  const affected=report.sessions.filter(s=>s.warnings.length).length
  const heading=node('summary',ui.expert?
    t('Coverage','覆盖情况')+' · '+num(warnings.length)+t(' warnings',' 项告警'):
    t('How we assessed this','说明与判断依据')+' · '+(affected?
      t('Record issues in '+num(affected)+(affected===1?' conversation':' conversations'),num(affected)+' 个会话存在记录异常'):
      warnings.length?t('Report notes','报告提示'):t('No issues flagged','未发现记录异常')))
  if(!ui.expert&&warnings.length){
    const note=node('small',t(
      num(warnings.length)+(warnings.length===1?' note may affect some results.':' notes may affect some results.'),
      '发现 '+num(warnings.length)+' 项提示，可能影响部分分析结果。'))
    note.append(node('span',t(' Click for details.','点击查看详情。')))
    heading.append(note)
  }
  coverage.replaceChildren(heading)
  const sum=(k:'recovered'|'truncated')=>num(report.sessions.reduce((n,s)=>n+s.coverage[k],0))
  coverage.append(node('p',t('Recovered truncated results','截断返回补全')+' '+sum('recovered')+' / '+sum('truncated')+
    t('. Cache rate uses total reads divided by measured input. Missing values appear as —.','。缓存命中率为缓存读取总量除以可计量输入总量。缺项用 — 表示。')))
  if(!ui.expert)coverage.append(node('p',t(
    'File access through shell commands counts as commands. Zero confirmed repeat reads does not rule out repeated file access. Compression and errors appear only when recorded. Estimates cannot confirm how much text was retained or what you were billed.',
    '通过命令读取文件计入命令次数。确认的重复读取为零，仍可能有多次文件访问。压缩和报错只按可见记录判断。估算不能确认实际保留量，也不代表账单金额。')))
  const turns=report.sessions.flatMap(s=>s.turns)
  const results=turns.flatMap(r=>r.results)
  coverage.append(node('h3',t('Tool result matching','工具返回匹配')+' · '+num(results.length)))
  const reasons=new Map<string,number>()
  for(const r of results){
    const reason=r.matchReason??(r.attribution==='inferred'?'singlePair':null)
    if(reason)reasons.set(reason,(reasons.get(reason)??0)+1)
  }
  coverage.append(node('p',['exact','inferred','unattributed'].map(key=>{
    const n=results.filter(r=>r.attribution===key).length
    return label(key)+' '+num(n)+' ('+rate(results.length?n/results.length:null)+')'
  }).join(' · ')))
  if(reasons.size)coverage.append(node('p',Array.from(reasons,([key,n])=>label(key)+' × '+num(n)).join(' · ')))
  coverage.append(node('small',t('Counts include recorded results within request groups.',
    '按请求组内已记录的返回统计。')))
  for(const status of ['cancelled','failed','unknown','conflict']){
    const events=turns.filter(r=>r.status===status)
    if(!events.length)continue
    const visible=(k:'uncachedInput'|'cacheRead')=>events.some(r=>r[k]!=null)?num(events.reduce((v,r)=>v+(r[k]??0),0)):'—'
    coverage.append(node('div',label(status)+' × '+num(events.length)+t(' · excluded · visible uncached / cache read ',' · 已排除 · 可见未缓存 / 缓存读取 ')+visible('uncachedInput')+' / '+visible('cacheRead')))
  }
  for(const {code,id,count} of warnings){
    const issue=node('details')
    issue.append(node('summary',(id?id+' · ':'')+label(code)+(count>1?' × '+num(count):'')),node('p',warningHelp(code)))
    coverage.append(issue)
  }
  byId('sessionLabel').textContent=t('Session','会话')
  byId('timeline').textContent=t('Input timeline','输入时间线')
  byId('legend').replaceChildren(node('span',t('Uncached','未缓存'),'purple'),node('span',t('Cache read','缓存读取'),'green'),node('span',t('Cache drop','缓存骤降'),'orange'))
  byId('footer').textContent='Agent Autopsy   /   Schema '+report.schemaVersion+'   ·   '+t('Rules ','规则 ')+report.diagnosticsVersion+
    t('   /   Local report · No upload','   /   离线报告 · 无上传')
  recommendations()
  usagePanel()
  questionPanel()
  draw()
  findings(undefined,openFindings)
}
