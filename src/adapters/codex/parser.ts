import type {Session,Turn,Call,Result} from '../../types.js'
import {measure} from '../measure.js'

type Row=Record<string,unknown>
const object=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v)
const natural=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
function model(v:unknown){
  if(typeof v!=='string'||v.length>80)return 'unknown'
  const name=v.toLowerCase()
  return /^(?:o\d{1,2}|gpt-\d{1,2}(?:\.\d{1,2})?o?|codex)(?:-(?:mini|nano|pro|codex|max|fast|high|low|medium|xhigh|preview|astra|spark|latest|chat|20\d\d-\d\d-\d\d)){0,4}$/.test(name)?name:'unknown'
}
function usage(v:unknown){
  if(!object(v))return
  const {input_tokens:i,cached_input_tokens:c,output_tokens:o,reasoning_output_tokens:r,
    total_tokens:t,cache_write_input_tokens:w}=v
  if(!natural(i)||!natural(c)||!natural(o)||!natural(r)||!natural(t)||c>i||r>o||i+o!==t)return
  if(w!=null&&(!natural(w)||w>i-c))return
  return {i,c,o,r,t,w:w??null}
}
type Usage=NonNullable<ReturnType<typeof usage>>
const fields=['i','c','o','r','t'] as const
function equal(a:Usage,b:Usage){
  return fields.every(k=>a[k]===b[k])&&a.w===b.w
}
function delta(total:Usage,previous:Usage,last:Usage){
  return fields.every(k=>total[k]-previous[k]===last[k])&&
    (total.w===null||previous.w===null||last.w===null||total.w-previous.w===last.w)
}

function tool(p:Row,files:Map<string,string>):Call{
  const name=p.name
  if(typeof name!=='string')return {category:'other'}
  if(/^(exec|exec_command|shell|shell_command|write_stdin)$/.test(name))return {category:'command'}
  if(/^(web|web_search|web_search_preview)$/.test(name))return {category:'web'}
  if(name==='apply_patch')return {category:'write'}
  const write=name==='write_file'||name==='edit_file'
  if(!write&&name!=='read_file')return {category:'other'}
  const call:Call={category:write?'write':'read'}
  let args=p.arguments??p.input
  if(typeof args==='string'){
    try{args=JSON.parse(args)}catch(e){if(e instanceof SyntaxError)return call;throw e}
  }
  if(!object(args)||typeof args.path!=='string'||!args.path.trim())return call
  if(!files.has(args.path))files.set(args.path,'F'+String(files.size+1).padStart(2,'0'))
  call.file=files.get(args.path)
  if(write)return call
  if(Object.keys(args).length===1)call.whole=true
  else if(Object.keys(args).every(k=>['path','start_line','end_line','startLine','endLine'].includes(k))){
    const start=args.start_line??args.startLine,end=args.end_line??args.endLine
    if(natural(start)&&start>0&&natural(end)&&end>=start)Object.assign(call,{start,end})
  }
  return call
}

function output(p:Row,step:number):Result{
  const v=p.output
  const text=typeof v==='string'?v:Array.isArray(v)&&v.every(x=>object(x)&&typeof x.text==='string')?
    v.map(x=>x.text).join('\n'):null
  const truncated=p.truncated===true||text===null
  return {step,attribution:'unattributed',callIndex:null,exitCode:null,success:text!==null,
    ...measure(text??'',truncated),missing:text===null||undefined}
}

// Only metadata observed in the sample is transparent to continuity.
const metadata=new Set(['world_state','inter_agent_communication_metadata','event_msg.thread_settings_applied',
  'event_msg.item_completed','response_item.additional_tools','response_item.message','response_item.reasoning',
  'response_item.configuration_update','response_item.agent_message'])

