export type Source = 'antigravity'|'codex'|'dsh'
export const SOURCE_LABELS:Record<Source,string>={antigravity:'Antigravity',codex:'Codex',dsh:'DeepSeek Harness'}
export type Category = 'media'|'read'|'write'|'command'|'web'|'other'
export interface Call { category:Category; file?:string; start?:number; end?:number; offset?:number; whole?:boolean }
export interface Result {
  span?:{start:number;end:number;total:number} // internal, result header
  matchReason?:'range'|'commandExit'|'ambiguousMatch'|'noEvidence'|'idConflict'|'unequalGroup'|'duplicateStep'
  missing?:boolean
  step:number; callIndex:number|null; attribution:'exact'|'inferred'|'unattributed'
  chars:number; estimate:number; otherChars:number; truncated:boolean; success:boolean
  exitCode:number|null; fingerprint?:string // private, memory only
}
export interface Turn {
  promptStep?:number
  systemStarted?:true
  step:number; time:string|null; model:string; status:'done'|'cancelled'|'failed'|'unknown'|'conflict'
  uncachedInput:number|null; cacheRead:number|null; cacheWrite:number|null; output:number|null; reasoning:number|null
  boundary:'gap'|'compression'|null; calls:Call[]; results:Result[]
}
export interface Session {
  source:Source;
  id:string; parent?:string; startKnown:boolean; turns:Turn[]; warnings:string[]; warningCounts?:Record<string,number>
  coverage:{truncated:number; recovered:number; fullScans:number}
}
export type ReadRule='duplicate'|'suspectedDuplicate'|'page'|'overlap'|'attempt'|'uncertain'|'modified'|'restored'
type ReadEvidence={
  start:number|null; end:number|null; offset:number|null; whole:boolean; overlapLines:number|null
  attribution:Result['attribution']|'missing'
}
type EvidenceByRule={
  drop:{beforeTotal:number; total:number; totalDelta:number; beforeCache:number; cacheRead:number; uncachedDelta:number
    modelChanged:boolean|null; shrink:boolean; seconds:number|null; tools:string; highImpact:boolean
    baseline:number|null; baselineDelta:number|null}
  carry:{chars:number; estimate:number; otherChars:number; truncated:boolean; attribution:Result['attribution']
    category:Category|'group'; requests:number; carry:number}
  startup:{total:number|null; cached:boolean|null; samples:number; median:number|null; p90:number|null; percentile:number|null}
} & Record<ReadRule,ReadEvidence>
type Rule=keyof EvidenceByRule
type EvidenceKey={ [K in Rule]:keyof EvidenceByRule[K] }[Rule]
// Cross-rule views can inspect known fields. Producers must supply the exact evidence for their rule.
export type Finding={ [K in Rule]:{
  rule:K; step:number; previous?:number; file?:string; confidence:'measured'|'candidate'|'estimated'|'uncertain'
  evidence:EvidenceByRule[K] & Partial<Record<Exclude<EvidenceKey,keyof EvidenceByRule[K]>,never>>
}}[Rule]
export interface Summary {requests:number; complete:number; uncachedInput:number; cacheRead:number; hitRate:number|null}
export interface ReportSession extends Omit<Session,'turns'> {
  turns:(Omit<Turn,'results'> & {results:(Omit<Result,'fingerprint'|'span'|'chars'|'estimate'|'otherChars'> & {
    chars:number|null; estimate:number|null; otherChars:number|null
  })[]})[]
  summary:Summary; findings:Finding[]
}
export interface Report {sources:Source[]; schemaVersion:string; diagnosticsVersion:string; demo:boolean; days:number|null; sessions:ReportSession[]; warnings:string[]; summary:Summary}
