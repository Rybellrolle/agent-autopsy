import type {ReportSession} from './types.js'

export function localDay(time:string|null){
  const date=time?new Date(time):null
  if(!date||!Number.isFinite(date.getTime()))return ''
  const pad=(v:number)=>String(v).padStart(2,'0')
  return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())
}

// Keep the same eligibility rules as summarize().
export function usage(sessions:ReportSession[]){
  type Row={
    key:string; count:number; uncached:number; cached:number; average:number; rate:number|null
    session:number; index:number; peak:number; prompt?:number
  }
  const mixed=new Set(sessions.map(s=>s.source)).size>1
  const models=new Map<string,Row>(), days=new Map<string,Row>(), prompts=new Map<string,Row>()
  const system=new Map<string,Row>(),unlinked=new Map<string,Row>()
  sessions.forEach((s,session)=>s.turns.forEach((turn,index)=>{
    const {uncachedInput:u,cacheRead:c}=turn
    if(turn.status!=='done'||u==null||c==null||u<0||c<0)return
    const add=(map:Map<string,Row>,key:string)=>{
      let row=map.get(key)
      if(!row){
        row={key,count:0,uncached:0,cached:0,average:0,rate:null,session,index,peak:-1}
        map.set(key,row)
      }
      row.count++
      row.uncached+=u
      row.cached+=c
      row.average=row.uncached/row.count
      const total=row.uncached+row.cached
      row.rate=total?row.cached/total:null
      if(u>row.peak){
        row.peak=u
        row.session=session
        row.index=index
      }
      return row
    }
    add(days,localDay(turn.time))
    add(models,mixed?(s.source==='codex'?'Codex':'Antigravity')+' · '+turn.model:turn.model)
    if(turn.promptStep!=null)add(prompts,s.id+' #'+turn.promptStep).prompt=turn.promptStep
    else add(turn.systemStarted?system:unlinked,s.id)
  }))
  const ranked=(map:Map<string,Row>)=>[...map.values()].sort((a,b)=>b.uncached-a.uncached)
  const totals=(map:Map<string,Row>)=>[...map.values()].reduce((sum,row)=>({
    count:sum.count+row.count,uncached:sum.uncached+row.uncached
  }),{count:0,uncached:0})
  const origins={prompts:totals(prompts),system:totals(system),unlinked:totals(unlinked)}
  return {
    models:[...models.values()].sort((a,b)=>b.average-a.average),
    days:[...days.values()].sort((a,b)=>b.key.localeCompare(a.key)),
    prompts:ranked(prompts),system:ranked(system),unlinked:ranked(unlinked),origins,
    unknown:origins.unlinked.uncached,unknownCount:origins.unlinked.count
  }
}

// Runs on demand in the offline report. Never infer a question from position alone.
export function questionTrace(session:ReportSession,prompt:number){
  type Turn=ReportSession['turns'][number]
  type Signal=ReportSession['findings'][number]
  type Step={turn:Turn;index:number;input:number|null;change:number|null;signals:Signal[];previous?:Turn}
  const signals=new Map<number,Signal[]>()
  for(const f of session.findings){
    const e=f.evidence
    const burden=f.rule==='carry' && !e.truncated && (Number(e.estimate)>=10000 ||
      (Number(e.requests)>=3 && Number(e.carry)>=30000))
    if(!burden && !['drop','duplicate','suspectedDuplicate','overlap','restored','modified'].includes(f.rule))continue
    if(!signals.has(f.step))signals.set(f.step,[])
    signals.get(f.step)!.push(f)
  }
  const steps:Step[]=[], files=new Set<string>(), categories=new Map<string,number>()
  const reads=new Map<string,number>()
  let peak:Step|undefined,growth:Step|undefined
  let largest:{turn:Turn;index:number;result:Turn['results'][number]}|undefined
  let uncached=0,cached=0,measured=0,calls=0,compressions=0,unsuccessful=0,unassigned=0,truncated=0
  for(const [index,turn] of session.turns.entries()){
    if(turn.promptStep!==prompt)continue
    const {uncachedInput:u,cacheRead:c}=turn
    const input=turn.status==='done' && u!=null && c!=null && u>=0 && c>=0 ? u:null
    const prev=steps.at(-1)
    const change=prev && prev.index+1===index && !turn.boundary && turn.model!=='unknown' &&
      prev.turn.model===turn.model && prev.input!==null && input!==null ? input-prev.input:null
    const step={turn,index,input,change,previous:change!==null?prev?.turn:undefined,signals:signals.get(turn.step)??[]}
    steps.push(step)
    if(input!==null){
      measured++
      uncached+=input
      cached+=c!
      if(!peak || input>peak.input!)peak=step
      if(change!==null && change>(growth?.change??0))growth=step
    }
    if(turn.boundary==='compression')compressions++
    for(const call of turn.calls){
      calls++
      categories.set(call.category,(categories.get(call.category)??0)+1)
      if(call.file)files.add(call.file)
      if(call.file && call.category==='read')reads.set(call.file,(reads.get(call.file)??0)+1)
    }
    for(const result of turn.results){
      if(!result.success)unsuccessful++
      if(result.attribution==='unattributed')unassigned++
      if(result.truncated)truncated++
      if(!result.missing && !result.truncated && result.chars!=null && result.chars>(largest?.result.chars??0))
        largest={turn,index,result}
    }
  }
  if(!peak)return null
  const frequentReads=[...reads].filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]).slice(0,3)
  return {steps,peak,growth,largest,uncached,cached,measured,categories,calls,files:files.size,frequentReads,
    compressions,unsuccessful,unassigned,truncated}
}
