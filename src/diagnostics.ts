import type { Call, Finding, ReadRule, ReportSession, Session, Summary, Turn } from './types.js'

type Measured = Turn & { uncachedInput:number, cacheRead:number }

function measured(t: Turn | ReportSession['turns'][number]): t is Measured {
  return t.status === 'done' && t.uncachedInput !== null && t.cacheRead !== null &&
    t.uncachedInput >= 0 && t.cacheRead >= 0
}

function total(t: Measured) { return t.uncachedInput + t.cacheRead }

export function summarize(turns: ReportSession['turns']): Summary {
  let requests = 0, complete = 0, uncachedInput = 0, cacheRead = 0
  for (const t of turns) {
    if (t.status === 'done') requests++
    if (!measured(t)) continue
    complete++
    uncachedInput += t.uncachedInput
    cacheRead += t.cacheRead
  }
  const sum = uncachedInput + cacheRead
  return { requests, complete, uncachedInput, cacheRead, hitRate:sum ? cacheRead / sum : null }
}

function median(sorted: number[]) {
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function startup(s: Session, groups: Map<string,number[]>): Finding | undefined {
  const first = s.turns[0]
  if (!first) return
  const known = s.startKnown && measured(first)
  const value = known ? total(first) : null
  const cached = known ? first.cacheRead > 0 : null
  const peers = [...groups.get(s.source + ':' + first.model + ':' + cached) ?? []]
  if (value !== null && peers.length) peers.splice(peers.indexOf(value), 1)
  const samples = peers.length
  return {
    rule:'startup', step:first.step, confidence:known ? 'measured' : 'uncertain',
    evidence:{
      total:value, cached, samples, median:samples >= 10 ? median(peers) : null,
      p90:samples >= 20 ? peers[Math.ceil(samples * 0.9) - 1] : null,
      percentile:samples >= 20 && value !== null
        ? 100 * peers.filter(x => x <= value).length / samples : null
    }
  }
}

// Boundaries belong to the next segment. Compare a switch or shrink for
// diagnostic clues, but never let its baseline or carry span the transition.
function analyzeUsage(turns: Turn[], findings: Finding[]) {
  let prev: Measured | undefined
  let normal: number[] = []
  const starts: boolean[] = []
  for (const t of turns) {
    if (!measured(t)) {
      starts.push(true)
      prev = undefined
      continue
    }
    if (t.boundary === 'gap') prev = undefined
    const modelChanged = t.model==='unknown'||prev?.model==='unknown' ? null : !!prev && t.model !== prev.model
    const shrink = !!prev && total(t) * 5 < total(prev) * 3
    const start = !prev || !!t.boundary || modelChanged !== false || shrink
    starts.push(start)
    if (start) normal = []
    if (prev && prev.cacheRead >= 2000 && t.cacheRead * 2 <= prev.cacheRead) {
      const beforeTotal = total(prev)
      const totalDelta = total(t) - beforeTotal
      const uncachedDelta = t.uncachedInput - prev.uncachedInput
      const baseline = normal.length >= 2 ? median(normal.sort((a,b) => a-b)) : null
      const seconds = (Date.parse(t.time ?? '') - Date.parse(prev.time ?? '')) / 1000
      findings.push({
        rule:'drop', step:t.step, previous:prev.step, confidence:'candidate',
        evidence:{
          beforeTotal, total:total(t), totalDelta, beforeCache:prev.cacheRead, cacheRead:t.cacheRead,
          uncachedDelta, modelChanged, shrink, seconds:seconds >= 0 ? seconds : null,
          tools:[...new Set(prev.calls.map(c => c.category))].join(','),
          highImpact:modelChanged===false && !shrink && Math.abs(totalDelta)*10 <= beforeTotal && uncachedDelta >= 2000,
          baseline, baselineDelta:baseline === null ? null : Math.max(0,t.uncachedInput - baseline)
        }
      })
    } else if (!start) {
      normal.push(t.uncachedInput)
    }
    prev = t
  }

  // A reverse scan counts the remaining valid requests in O(turns + results).
  const ranked: Finding[] = []
  let requests = 0
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i]
    if (measured(t)) {
      for (const r of groupResults(t)) {
        const { chars, estimate, otherChars, truncated, attribution, callIndex } = r
        const call = callIndex === null || attribution === 'unattributed' ? undefined : t.calls[callIndex]
        ranked.push({
          rule:'carry', step:t.step, file:call?.file, confidence:'estimated',
          evidence:{chars, estimate, otherChars, truncated, attribution, category:call?.category ?? 'group',
            requests, carry:estimate * requests}
        })
      }
    }
    requests = starts[i] ? 0 : requests + 1
  }
  ranked.sort((a,b) => Number(a.evidence.truncated) - Number(b.evidence.truncated) ||
    Number(b.evidence.carry) - Number(a.evidence.carry) || a.step - b.step)
  for (const item of ranked) findings.push(item)
}

