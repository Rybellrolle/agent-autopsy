import {ui,report,byId,node,t,num,total,delta,current,currentOnly,copyText,timelineBox,lazy} from './state.js'
import type {Finding} from '../types.js'
import {explain as describe} from '../explain.js'
import {explanation,label} from './labels.js'
import {showConversation} from './messages.js'
import {recommendations} from './plan.js'
import {questionPanel} from './activity.js'
import {refresh} from './overview.js'

export function chooseSession(initial=false){
  const s=current()
  const drop=s?.findings.find(f=>f.rule==='drop'&&f.evidence.highImpact&&f.evidence.seconds!=null&&Number(f.evidence.seconds)<60)??s?.findings.find(f=>f.rule==='drop')
  ui.selected=Math.max(0,s?.turns.findIndex(r=>r.step===drop?.step)??0)
  ui.tab=0
  if(initial)return refresh()
  if(ui.single)recommendations()
  else byId('planCaption').textContent=currentOnly()
  draw()
  findings()
}

export let inspectedSession='',inspectedIndex=-1
export function draw(){
  const chart=byId('chart'), panel=byId('inspect'), nav=byId('nav')
  chart.replaceChildren()
  panel.replaceChildren()
  nav.replaceChildren()
  const s=current()
  if(s&&timelineBox.open){
    inspectedSession=s.id
    inspectedIndex=ui.selected
  }
  if(ui.activeQuestion){
    if(s?.id!==ui.activeQuestion.id || s.turns[ui.selected]?.promptStep!==ui.activeQuestion.prompt){
      ui.activeQuestion=undefined
      questionPanel()
    }else{
      byId('question').querySelector('[aria-current]')?.removeAttribute('aria-current')
      byId('trace-'+ui.selected)?.setAttribute('aria-current','step')
    }
  }
  showConversation(s?.id??'',ui.selected)
  if(!s?.turns.length){
    chart.append(node('p',t('No recorded requests. Check coverage above.','无请求记录，请检查覆盖情况。')))
    return
  }
  const rows=s.turns
  const drops=new Map(s.findings.filter(f=>f.rule==='drop').map(f=>[f.step,f]))
  const pageSize=Math.min(40, Math.max(5, Math.floor((chart.clientWidth-56)/34)))
  const start=Math.floor(ui.selected/pageSize)*pageSize
  const visible=rows.slice(start,start+pageSize)
  const width=Math.max(210,chart.clientWidth), pitch=(width-52)/visible.length
  const barWidth=Math.min(48,pitch*.6)
  const peak=rows.reduce((max,r)=>Math.max(max,total(r)??0),1)
  const round=10**Math.floor(Math.log10(peak))
  const top=Math.ceil(peak/round)*round
  function svg(tag:string,attrs:Record<string,string|number>,parent?:Element,text=''){
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v))
    el.textContent=text
    parent?.append(el)
    return el
  }
  const plot=svg('svg',{width:'100%',height:252,viewBox:'0 0 '+width+' 252'})
  for(let j=0;j<=4;j++){
    const y=26+j*46
    svg('line',{x1:48,x2:width,y1:y,y2:y,stroke:'#dce5e4','stroke-dasharray':j===4?'none':'3 4'},plot)
    svg('text',{x:40,y:y+4,'text-anchor':'end'},plot,(top*(4-j)/4).toLocaleString('en',{notation:'compact',maximumFractionDigits:1}))
  }
  function move(i:number,focus?:string){
    ui.selected=i
    draw()
    if(focus)byId(focus)?.focus({preventScroll:true})
  }
  visible.forEach((r,j)=>{
    const i=start+j, x=52+pitch*(j+.5), value=total(r)
    const title=t('Step ','步骤 ')+r.step+' · '+num(value)+' tokens'+(drops.has(r.step)?t(' · Cache drop',' · 缓存骤降'):'')
    const g=svg('g',{id:'r'+i,role:'button','aria-label':title,'aria-pressed':i===ui.selected?'true':'false',tabindex:0},plot)
    svg('title',{},g,title)
    svg('rect',{x:x-pitch/2+1,y:4,width:pitch-2,height:239,rx:7,fill:i===ui.selected?'#edf2f4':'transparent'},g)
    let y=210
    if(value!=null){
      for(const [v,color] of [[r.cacheRead,'#32b49a'],[r.uncachedInput,'#6454d8']] as const){
        const h=v!*184/top
        y-=h
        svg('rect',{x:x-barWidth/2,y,width:barWidth,height:h,rx:Math.min(3,h/2),fill:color},g)
      }
    }else svg('text',{x,y:199,'text-anchor':'middle'},g,'—')
    if(drops.has(r.step))svg('path',{d:'M'+x+' '+(y-4)+'l-6 -10h12z',fill:'#dc551e'},g)
    svg('text',{x,y:231,'text-anchor':'middle',class:i===ui.selected?'chosen':''},g,String(r.step))
    g.addEventListener('click',()=>move(i))
    g.addEventListener('keydown',event=>{
      const e=event as KeyboardEvent
      if(['Enter',' ','ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault()
        const next=Math.max(0,Math.min(rows.length-1,i+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)))
        move(next,'r'+next)
      }
    })
  })
  chart.append(plot)
  const r=rows[ui.selected], prev=rows[ui.selected-1], drop=drops.get(r.step)
  nav.append(node('small',t('Tokens by step','各步骤输入 Token')+'  ·  '+(ui.selected+1)+' / '+rows.length))
  for(const n of [-1,1]){
    const b=node('button',n===-1?'←':'→')
    b.id=n===-1?'prev':'next'
    b.title=n===-1?t('Previous request','上一条请求'):t('Next request','下一条请求')
    b.disabled=!rows[ui.selected+n]
    b.onclick=()=>move(ui.selected+n,b.id)
    nav.append(b)
  }
  const ev=drop?.evidence
  const badge=!ev?t('Request details','请求详情'):ev.seconds==null?t('Cache drop · unknown gap','缓存骤降 · 间隔未知'):
    Number(ev.seconds)>300?t('Possible rebuild after inactivity','长间隔后可能重建缓存'):
    Number(ev.seconds)>=60?t('Cache drop · 1–5 min','缓存骤降 · 1–5 分钟'):
    ev.highImpact?t('High impact · under 1 min','高影响候选 · 不足 1 分钟'):t('Cache drop · under 1 min','缓存骤降 · 不足 1 分钟')
  panel.append(node('small',badge,'badge'),
    node('h2',t('Step ','步骤 ')+(prev?prev.step+' → ':'')+r.step),node('small',(prev&&prev.model!==r.model?prev.model+' → ':'')+r.model+' · '+label(r.status)))
  const table=node('table')
  const row=(...items:string[])=>{
    const tr=node('tr')
    for(const v of items)tr.append(node('td',v))
    table.append(tr)
  }
  row('Tokens',t('Before','之前'),t('Now','当前'),'Δ')
  const compare=(key:string,a:number|null|undefined,b:number|null)=>row(key,num(a),num(b),a!=null&&b!=null&&prev&&total(prev)!=null&&total(r)!=null&&r.boundary!=='gap'?delta(b-a):'—')
  compare(t('Uncached','未缓存'),prev?.uncachedInput,r.uncachedInput)
  compare(t('Cache read','缓存读取'),prev?.cacheRead,r.cacheRead)
  compare(t('Input','总输入'),prev?total(prev):null,total(r))
  panel.append(table)
  if(ev)panel.append(node('small',[ev.modelChanged?t('Model switch','模型切换'):'',ev.shrink?t('Input down >40%','输入下降 >40%'):'',ev.seconds!=null?num(Number(ev.seconds))+' s':'',String(ev.tools??'').split(',').map(label).join(' · ')].filter(Boolean).join(' · ')||t('Cause unknown','原因待查')))

  if(drop){
    const plain=node('details')
    plain.append(node('summary',t('What does this mean?','通俗解读')),explanation(describe(drop,ui.chinese)))
    panel.append(plain)
  }
  const detail=node('details')
  detail.open=ui.expert
  detail.append(node('summary',t('Request evidence','请求证据')))
  lazy(detail,()=>{
    detail.append(node('p',[r.time,label(r.boundary??''),...r.calls.map(c=>[label(c.category),c.file,c.file&&report.localNames?.[c.file]].filter(Boolean).join(' '))].filter(Boolean).join(' · ')),
    node('p',t('Cache write / output / reasoning (relationship unknown)','缓存写入 / 输出 / 推理（包含关系未知）')+' '+[r.cacheWrite,r.output,r.reasoning].map(num).join(' / ')))
    for(const result of r.results)detail.append(node('p','#'+result.step+' · '+label(result.attribution)+
      (result.callIndex===null?'':t(' → call ',' → 调用 ')+num(result.callIndex+1))+
      (result.matchReason?' · '+label(result.matchReason):'')+' · '+num(result.chars)+t(' chars',' 字符')+' · '+t('Exit ','退出码 ')+num(result.exitCode)))
  })
  panel.append(detail)
}

