import type {Session,Turn,Call,Result} from '../../types.js'
import {measure} from '../measure.js'

type Row=Record<string,unknown>
const object=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v)
const natural=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const positive=(v:unknown):v is number=>natural(v)&&v>0
const key=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()
const metadata=new Set([
  'session-log-deepseek/delivery-accepted','agent/inbox/spliced','job/registered','job/settled',
  'web/deepseek-search-llm-request','session/title','request/header','request/context','permission/preset',
  'sandbox/mode','approval/policy','approval/asked','approval/decided','workspace/changes','session/end-seed',
  'session/title-llm-request','command/run','command/done','developer/message','todo/write',
  'deliverables/presented','system/message'
])

function model(v:unknown){
  if(typeof v!=='string'||v.length>64)return 'unknown'
  const name=v.toLowerCase()
  return /^deepseek-(?:flash|chat|reasoner)(?:-(?:latest|preview|v\d{1,2}(?:\.\d{1,2})?|20\d\d-?\d\d-?\d\d)){0,2}$/.test(name)?name:'unknown'
}
function usage(v:unknown){
  if(!object(v))return
  const {inputTokens:i,outputTokens:o,cacheReadTokens:c,cacheWriteTokens:w,totalTokens:t}=v
  if(!natural(i)||!natural(o)||!natural(c)||!natural(w)||!natural(t)||i+o+c+w!==t)return
  return {uncachedInput:i,cacheRead:c,cacheWrite:w,output:o,reasoning:null}
}
function tool(data:Row,files:Map<string,string>):Call{
  const name=data.name
  if(name==='pwsh')return {category:'command'}
  if(name==='web_fetch'||name==='web_search')return {category:'web'}
  if(name!=='read'&&name!=='read_image'&&name!=='write'&&name!=='edit')return {category:'other'}
  const call:Call={category:name==='read'?'read':name==='read_image'?'media':'write'}
  let args=data.arguments
  if(typeof args==='string'){
    try{args=JSON.parse(args)}catch(e){if(e instanceof SyntaxError)return call;throw e}
  }
  if(!object(args)||!key(args.file_path))return call
  if(!files.has(args.file_path))files.set(args.file_path,'F'+String(files.size+1).padStart(2,'0'))
  call.file=files.get(args.file_path)
  if(name==='read'){
    const {offset=1,limit}=args
    if(args.offset===undefined&&limit===undefined)call.whole=true
    else if(positive(offset)&&(limit===undefined||positive(limit)&&positive(offset-1+limit))){
      call.start=offset
      if(limit!==undefined)call.end=offset-1+limit
    }
  }
  return call
}

function readSpan(meta:Row){
  const {offset,lines,totalLines}=meta
  if(!positive(offset)||!positive(totalLines)||!Array.isArray(lines)||!lines.length||
    lines.length>totalLines-offset+1||!lines.every((l,i)=>object(l)&&l.number===offset+i&&typeof l.text==='string'))return
  return {start:offset,end:offset-1+lines.length,total:totalLines}
}
function output(message:Row,meta:Row,step:number):Result{
  const v=message.content
  const text=typeof v==='string'?v:Array.isArray(v)&&v.every(x=>object(x)&&typeof x.text==='string')?
    v.map(x=>x.text).join('\n'):null
  const measured=text===null?{chars:0,estimate:0,otherChars:0,truncated:meta.truncated===true}:measure(text,meta.truncated===true)
  return {step,callIndex:null,attribution:'unattributed',exitCode:null,success:message.isError!==true,
    ...measured,missing:text===null||undefined}
}

