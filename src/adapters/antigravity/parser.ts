import {measure} from '../measure.js'
import { posix, win32 } from 'node:path'
import type { Call, Result, Session, Turn } from '../../types.js'

type Row = Record<string, unknown>
type Lines = Iterable<string> | AsyncIterable<string>
type Warn = (code:string) => void
type Group = {turn:Turn; calls:(string|null)[]; results:(string|null)[]; commands:boolean[]}

function object(value:unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decode(line:string): Row|null {
  try {
    const row:unknown = JSON.parse(line)
    return object(row) ? row : null
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}

function natural(value:unknown):number|null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function coordinate(value:unknown) {
  return natural(typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value)
}

function callId(value:unknown) {
  return typeof value === 'string' && value.trim() ? value : null
}

function normalizeCall(row:Row, files:Map<string,string>, warn:Warn):Call {
  const name = row.name
  if (typeof name !== 'string') {
    warn('invalid-call')
    return {category:'other'}
  }
  if (/^(run_command|command_status|send_command_input)$/.test(name)) return {category:'command'}
  if (/^(read_url_content|search_web|browser_subagent|webview_browser|view_content_chunk)$/.test(name)) return {category:'web'}
  const write = /^(write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content)$/.test(name)
  if (!write && name !== 'read_file') return {category:'other'}
  const call:Call = {category:write ? 'write' : 'read'}
  const args = object(row.args) ? row.args : {}
  const path = args.Path ?? args.TargetFile ?? args.AbsolutePath
  if (typeof path === 'string' && path.trim()) {
    const key = /^[a-z]:[\\/]|^\\\\/i.test(path) ? win32.normalize(path) : posix.normalize(path)
    if (!files.has(key)) files.set(key, 'F' + String(files.size+1).padStart(2,'0'))
    call.file = files.get(key)
  } else warn('invalid-call')
  if (write) return call
  if ('ImageOptions' in args) return {category:'media',file:call.file}
  if ('ByteOffset' in args) {
    const offset = coordinate(args.ByteOffset)
    if (offset !== null) call.offset = offset
    else warn('invalid-call')
  } else if ('StartLine' in args || 'EndLine' in args) {
    const start = 'StartLine' in args ? coordinate(args.StartLine) : 1
    const end = 'EndLine' in args ? coordinate(args.EndLine) : undefined
    if (start && (end===undefined || (end && start <= end))) Object.assign(call,{start,end})
    else warn('invalid-call')
  } else if (Object.keys(args).every(key => key === 'Path' || key === 'AbsolutePath')) call.whole = true
  return call
}

function modelName(value:unknown) {
  if (typeof value !== 'string' || value.length > 80) return 'unknown'
  const name = value.trim().toLowerCase().replace(/^models\//,'').replaceAll('_','-')
  return /^(gemini|claude|gpt)(-(\d{1,2}(\.\d{1,2})?|pro|flash|lite|hydrogen|helium|tiered|neon|low|medium|high|xhigh|orchestrator|thinking|preview|opus|sonnet|haiku|mini|nano|codex|max|turbo|instant|fast)){1,6}$/.test(name) ? name : 'unknown'
}

function request(row:Row, step:number, boundary:Turn['boundary'], files:Map<string,string>, warn:Warn):Group {
  const status = row.status === 'DONE' ? 'done'
    : row.status === 'ERROR' || row.status === 'FAILED' ? 'failed'
    : row.status === 'CANCELED' || row.status === 'CANCELLED' ? 'cancelled' : 'unknown'
  if (status === 'unknown') warn('unknown-status')
  function usage(value:unknown) {
    const number = natural(value)
    if (value != null && number === null) warn('invalid-usage')
    return number
  }
  const stamp = row.created_at
  const time = typeof stamp === 'string' && /^\d{4}-\d\d-\d\dT/.test(stamp) && Number.isFinite(Date.parse(stamp))
    ? new Date(stamp).toISOString() : null
  if (row.tool_calls != null && !Array.isArray(row.tool_calls)) warn('invalid-call')
  const raw:Row[] = Array.isArray(row.tool_calls) ? row.tool_calls.map(c=>object(c)?c:{}) : []
  const turn:Turn = {
    step, time, status, model:modelName(row.model), boundary,
    uncachedInput:usage(row.input_tokens), cacheRead:usage(row.cache_read_tokens),
    cacheWrite:usage(row.cache_write_tokens), output:usage(row.output_tokens), reasoning:usage(row.reasoning_tokens),
    calls:raw.map(c=>normalizeCall(c,files,warn)), results:[]
  }
  if (turn.model === 'unknown') warn('unknown-model')
  if (turn.uncachedInput === null || turn.cacheRead === null) warn('incomplete-usage')
  return {turn,calls:raw.map(c=>callId(c.id ?? c.tool_call_id)),results:[],commands:raw.map(c=>c.name==='run_command')}
}

function cut(row:Row) {
  return Array.isArray(row.truncated_fields) && row.truncated_fields.includes('content')
}

function uniqueIndices(ids:(string|null)[]) {
  const unique = new Map<string,number>()
  ids.forEach((id,i)=>{ if (id) unique.set(id,unique.has(id) ? -1 : i) })
  return unique
}

type Span = {start:number;end:number;total:number}
// Inspect only the result envelope. File contents may quote other tool results.
function readSpan(content:unknown):Span|undefined {
  if(typeof content!=='string')return
  const header=content.slice(0,512)
  const m=/^(?:Created At: \d{4}-[^\r\n]+\r?\nCompleted At: \d{4}-[^\r\n]+\r?\n){0,2}Showing lines (\d+)-(\d+) of (\d+)\r?(?:\n|$)/.exec(header)
  if(!m || (m[0].length===512 && content.length>512))return
  const start=coordinate(m[1]),end=coordinate(m[2]),total=coordinate(m[3])
  if(start && end && total && start<=end && end<=total)return {start,end,total}
}

// Only strip timestamp pairs preceding a validated line envelope. Keep all body bytes.
function measureResult(content:string,truncated:boolean){
  let comparable=content
  if(!truncated && content.startsWith('Created At: ') && readSpan(content)){
    const header=content.slice(0,512)
    const offset=header.indexOf('Showing lines ')
    const times=header.slice(0,offset).trimEnd().split(/\r?\n/)
    if(offset>0 && times.length%2===0 && times.every(line=>{
      const stamp=line.slice(line.indexOf(': ')+2)
      return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(stamp)&&Number.isFinite(Date.parse(stamp))
    }))comparable=content.slice(offset)
  }
  return measure(content,truncated,comparable)
}

function associate(group:Group, warn:Warn, spans:Map<Result,Span>) {
  const {turn,calls,results} = group
  if (calls.length !== results.length) {
    warn('group-mismatch')
    warn(calls.length>results.length?'missing-result':'surplus-result')
  }
  const sources = uniqueIndices(calls), targets = uniqueIndices(results)
  const conflict=turn.status==='conflict' || turn.results.some(r=>r.matchReason==='duplicateStep')
  const paired=(j:number)=>{
    const id=calls[j]
    return !!id && sources.get(id)===j && (targets.get(id)??-1)>=0
  }
  const unknownRange=turn.calls.some((c,j)=>c.category==='read' && !paired(j) && (!c.file || (!c.whole && c.start===undefined)))
  const otherCommand=turn.calls.some((c,j)=>c.category==='command' && !group.commands[j])
  const candidates=new Map<Result,number>()
  const counts=new Map<number,number>()
  turn.results.forEach((result,i)=>{
    if(result.matchReason==='duplicateStep')return
    const id = results[i]
    const index = id && targets.get(id) === i ? sources.get(id) : undefined
    if (index !== undefined && index >= 0) {
      result.callIndex=index
      result.attribution='exact'
    } else if(conflict) result.matchReason='duplicateStep'
    else if (calls.length === 1 && results.length === 1 && !(id && calls[0])) {
      result.callIndex=0
      result.attribution='inferred'
    } else if (id) {
      warn('group-mismatch')
      result.matchReason='idConflict'
    } else if(calls.length!==results.length) result.matchReason='unequalGroup'
    else {
      result.matchReason='noEvidence'
      const span=spans.get(result)
      if(result.missing || result.truncated || (!span && result.exitCode===null))return
      if(span ? (!result.success || result.exitCode!==null || unknownRange) : otherCommand)return
      let candidate=-1
      for(const [j,c] of turn.calls.entries()){
        if(span){
          if(c.category!=='read' || !c.file || paired(j))continue
          if(c.whole ? span.start!==1 || span.end!==span.total :
            c.start!==span.start || Math.min(c.end??span.total,span.total)!==span.end)continue
        } else if(!group.commands[j])continue
        counts.set(j,(counts.get(j)??0)+1)
        candidate=candidate===-1?j:-2
      }
      if(candidate!==-1)result.matchReason='ambiguousMatch'
      if(candidate>=0)candidates.set(result,candidate)
    }
  })
  for(const [result,j] of candidates){
    const id=calls[j]
    if(counts.get(j)!==1 || (id && (sources.get(id)!==j || targets.has(id))))continue
    result.callIndex=j
    result.attribution='inferred'
    result.matchReason=spans.has(result)?'range':'commandExit'
  }
}

// Stage only measurements. A later duplicate or a stream error can invalidate a match.
type Pending = Map<number,{result:Result,id:string|null,group:Group,index:number,time:unknown,status:unknown}>
async function recover(session:Session, pending:Pending, full:()=>Lines, warn:Warn, spans:Map<Result,Span>) {
  if (!pending.size) return
  session.coverage.fullScans++
  const staged = new Map<number,{fields:ReturnType<typeof measure>;span?:Span;verifiedId:string|null}|null>()
  try {
    for await (const line of full()) {
      const row=decode(line), step=natural(row?.step_index)
      if (!row || step === null) { warn('full-malformed'); continue }
      const entry=pending.get(step)
      if (!entry) continue
      const id=callId(row.tool_call_id)
      if (staged.has(step) || row.source !== 'MODEL' || row.type !== 'GENERIC' || cut(row) ||
          (entry.time!=null && row.created_at!=null && entry.time!==row.created_at) ||
          (entry.status!=null && row.status!=null && entry.status!==row.status) ||
          (id && entry.id && id !== entry.id) || typeof row.content !== 'string') {
        staged.set(step,null)
        warn('full-invalid')
      } else {
        const verifiedId=typeof entry.time==='string' && Number.isFinite(Date.parse(entry.time)) &&
          row.created_at===entry.time && row.status==='DONE' && entry.status===row.status ? id : null
        staged.set(step,{fields:measureResult(row.content,false),span:readSpan(row.content),verifiedId})
      }
    }
  } catch {
    warn('full-unavailable')
    warn('full-incomplete')
    if(staged.size)warn('full-discarded')
    return
  }
  for (const [step,data] of staged) {
    if (!data) continue
    const {result,group,index,id}=pending.get(step)!
    if(!id && data.verifiedId && group.calls.some(Boolean))group.results[index]=data.verifiedId
    Object.assign(result,data.fields,{missing:false})
    if(data.span)spans.set(result,data.span)
    session.coverage.recovered++
  }
  if (session.coverage.recovered < pending.size) warn('full-incomplete')
}

export async function parseSession(id:string, main:Lines, full:()=>Lines, files:Map<string,string>,
    parents?:Map<string,string>):Promise<Session> {
  const session:Session={source:'antigravity',id,startKnown:false,turns:[],warnings:[],coverage:{truncated:0,recovered:0,fullScans:0}}
  const warnings=new Set<string>()
  const warn:Warn=code=>warnings.add(code)
  const seen=new Map<number,Turn|Result|null>()
  const pending:Pending=new Map()
  const spans=new Map<Result,Span>()
  const groups:Group[]=[]
  let group:Group|null=null, boundary:Turn['boundary']=null, previous=-1
  let promptStep:number|undefined
  let systemStarted=false
  function stop(reason:Turn['boundary'],keepOrigin=false) {
    if(reason==='gap'&&!keepOrigin){
      promptStep=undefined
      systemStarted=false
    }
    if(group?.calls.length)groups.push(group)
    group=null
    if (reason === 'gap' || !boundary) boundary=reason
    if (reason === 'gap' && !session.turns.length) session.startKnown=false
  }
  for await (const line of main) {
    const row=decode(line), step=natural(row?.step_index)
    if (!row || step === null) {
      warn(row ? 'invalid-step' : 'invalid-line')
      stop('gap')
      continue
    }
    if (parents && typeof row.parent_session_id === 'string') {
      const parent=parents.get(row.parent_session_id)
      if (parent && parent !== id && !warnings.has('parent-conflict')) {
        if (session.parent && session.parent !== parent) {
          delete session.parent
          warn('parent-conflict')
        } else session.parent=parent
      }
    }
    if (!seen.size && step === 0 && !boundary) session.startKnown=true
    if (seen.has(step)) {
      warn('duplicate-step')
      stop('gap')
      const existing=seen.get(step)
      if (existing && 'calls' in existing) existing.status='conflict'
      else if (existing) {
        pending.delete(step)
        existing.success=false
        existing.matchReason='duplicateStep'
        existing.attribution='unattributed'
        existing.callIndex=null
        delete existing.fingerprint
      }
      continue
    }
    if (previous !== -1 && step !== previous+1) {
      warn('gap')
      stop('gap')
    }
    previous=step
    seen.set(step,null)
    if (row.source === 'MODEL' && row.type === 'PLANNER_RESPONSE') {
      stop(null)
      group=request(row,step,boundary,files,warn)
      if(promptStep!==undefined)group.turn.promptStep=promptStep
      else if(systemStarted)group.turn.systemStarted=true
      session.turns.push(group.turn)
      seen.set(step,group.turn)
      boundary=null
    } else if (row.source === 'MODEL' && row.type === 'GENERIC') {
      if (!group?.calls.length) { warn('orphan-result'); warn('surplus-result'); continue }
      const valid=typeof row.content === 'string'
      if (!valid) warn('invalid-result')
      const exitCode=typeof row.exit_code === 'number' && Number.isSafeInteger(row.exit_code) ? row.exit_code : null
      const result:Result={
        step,callIndex:null,attribution:'unattributed',exitCode,
        missing:!valid,success:row.status === 'DONE' && (row.exit_code == null || exitCode === 0),
        ...measureResult(typeof row.content === 'string' ? row.content : '',cut(row))
      }
      if (!valid) delete result.fingerprint
      const span=!result.truncated && readSpan(row.content)
      if(span)spans.set(result,span)
      group.results.push(callId(row.tool_call_id))
      group.turn.results.push(result)
      seen.set(step,result)
      if (result.truncated) {
        session.coverage.truncated++
        pending.set(step,{result,id:callId(row.tool_call_id),group,index:group.results.length-1,time:row.created_at,status:row.status})
      }
    } else if (row.source === 'USER_EXPLICIT' && row.type === 'USER_INPUT') {
      stop(null)
      promptStep=step
      systemStarted=false
    } else if (row.source==='SYSTEM' && row.type==='SYSTEM_MESSAGE'){
      stop(null)
      if(step===0 && session.startKnown)systemStarted=true
    } else if (row.source==='SYSTEM' && row.type==='ERROR_MESSAGE'){
      // A recorded error interrupts tool matching and cache comparisons, not the active question.
      warn('system-error')
      stop('gap',true)
    }
    else if (row.source === 'SYSTEM' && row.type === 'CHECKPOINT') stop(null)
    else if (row.source === 'SYSTEM' && (row.type === 'COMPRESSION' || row.type === 'CONTEXT_COMPRESSION')) stop('compression')
    else {
      warn('unknown-event')
      stop('gap')
    }
  }
  stop(null)
  await recover(session,pending,full,warn,spans)
  for(const [result,span] of spans)result.span=span
  for(const g of groups)associate(g,warn,spans)
  session.warnings=[...warnings]
  return session
}