export function findings(target?:Finding,open?:boolean[]){
  const box=byId('findings'), s=current()
  box.replaceChildren()
  if(!s)return
  const tabs=node('div','','row')
  box.append(tabs)
  const groups=[['drop'],['duplicate','suspectedDuplicate','overlap','attempt','page','modified','restored','uncertain'],['carry'],['startup']]
  const titles=[t('Cache drops','缓存骤降'),t('File reads','文件读取'),t('Tool burden','工具负担'),t('First input','首轮输入')]
  const lists=groups.map(keys=>s.findings.filter(f=>keys.includes(f.rule)))
  titles.forEach((title,i)=>{
    const b=node('button',title+'  ·  '+lists[i].length,i===ui.tab?'active':'')
    b.onclick=()=>{ui.tab=i;findings();byId('tab'+i).focus({preventScroll:true})}
    b.id='tab'+i
    tabs.append(b)
  })
  const steps=new Map(s.turns.map((turn,index)=>[turn.step,index]))
  let index=0
  function add(f:Finding){
    const d=node('details'), e=f.evidence
    d.open=open?.[index]??(target?target===f:index===0)
    index++
    if(target===f){d.id='targetEvidence';d.tabIndex=-1}
    const head=node('summary',[label(f.rule),f.file,f.previous==null?'#'+f.step:'#'+f.previous+' → #'+f.step,label(f.confidence),
      f.rule==='carry'?num(Number(e.chars))+t(' chars',' 字符')+' · ≈ '+num(Number(e.carry))+t(' token·requests',' Token·次')+(e.otherChars?t(' (partial)','（部分）'):''):''].filter(Boolean).join('   /   '))
    d.append(head)
    lazy(d,()=>{
      const evidence=node('div','','row evidence')
      for(const [k,v] of Object.entries(e)){
        const value=v==null?'—':typeof v==='boolean'?(v?t('Yes','是'):t('No','否')):typeof v==='number'?num(v):v.split(',').map(label).join(', ')
        evidence.append(node('span',label(k)+'  '+(value||'—')))
      }
      const info=describe(f,ui.chinese)
      const copy=node('button',t('Copy advice','复制建议'))
      copy.onclick=()=>copyText(copy,info.plain.action)
      const jump=node('button',t('Locate step ↑','定位步骤 ↑'))
      jump.onclick=()=>{
        timelineBox.open=true
        ui.selected=steps.get(f.step)!
        draw()
        byId('r'+ui.selected).focus()
      }
      jump.disabled=!steps.has(f.step)
      d.append(node('h4',t('Plain-language explanation','通俗解读')),explanation(info),copy,jump,evidence)
    })
    box.append(d)
  }
  const list=lists[ui.tab]
  if(ui.tab===2){
    const surplus=s.turns.filter(r=>r.results.length>r.calls.length)
    if(surplus.length)box.append(node('p',t('Extra tool results at steps ','工具返回多余的步骤 ')+surplus.map(r=>r.step).join(', ')))
    const missing=s.turns.filter(r=>r.results.some(x=>x.missing)||r.calls.length>r.results.length)
    if(missing.length)box.append(node('p',t('Missing results or content at steps ','缺失返回或正文的步骤 ')+missing.map(r=>r.step).join(', ')+
      t('. Check the complete log and scan again.','。请核对完整日志后重新扫描。')))
  }
  if(!list.length)box.append(node('p',t('No evidence in this session.','本会话没有相关证据。')))
  else if(ui.tab===2){
    box.append(node('p',t('Estimated tokens (ASCII ÷ 4 + CJK ÷ 1.5, rounded up) × later requests before a boundary.','估算 Token（ASCII ÷ 4 + 中日韩文字 ÷ 1.5，向上取整）乘以边界前后续请求数。')))
    for(const truncated of [false,true]){
      const sorted=list.filter(f=>!!f.evidence.truncated===truncated).sort((a,b)=>Number(b.evidence.carry)-Number(a.evidence.carry))
      if(sorted.length)box.append(node('h3',truncated?t('Truncated','已截断'):t('Complete','完整返回')))
      sorted.forEach(add)
    }
  }else{
    if(ui.tab===0)box.append(node('p',t('High impact requires stable input (±10%), no model change and ≥2,000 extra uncached tokens. The local median needs two prior normal requests.','高影响要求输入稳定（±10%）、无模型切换且未缓存输入增加至少 2,000。局部中位数至少需要此前两次正常请求。')))
    list.forEach(add)
  }
}

export function redrawTimeline(){
  const open=Array.from(byId('inspect').querySelectorAll('details'),d=>d.open)
  draw()
  byId('inspect').querySelectorAll('details').forEach((d,i)=>{d.open=open[i]??d.open})
}