function groupResults(t:Turn) {
  const items = t.results.filter(r => !r.missing && r.attribution !== 'unattributed')
  for (const truncated of [false,true]) {
    const group = t.results.filter(r => !r.missing && r.attribution === 'unattributed' && r.truncated === truncated)
    if (!group.length) continue
    const combined = {...group[0], chars:0, estimate:0, otherChars:0}
    for (const r of group) {
      combined.chars += r.chars
      combined.estimate += r.estimate
      combined.otherChars += r.otherChars
    }
    items.push(combined)
  }
  return items
}

type Interval = [number, number]

// Intersect against the disjoint union before inserting this inclusive range.
function insert(lines: Interval[], start:number, end:number) {
  let i = 0, overlap = 0
  while (i < lines.length && lines[i][1] < start - 1) i++
  let j = i, lo = start, hi = end
  while (j < lines.length && lines[j][0] <= end + 1) {
    const [a,b] = lines[j++]
    overlap += Math.max(0, Math.min(end,b) - Math.max(start,a) + 1)
    lo = Math.min(lo,a)
    hi = Math.max(hi,b)
  }
  lines.splice(i,j-i,[lo,hi])
  return overlap
}

interface History {
  unboundedWhole?:boolean
  step:number
  exactLines:Interval[]
  reset?:'modified'|'restored'|'uncertain'
  lines:Interval[]
  ranges:Map<string,{step:number, fingerprint?:string, exact:boolean}>
}

function range(call:Call) {
  if (call.offset !== undefined) return
  if (call.whole) return 'whole'
  if (call.start !== undefined && call.end !== undefined && call.end >= call.start)
    return call.start + '-' + call.end
}

