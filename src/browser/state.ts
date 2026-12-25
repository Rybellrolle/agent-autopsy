import {SOURCE_LABELS,type Report,type Source} from '../types.js'
import {usage as aggregate} from '../usage.js'

export const ui={
  chinese:document.documentElement.lang==='zh-CN', selected:0, tab:0, expert:false,
  single:false, expanded:false, page:0, activeQuestion:undefined as {id:string;prompt:number}|undefined
}
export const full:Report & {localNames?:Record<string,string>}=JSON.parse(document.getElementById('data')!.textContent!)
export let report=full
export const byId = (id:string) => document.getElementById(id)!
export function node<K extends keyof HTMLElementTagNameMap>(tag:K, value='', cls='') {
  const el=document.createElement(tag)
  el.textContent=value
  el.className=cls
  return el
}
export const session = byId('session') as HTMLSelectElement
export const t = (en:string,zh:string)=> ui.chinese ? zh : en
export const num = (v:number|null|undefined)=>v==null?'—':v.toLocaleString('en-US')
export const rate = (v:number|null)=>v==null?'—':(v*100).toFixed(1)+'%'
export const delta = (v:number)=> (v>0?'+':'')+num(v)
export const total = (turn:Report['sessions'][number]['turns'][number])=>
  turn.status==='done' && turn.cacheRead!=null && turn.uncachedInput!=null ? turn.cacheRead+turn.uncachedInput : null
export const mode=byId('mode') as HTMLSelectElement
export const timelineBox=byId('timelineBox') as HTMLDetailsElement
export const diagnostics=byId('diagnostics') as HTMLDetailsElement
export const sourceOrder=['antigravity','codex','dsh'] as const
export const shortLabel=(key:Source)=>key==='dsh'?'DSH':SOURCE_LABELS[key]
export function sourceName(list:Report['sessions']){
  const keys=sourceOrder.filter(key=>list.some(s=>s.source===key))
  return keys.length===1?SOURCE_LABELS[keys[0]]:keys.map(shortLabel).join(' · ')
}
export let source:Source|'all'='all'
export let sources=sourceName(report.sessions)
export let breakdown=aggregate(report.sessions)
export const current = ()=>report.sessions[Number(session.value)]
export function populateSessions(){
  session.replaceChildren()
  for(const key of sourceOrder){
    const group=node('optgroup')
    group.label=SOURCE_LABELS[key]
    report.sessions.forEach((s,i)=>{
      if(s.source===key)group.append(new Option(s.id+(s.parent?' ← '+s.parent:''),String(i)))
    })
    if(group.children.length)session.append(group)
  }
}
export function setSource(key:Source|'all'){
  if(key===source)return
  const previous=current()?.id
  source=key
  report=full
  if(key!=='all'){
    const sessions=full.sessions.filter(s=>s.source===key)
    const summary:Report['summary']={requests:0,complete:0,uncachedInput:0,cacheRead:0,hitRate:null}
    for(const s of sessions){
      for(const field of ['requests','complete','uncachedInput','cacheRead'] as const)summary[field]+=s.summary[field]
    }
    const input=summary.cacheRead+summary.uncachedInput
    summary.hitRate=input?summary.cacheRead/input:null
    report={...full,sessions,summary,sources:[key],warnings:full.warnings.filter(w=>w.startsWith(key+'-'))}
  }
  sources=sourceName(report.sessions)
  breakdown=aggregate(report.sessions)
  ui.page=0
  ui.activeQuestion=undefined
  ui.single=ui.expanded=false
  populateSessions()
  const index=report.sessions.findIndex(s=>s.id===previous)
  if(index>=0)session.value=String(index)
}
export function lazy(detail:HTMLDetailsElement,build:()=>void){
  if(detail.open)build()
  else detail.ontoggle=()=>{
    if(!detail.open)return
    detail.ontoggle=null
    build()
  }
}
export async function copyText(button:HTMLButtonElement,text:string){
  button.disabled=true
  try{await navigator.clipboard.writeText(text);button.textContent=t('Copied','已复制');return true}
  catch{button.textContent=t('Clipboard unavailable · select text manually','剪贴板不可用，请手动选择文字');return false}
  finally{button.disabled=false}
}

export function currentOnly(){
  return t('Only this conversation ('+current()?.id+')','只看当前这条（'+current()?.id+'）')
}
