import type {Report} from './types.js'

// Keep the canvas input independent of the local inspection view.
export function cardData(report: Report, index?: number) {
  const sessions = index === undefined ? report.sessions : [report.sessions[index]]
  const summary = index === undefined ? report.summary : sessions[0].summary
  const count = (rule:string) => sessions.reduce((n,s)=>n+s.findings.filter(f=>f.rule===rule).length,0)
  return {
    demo:report.demo, sessions:sessions.length, requests:summary.complete, hitRate:summary.hitRate,
    input:summary.uncachedInput+summary.cacheRead, duplicates:count('duplicate'), drops:count('drop')
  }
}
