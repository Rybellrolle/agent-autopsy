import type {ReportSession} from './types.js'

type Message={step:number;number:number;time:string|null;text:string;truncated:boolean}
type Event={kind:'user'|'result'|'system'|'compression'|'other';step:number;time:string|null;message?:Message}
type Frame={answer?:Message|null;commentary?:boolean;prompt:Message|null;events:Event[];gap:boolean}

// Browser-only data. Never attach these objects to a session or to Report.
export function matchConversation(text:string,sessions:ReportSession[],includeMessages=true){
  // Codex uses nonblank JSONL line numbers as request steps. Replay only the
  // presentation events, never the model's raw user-role context or tool output.
  function codex(){
    const candidates=sessions.filter(s=>s.source==='codex'&&s.turns.length>0)
    if(!candidates.length)return null
    const frames:Frame[]=[]
    const stamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null
    const snapshots=new Set<string>()
    let task:string|null=null,start=0,step=0,number=0,index=0
    let prompt:Message|null=null,answer:Message|null=null,visible=false,conflict=false
    let phase='',model='',record:Record<string,unknown>|null=null
    function clearResponse(){
      record=null
      phase=''
      answer=null
      visible=conflict=false
    }
    const fields=['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens','total_tokens']
    for(const line of text.split(/\r?\n/)){
      if(!line.trim())continue
      if(candidates.every(s=>s.turns.length<=index))break
      step++
      let row
      try{row=JSON.parse(line)}catch{return null}
      const p=row?.payload
      if(!p||typeof p!=='object'||(step===1)!==(row.type==='session_meta'))return null
      if([p.status,row.status].some(status=>status!==undefined&&status!=='completed')){
        task=null
        prompt=null
        clearResponse()
        continue
      }
      const time=stamp(row.timestamp)
      if(row.type==='event_msg'&&p.type==='task_started'){
        start=step
        task=typeof p.turn_id==='string'&&p.turn_id?p.turn_id:null
        prompt=null
        model=''
        clearResponse()
      }else if(row.type==='event_msg'&&(p.type==='turn_aborted'||p.type==='task_complete')){
        task=null
        prompt=null
        clearResponse()
      }else if(row.type==='turn_context'){
        model=p.model
      }else if(includeMessages&&row.type==='event_msg'&&p.type==='item_completed'&&task){
        const item=p.item
        if(item?.type!=='UserMessage'&&item?.type!=='AgentMessage')continue
        if(p.turn_id!==task){task=null;prompt=null;clearResponse();continue}
        const user=item.type==='UserMessage'
        const parts=Array.isArray(item.content)?item.content.filter((x:unknown)=>
          x&&typeof x==='object'&&'type' in x&&x.type===(user?'text':'Text')):[]
        const body=parts.length===1&&typeof parts[0].text==='string'?parts[0].text:''
        const msg=body?{step,time,number:++number,text:body,truncated:false}:null
        if(user){
          if(record||answer)conflict=true
          prompt=typeof item.client_id==='string'&&item.client_id?msg:null
        }else{
          if(answer||record)conflict=true
          answer=msg
          phase=item.phase
        }
      }else if(includeMessages&&row.type==='response_item'&&p.type==='message'&&p.role==='assistant'){
        const part=Array.isArray(p.content)&&p.content.length===1?p.content[0]:null
        if(visible||record||!answer||p.status!=='completed'||p.phase!==phase||
          part?.type!=='output_text'||part.text!==answer.text)conflict=true
        visible=true
      }else if(row.type==='token_usage_record'){
        if(record||!task||p.turn_id!==task)conflict=true
        record=p.usage
        model=p.model??model
      }else if(row.type==='event_msg'&&p.type==='token_count'){
        const a=p.info?.last_token_usage,b=p.info?.total_token_usage
        if(!a||!b){task=null;prompt=null;clearResponse();continue}
        const key=JSON.stringify(fields.map(k=>[a[k],b[k]]))
        if(snapshots.has(key))continue
        snapshots.add(key)
        const linked=task&&record&&fields.every(k=>a[k]===record?.[k])
        for(let j=candidates.length-1;j>=0;j--){
          const turn=candidates[j].turns[index]
          if(!turn)continue
          if(turn.step!==step||!time||turn.time!==time||turn.status!=='done'||
             typeof model!=='string'||turn.model==='unknown'||turn.model!==model.toLowerCase()||
             turn.cacheRead!==a.cached_input_tokens||turn.uncachedInput!==a.input_tokens-a.cached_input_tokens||
             turn.output!==a.output_tokens||turn.reasoning!==a.reasoning_output_tokens||
             a.total_tokens!==a.input_tokens+a.output_tokens||
             (turn.promptStep!=null&&turn.promptStep!==start))candidates.splice(j,1)
        }
        if(includeMessages){
          const ok=!!linked&&!conflict
          const reply=ok&&visible&&answer&&(phase==='commentary'||phase==='final_answer')?answer:null
          frames.push({prompt:ok?prompt:null,answer:reply,commentary:phase==='commentary',events:[],gap:!ok})
        }
        index++
        clearResponse()
      }
    }
    const matches=candidates.filter(s=>s.turns.length<=index)
    if(matches.length!==1)return null
    const s=matches[0]
    // The CLI has already invalidated origins across unknown events and gaps.
    if(includeMessages)s.turns.forEach((t,i)=>{
      if(t.promptStep==null)frames[i]={prompt:null,events:[],gap:true}
    })
    return {id:s.id,first:null,frames:frames.slice(0,s.turns.length)}
  }
  if(sessions.some(s=>s.source==='codex')){
    const firstLine=text.match(/^[^\S\n]*\S.*$/m)?.[0]
    if(firstLine){
      try{if(JSON.parse(firstLine)?.type==='session_meta')return codex()}
      catch{return null}
    }
  }
  if(!sessions.some(s=>s.source==='antigravity'))return null
  const frames:Frame[]=[]
  const requests:{step:number;time:string|null;uncachedInput:number|null;cacheRead:number|null;status:string}[]=[]
  let first:Message|null=null,prompt:Message|null=null,events:Event[]=[]
  let previous=-1,number=0,gap=false
  const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null
  for(const line of text.split(/\r?\n/)){
    if(!line.trim())continue
    let row
    try{row=JSON.parse(line)}catch{gap=true;prompt=null;continue}
    const step=count(row?.step_index)
    if(step===null){gap=true;prompt=null;continue}
    if(step<=previous)return null
    if(step!==previous+1){gap=true;prompt=null}
    previous=step
    const stamp=typeof row.created_at==='string'?Date.parse(row.created_at):NaN
    const time=Number.isFinite(stamp)?new Date(stamp).toISOString():null
    if(row.type==='PLANNER_RESPONSE'&&row.source==='MODEL'){
      const status=row.status==='DONE'?'done':row.status==='ERROR'||row.status==='FAILED'?'failed':
        row.status==='CANCELED'||row.status==='CANCELLED'?'cancelled':'unknown'
      requests.push({step,time,status,uncachedInput:count(row.input_tokens),cacheRead:count(row.cache_read_tokens)})
      if(includeMessages)frames.push({prompt,events,gap})
      events=[]
      gap=false
    }else if(!includeMessages)continue
    else if(row.type==='USER_INPUT'&&row.source==='USER_EXPLICIT'){
      const raw=typeof row.content==='string'?row.content:''
      const body=raw.split(/<ADDITIONAL_METADATA\b/i,1)[0].replace(/^\s*<USER_REQUEST>\s*/i,'').split(/<\/USER_REQUEST>/i,1)[0].trim()
      prompt={step,time,number:++number,text:body,truncated:Array.isArray(row.truncated_fields)&&row.truncated_fields.includes('content')}
      if(!first&&frames.length===0&&!gap)first=prompt
      events.push({kind:'user',step,time,message:prompt})
    }else{
      const kind=row.source==='MODEL'&&row.type==='GENERIC'?'result':
        row.source!=='SYSTEM'?'other':['COMPRESSION','CONTEXT_COMPRESSION'].includes(row.type)?'compression':'system'
      events.push({kind,step,time})
    }
  }
  // A log may have grown since the scan. Require a unique complete prefix,
  // including a timestamp, rather than guessing from the directory order.
  const matches=sessions.filter(s=>s.source==='antigravity'&&s.turns.length<=requests.length&&s.turns.some(x=>x.time)&&s.turns.every((turn,i)=>{
    const r=requests[i]
    return turn.step===r.step&&turn.time===r.time&&turn.status===r.status&&
      turn.uncachedInput===r.uncachedInput&&turn.cacheRead===r.cacheRead
  }))
  if(matches.length!==1)return null
  const s=matches[0]
  return {id:s.id,first,frames:frames.slice(0,s.turns.length)}
}