function analyzeReads(turns:Turn[], findings:Finding[]) {
  const histories = new Map<string,History>()
  const attempts = new Map<string,number>()
  for (const t of turns) {
    if (t.boundary || t.status !== 'done') {
      for (const h of histories.values()) h.reset = t.boundary === 'compression' ? 'restored' : 'uncertain'
    }
    if (t.status !== 'done') continue
    const writes = new Set(t.calls.filter(c => c.category === 'write').map(c => c.file))
    const results = new Map(t.results.map(r => [r.callIndex,r]))
    const ambiguous = t.results.some(r => r.attribution === 'unattributed')
    for (const [index,call] of t.calls.entries()) {
      const {file, offset, whole} = call
      if (call.category !== 'read' || !file) continue
      const r = results.get(index)
      const linked = r && !r.missing && r.attribution !== 'unattributed' && r.success && !r.truncated &&
        !writes.has(file) && !writes.has(undefined)
      const span=r?.span
      const start=span?.start??call.start, end=span?.end??call.end
      const partialWhole=whole && span && (span.start!==1 || span.end!==span.total)
      const mismatch=span && !whole && (start!==call.start || end!==Math.min(call.end??span.total,span.total))
      const key=partialWhole || mismatch ? undefined : range(call)
      const observedOpenRange=call.start!==undefined && call.end===undefined && span?.start===call.start
      const exact=r?.attribution==='exact'
      const fingerprint=linked?r.fingerprint:undefined
      const prior = histories.get(file)
      const h:History = prior && !prior.reset ? prior : {step:t.step, lines:[], exactLines:[], ranges:new Map()}
      const same = key ? h.ranges.get(key) : undefined
      const hadLines = h.unboundedWhole || h.lines.length > 0
      let measuredRange=false
      if(!linked && same)same.fingerprint=undefined
      let overlapLines:number|null=null
      if(linked && offset===undefined && start!==undefined && end!==undefined && (key || partialWhole || observedOpenRange)){
        const hadExact=h.exactLines.length>0
        const overlap=insert(h.lines,start,end)
        if(exact){
          const confirmed=insert(h.exactLines,start,end)
          measuredRange=overlap>0?confirmed===overlap:hadExact
        }
        if(!whole)overlapLines=h.unboundedWhole ? end-start+1 : overlap
      }
      if(linked && whole && !span)h.unboundedWhole=true
      let rule:ReadRule | undefined
      if ((!r && !ambiguous) || (r && !r.success)) rule = 'attempt'
      else if (!linked || (!key && !observedOpenRange)) rule = 'uncertain'
      else if (prior?.reset) rule = prior.reset
      else if (same) rule = fingerprint && same.fingerprint === fingerprint
        ? exact && same.exact ? 'duplicate' : 'suspectedDuplicate'
        : 'uncertain'
      else if (hadLines && overlapLines !== null) rule = overlapLines ? 'overlap' : 'page'
      else if (r.attribution === 'inferred') rule = 'uncertain'
      if (rule) findings.push({
        rule, step:t.step, previous:rule === 'duplicate' || rule==='suspectedDuplicate' ? same?.step : attempts.get(file), file,
        confidence:rule === 'duplicate' ? 'candidate'
          : measuredRange && !h.unboundedWhole && (rule === 'page' || rule === 'overlap') ? 'measured' : 'uncertain',
        evidence:{start:start ?? null, end:end ?? null, offset:offset ?? null,
          whole:!!whole && !partialWhole, overlapLines, attribution:r?.attribution ?? (ambiguous ? 'unattributed' : 'missing')}
      })
      attempts.set(file,t.step)
      if (linked && (key || partialWhole || observedOpenRange)) {
        if(key)h.ranges.set(key,{step:t.step,fingerprint,exact})
        h.step = t.step
        histories.set(file,h)
      }
    }
    if (writes.has(undefined)) {
      for (const h of histories.values()) h.reset = 'uncertain'
    }
    for (const file of writes) {
      const h = file && histories.get(file)
      if (h) h.reset = 'modified'
    }
  }
}

function publicTurn(t:Turn): ReportSession['turns'][number] {
  const {step,time,model,status,uncachedInput,cacheRead,cacheWrite,output,reasoning,boundary} = t
  return {
    step,time,model,status,uncachedInput,cacheRead,cacheWrite,output,reasoning,boundary,
    calls:t.calls.map(({category,file,start,end,offset,whole}) => ({category,file,start,end,offset,whole})),
    results:t.results.map(({step,callIndex,attribution,matchReason,chars,estimate,otherChars,truncated,success,exitCode,missing}) =>
      ({step,callIndex,attribution,matchReason,chars:missing?null:chars,estimate:missing?null:estimate,
        otherChars:missing?null:otherChars,truncated,success,exitCode,missing}))
  }
}

export function diagnose(sessions:Session[]):ReportSession[] {
  const groups = new Map<string,number[]>()
  for (const s of sessions) {
    const first = s.turns[0]
    if (!s.startKnown || !first || !measured(first) || first.model === 'unknown') continue
    const key = s.source + ':' + first.model + ':' + (first.cacheRead > 0)
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key)!.push(total(first))
  }
  for (const group of groups.values()) group.sort((a,b) => a-b)
  return sessions.map(s => {
    const {id,parent,startKnown,warnings,coverage:{truncated,recovered,fullScans}} = s
    const first = startup(s,groups)
    const findings = first ? [first] : []
    analyzeReads(s.turns,findings)
    analyzeUsage(s.turns,findings)
    return {source:s.source,id,parent,startKnown,warnings,warningCounts:s.warningCounts,coverage:{truncated,recovered,fullScans},
      turns:s.turns.map(publicTurn), summary:summarize(s.turns), findings}
  })
}