export async function parseCodex(id:string,lines:Iterable<string>|AsyncIterable<string>,files=new Map<string,string>(),ids=new Map<string,string>()){
  const s:Session={id,source:'codex',startKnown:false,turns:[],warnings:[],coverage:{truncated:0,recovered:0,fullScans:0}}
  const counts:Record<string,number>={}
  function warn(code:string,n=1){
    if(!counts[code])s.warnings.push(code)
    counts[code]=(counts[code]??0)+n
  }
  let repeated=0,waitingForUsage=false,reply=false
  let taskId:string|undefined
  function belongsToTask(p:Row){
    return taskId===undefined||p.turn_id==null||p.turn_id===taskId
  }
  function flushRepeated(aborted=false){
    if(repeated)warn(aborted?'aborted-no-new-usage':'duplicate-usage',repeated)
    repeated=0
  }
  let previous:Usage|undefined,record:Usage|undefined
  let activeModel='unknown',step=0,promptStep:number|undefined,gap=false,invalid=false
  // Keep snapshots distinct even if an earlier event is replayed out of order.
  const snapshots=new Set<string>()
  const seen=new Set<string>()
  const pending=new Map<string,{turn:Pick<Turn,'calls'|'results'>,index:number}>()
  const group=()=>({calls:[] as Call[],results:[] as Result[]})
  let current=group()
  function interrupt(code:string){
    if(!s.turns.length)s.startKnown=false
    flushRepeated()
    waitingForUsage=reply=false
    warn(code)
    gap=true
    promptStep=undefined
    pending.clear()
    record=undefined
    current=group()
  }
  for await(const line of lines){
    if(!line.trim())continue
    step++
    let row:unknown
    try{row=JSON.parse(line)}catch(e){
      if(!(e instanceof SyntaxError))throw e
      interrupt('invalid-line')
      continue
    }
    if(!object(row)||!object(row.payload)){interrupt('unknown-event');continue}
    const p=row.payload
    if(typeof row.type!=='string'||row.type.includes('.')){interrupt('unknown-event');continue}
    const kind=row.type==='event_msg'||row.type==='response_item'?
      row.type+'.'+(typeof p.type==='string'?p.type:''):row.type
    if([row.status,p.status].some(x=>x!==undefined&&x!=='completed')){
      // Exclude this event but keep its cumulative checkpoint for the next request.
      if(kind==='event_msg.token_count'&&object(p.info)){
        previous=usage(p.info.total_token_usage)
        const a=usage(p.info.last_token_usage)
        if(a&&previous)snapshots.add(JSON.stringify([a,previous]))
      }
      if(kind==='token_usage_record')invalid=true
      interrupt('unknown-status')
      continue
    }
    if(waitingForUsage&&belongsToTask(p)&&((kind==='response_item.message'&&p.role==='assistant')||
        (kind==='event_msg.item_completed'&&object(p.item)&&p.item.type==='AgentMessage')))reply=true
    if(metadata.has(kind))continue
    switch(kind){
      case 'session_meta': {
        if(step!==1){interrupt('unknown-event');break}
        s.startKnown=true
        const sub=object(p.source)&&object(p.source.subagent)?p.source.subagent.thread_spawn:null
        if(object(sub)&&typeof sub.parent_thread_id==='string')s.parent=ids.get(sub.parent_thread_id)
        break
      }
      case 'event_msg.task_started':
        flushRepeated()
        taskId=typeof p.turn_id==='string'?p.turn_id:undefined
        waitingForUsage=true
        reply=false
        promptStep=step
        activeModel='unknown'
        break
      case 'turn_context':
        activeModel=model(p.model)
        break
      case 'event_msg.task_complete':
        flushRepeated()
        waitingForUsage=reply=false
        promptStep=undefined
        if(record||current.calls.length)interrupt('incomplete-usage')
        pending.clear()
        invalid=false
        break
      case 'event_msg.turn_aborted':
        flushRepeated(waitingForUsage&&reply&&belongsToTask(p)&&!record&&!invalid)
        interrupt('cancelled')
        invalid=false
        break
      case 'response_item.function_call':
      case 'response_item.custom_tool_call': {
        const index=current.calls.push(tool(p,files))-1
        const key=p.call_id
        if(typeof key==='string'&&key.trim()){
          if(seen.has(key)){pending.delete(key);warn('idConflict')}
          else {seen.add(key);pending.set(key,{turn:current,index})}
        }
        break
      }
      case 'response_item.function_call_output':
      case 'response_item.custom_tool_call_output': {
        const result=output(p,step)
        if(result.truncated)s.coverage.truncated++
        const key=p.call_id
        const pair=typeof key==='string'?pending.get(key):undefined
        if(pair){
          result.callIndex=pair.index
          result.attribution='exact'
          pair.turn.results.push(result)
          pending.delete(key as string)
        }else{
          result.matchReason='noEvidence'
          current.results.push(result)
        }
        break
      }
      case 'token_usage_record':
        if(record)interrupt('incomplete-usage')
        record=usage(p.usage)
        invalid=!record
        if(p.model!==undefined)activeModel=model(p.model)
        break
      case 'event_msg.token_count': {
        const info=object(p.info)?p.info:{}
        const a=usage(info.last_token_usage),b=usage(info.total_token_usage)
        const snapshot=a&&b?JSON.stringify([a,b]):undefined
        if(snapshot&&snapshots.has(snapshot)){
          if(waitingForUsage&&reply&&belongsToTask(p))repeated++
          else warn('duplicate-usage')
          break
        }
        flushRepeated()
        waitingForUsage=reply=false
        if(snapshot)snapshots.add(snapshot)
        const mismatch=!a||!b||fields.some(k=>a[k]>b[k])||invalid||
          (!!record&&!equal(a,record))||
          (!!previous&&!delta(b,previous,a))
        if(!s.turns.length&&!previous&&a&&b&&!equal(a,b))s.startKnown=false
        previous=b
        record=undefined
        invalid=false
        if(!a||!b||mismatch){interrupt('incomplete-usage');break}
        if(activeModel==='unknown')warn('unknown-model')
        const time=typeof row.timestamp==='string'?Date.parse(row.timestamp):NaN
        s.turns.push({...current,step,promptStep,model:activeModel,status:'done',
          time:Number.isFinite(time)?new Date(time).toISOString():null,boundary:gap?'gap':null,
          uncachedInput:a.i-a.c,cacheRead:a.c,cacheWrite:a.w,output:a.o,reasoning:a.r})
        gap=false
        current=group()
        break
      }
      default:interrupt('unknown-event')
    }
  }
  if(record||current.calls.length||invalid)warn('incomplete-usage')
  flushRepeated()
  if(s.warnings.length)s.warningCounts=counts
  return s
}