export async function parseDsh(id:string,lines:Iterable<string>|AsyncIterable<string>,files=new Map<string,string>(),_ids=new Map<string,string>()){
  const s:Session={id,source:'dsh',startKnown:false,turns:[],warnings:[],coverage:{truncated:0,recovered:0,fullScans:0}}
  const counts:Record<string,number>={}
  function warn(code:string,n=1){
    if(!counts[code])s.warnings.push(code)
    counts[code]=(counts[code]??0)+n
  }
  const messages=new Set<string>(),sequences=new Set<number>(),calls=new Set<string>()
  const pending=new Map<string,{turn:Turn,index:number}>()
  let current:Turn|undefined,promptStep:number|undefined,step=0,gap=false,cancelled=false
  let selected:unknown
  function close(){
    if(pending.size)warn('missing-result',pending.size)
    pending.clear()
    current=undefined
  }
  function interrupt(code:string){
    if(!s.turns.length)s.startKnown=false
    close()
    warn(code)
    gap=true
    promptStep=undefined
    selected=undefined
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
    if(!object(row)||typeof row.type!=='string'){interrupt('unknown-event');continue}
    if(metadata.has(row.type))continue
    const d=object(row.data)?row.data:{}
    const message=object(d.message)?d.message:{}
    switch(row.type){
      case 'session':
        if(step===1&&row.version===4)s.startKnown=row.isSeeded!==true
        else interrupt('invalid-session')
        break
      case 'turn/start':
        close()
        cancelled=false
        promptStep=undefined
        break
      case 'step/start':case 'step/end':
        current=undefined
        break
      case 'user/message':
        if(object(d.source)&&d.source.kind==='user')promptStep=step
        break
      case 'model/selection':
        selected=d.model
        break
      case 'turn/end':
        close()
        promptStep=undefined
        if(object(d.reason)&&d.reason.kind==='aborted'){
          if(!cancelled)interrupt('cancelled')
        }else if(!object(d.reason)||d.reason.kind!=='completed')interrupt('unknown-status')
        cancelled=false
        break
      case 'assistant/message': {
        current=undefined
        if(d.interrupted!=null&&d.interrupted!==false){
          cancelled=true
          interrupt('cancelled')
          break
        }
        const tokens=usage(d.usage)
        if(!tokens){interrupt('incomplete-usage');break}
        // Identical token totals can belong to independent requests.
        if(key(message.id)&&messages.has(message.id)||natural(row.seq)&&sequences.has(row.seq)){
          warn('duplicate-usage')
          break
        }
        if(key(message.id))messages.add(message.id)
        if(natural(row.seq))sequences.add(row.seq)
        const name=model((object(message.source)?message.source.model:undefined)??selected)
        if(name==='unknown')warn('unknown-model')
        const time=natural(row.time)&&row.time<=8640000000000000?new Date(row.time).toISOString():null
        current={step,time,promptStep,model:name,status:'done',boundary:gap?'gap':null,...tokens,calls:[],results:[]}
        s.turns.push(current)
        gap=false
        break
      }
      case 'tool/call': {
        if(!current){warn('invalid-call');break}
        const index=current.calls.push(tool(d,files))-1
        if(!key(d.callId)){warn('invalid-call');break}
        if(calls.has(d.callId)){pending.delete(d.callId);warn('idConflict');break}
        calls.add(d.callId)
        pending.set(d.callId,{turn:current,index})
        break
      }
      case 'tool/result': {
        const k=message.toolCallId
        const pair=key(k)?pending.get(k):undefined
        if(!pair)warn('orphan-result')
        const owner=pair?.turn??current
        if(!owner)break
        const meta=object(d.meta)?d.meta:{}
        const result=output(message,meta,step)
        if(pair){
          result.callIndex=pair.index
          result.attribution='exact'
          if(pair.turn.calls[pair.index].category==='read'&&result.success)result.span=readSpan(meta)
          pending.delete(k as string)
        }else{
          result.matchReason='noEvidence'
        }
        owner.results.push(result)
        if(result.truncated)s.coverage.truncated++
        break
      }
      default:interrupt('unknown-event')
    }
  }
  close()
  if(s.warnings.length)s.warningCounts=counts
  return s
}
