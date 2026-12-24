import type {Finding,ReportSession} from './types.js'

// Card counts and review summaries depend exclusively on the selected sessions.
export function recommend(sessions:ReportSession[],chinese:boolean){
  const t=(en:string,zh:string)=>chinese?zh:en
  const num=(value:number)=>value.toLocaleString('en-US')
  type Hit={sample:Finding; id:string; value:number}
  const groups=new Map<string,Hit[]>()
  for(const {id,findings} of sessions) for(const sample of findings){
    const e=sample.evidence
    function hit(kind:string,value=0){
      if(!groups.has(kind))groups.set(kind,[])
      groups.get(kind)!.push({sample,id,value})
    }
    switch(sample.rule){
      case 'drop':
        hit(!e.highImpact||e.seconds==null?'check':Number(e.seconds)>300?'idle':
          Number(e.seconds)<60?'drop':'mediumGap',Number(e.uncachedDelta??0))
        break
      case 'startup':
        if(Number(e.samples)>=10 && Number(e.median)>0 && Number(e.total)>=1.5*Number(e.median))
          hit('startup',Math.round((Number(e.total)/Number(e.median)-1)*100))
        break
      case 'suspectedDuplicate':
        hit('suspectedDuplicate',Number(e.overlapLines??0))
        break
      case 'duplicate':
        if(e.attribution==='exact')hit('duplicate',e.whole?Number.MAX_SAFE_INTEGER:Number(e.overlapLines??0))
        break
      case 'uncertain':
        if(e.attribution==='unattributed')hit('review',e.start!=null && e.end!=null?Number(e.end)-Number(e.start)+1:0)
        break
      case 'carry':{
        if(e.truncated)break
        const group=e.attribution==='unattributed'
        if(Number(e.estimate)>=10000)hit(group?'groupOutput':'output',Number(e.estimate))
        if(Number(e.carry)>=30000 && Number(e.requests)>=3)hit(group?'groupCarry':'carry',Number(e.carry))
      }
    }
  }
  function describe(kind:string,n:string){
    switch(kind){
      case 'drop':return [
        t('Investigate short-gap cache drops','排查短间隔高影响缓存骤降'),
        t('Largest uncached increase +'+n+' tokens','未缓存输入最大增量 +'+n+' Token'),
        t('Compare the gap and tool output before the drop. Check uncached input again on a similar run.','核对骤降前的请求间隔和工具输出，再用相似任务对比未缓存输入。'),
        t('Keep shared instructions stable during a task. Append changing details only when needed.','同一任务中保持公共指令稳定，按需补充变化的信息。')]
      case 'mediumGap':return [
        t('Cache drops after 1–5 minutes','间隔 1–5 分钟的缓存骤降'),
        t('Largest uncached increase +','未缓存输入最大增量 +')+n+' Token',
        t('Compare similar requests at different intervals.','对比同类请求在不同间隔下的缓存表现。'),'']
      case 'idle':return [
        t('Possible cache rebuild after inactivity','长间隔后可能重建缓存'),
        t('More than five minutes between requests','请求间隔超过 5 分钟'),
        t('A long gap alone cannot confirm expiry. Check for a pause before changing instructions.','先核对是否暂停过任务。仅凭间隔无法确认缓存过期，无需据此修改指令。'),'']
      case 'groupOutput':return [
        t('Large output in a request group','请求组返回量较大'),
        t('Largest unattributed group total ≈ ','未归属返回合计最高约 ')+n+' Token',
        t('Review the group before narrowing any tool output. Individual calls are unknown.','无法确定对应工具。先检查该组调用，再决定哪些输出可以缩减。'),'']
      case 'groupCarry':return [
        t('Potential carry from a request group','请求组潜在携带量较高'),
        t('Peak unattributed group estimate ≈ '+n+' token·requests','未归属返回合计估算峰值约 '+n+' Token·次'),
        t('Review the group. Retention and individual calls are unknown.','核对该组返回，无法确定具体工具或实际保留量。'),'']
      case 'output':return [
        t('Trim long tool output','精简过长的工具输出'),
        t('Largest result ≈ '+n+' tokens','最长返回约 '+n+' Token'),
        t('Filter for the relevant lines, then compare result lengths on the next run.','先筛选相关行，再比较下次执行时的返回字符数。'),
        t('Filter large outputs by keyword or line range. Expand only if the result lacks needed context.','对长输出先按关键词或行号筛选，信息不足时再扩大范围。')]
      case 'startup':return [
        t('Review startup context','检查首轮上下文'),
        t('Largest increase over peer median +','相对同类首轮中位数最高 +')+n+'%',
        t('Review default instructions and skills. Retest with the same model and cache state.','检查默认加载的项目指令和技能，在同模型、同缓存启动状态下复测。'),
        t('Keep mandatory instructions active. Load optional task guides only when relevant.','始终保留必需指令，仅在任务相关时加载可选指南。')]
      case 'carry':return [
        t('Reduce long-lived context','减少长期携带的上下文'),
        t('Peak estimate ≈ '+n+' token·requests','估算峰值约 '+n+' Token·次'),
        t('Summarize completed stages and compare estimated carry after rerunning.','阶段完成后提炼结论，复测潜在携带量。'),
        t('At task boundaries, summarize decisions and open work instead of repeating full tool output.','任务分阶段时，概括关键决策和待办事项，避免重复粘贴完整工具输出。')]
      case 'suspectedDuplicate':return [
        t('Check possible repeat reads','核对疑似重复读取'),
        t('Matching content and range, inferred pairing','范围和内容一致，调用归属来自推断'),
        t('Check the pairing and any intervening edits before reusing the text.','先核对调用归属和中间的修改，再决定是否复用。'),'']
      case 'duplicate':return [
        t('Reuse unchanged reads','复用未变化的读取结果'),
        t('Identical ranges and complete contents','读取范围和完整内容均相同'),
        t('Reuse available lines and compare repeat counts after edits.','优先复用仍在上下文中的内容，复测重复次数。'),
        t('Reuse available, unchanged file content. Recheck relevant lines after edits or context loss.','复用仍可用且未变更的文件内容，修改后或上下文丢失时重新核对相关行。')]
      case 'check':return [
        t('Check cache transitions','核对缓存变化'),
        t('Cache reads fell by at least half','缓存读取下降至少一半'),
        t('Check model switches, input shrinkage and timing before changing your workflow.','先检查模型切换、输入缩减和时间间隔，再判断是否需要调整。'),'']
      default:return [
        t('Verify read attribution','核对读取归属'),
        t('Read attempts without a unique result','读取调用无法唯一匹配返回'),
        t('Check call IDs and result counts.','核对调用 ID 和返回数量。'),'']
    }
  }
  function representatives(kind:string,hits:Hit[]){
    const frequency=new Map<string,number>()
    for(const h of hits)frequency.set(h.id,(frequency.get(h.id)??0)+1)
    const chosen=new Set<Finding>(),seen=new Set<string>()
    const examples:(Hit & {reason:string})[]=[]
    // Prefer a new session for each criterion, then reuse sessions for small scopes.
    function pick(reason:string,score:(h:Hit)=>number){
      if(examples.length>=5)return
      let best:Hit|undefined,rank=-Infinity
      for(const h of hits){
        if(chosen.has(h.sample))continue
        const n=score(h)
        if(!Number.isFinite(n))continue
        if(!best || (seen.has(best.id)!==seen.has(h.id)?!seen.has(h.id):n>rank)){
          best=h
          rank=n
        }
      }
      if(!best)return
      chosen.add(best.sample)
      seen.add(best.id)
      examples.push({...best,reason})
    }
    const impact=(h:Hit)=>h.value
    const field=(key:keyof Finding['evidence'])=>(h:Hit)=>{
      const n=h.sample.evidence[key]
      return typeof n==='number'?n:NaN
    }
    pick(t('Primary example','首选案例'),impact)
    if(['drop','check','mediumGap','idle'].includes(kind)){
      pick(t('Cache hit rate decline','命中率降幅'),({sample:{evidence:e}})=>{
        if(!(Number(e.beforeTotal)>0 && Number(e.total)>0))return NaN
        const loss=Number(e.beforeCache)/Number(e.beforeTotal)-Number(e.cacheRead)/Number(e.total)
        return loss>0?loss:NaN
      })
      const seconds=field('seconds')
      pick(t('Shorter interval','较短请求间隔'),h=>-seconds(h))
      pick(t('Longer interval','较长请求间隔'),seconds)
    }else if(['carry','output','groupCarry','groupOutput'].includes(kind)){
      pick(t('Later requests','后续请求数'),field('requests'))
      pick(t('Estimated carry','潜在携带量'),field('carry'))
      pick(t('Output size','工具返回量'),field('estimate'))
    }else if(kind==='startup'){
      pick(t('First input size','首轮输入量'),field('total'))
      pick(t('Peer sample size','同类样本量'),field('samples'))
    }else{
      pick(t('Whole file','整文件读取'),h=>h.sample.evidence.whole?1:NaN)
      pick(t('Nearby reads','相邻读取'),h=>h.sample.previous==null?NaN:h.sample.previous-h.sample.step)
    }
    pick(t('Frequent findings','同类发现频繁'),h=>frequency.get(h.id)!>1?frequency.get(h.id)!:NaN)
    for(let i=examples.length;i<Math.min(5,hits.length);i++)pick(t('Additional example','补充案例'),impact)
    return {examples,sessionCount:frequency.size}
  }
  function card(kind:string,hits:Hit[]){
    const {id,sample,value}=hits.reduce((a,b)=>b.value>a.value?b:a)
    const [title,metric,action,rule]=describe(kind,num(value))
    const priority=['drop','output','groupOutput'].includes(kind)?0:rule||kind==='mediumGap'||kind==='groupCarry'?1:2
    return {kind,id,sample,count:hits.length,priority,title,metric,action,rule:rule?'- '+rule:'',...representatives(kind,hits)}
  }
  const items=Array.from(groups,([kind,hits])=>card(kind,hits))
  const compare=(a:typeof items[number],b:typeof items[number])=>
    a.priority-b.priority||b.count-a.count||a.kind.localeCompare(b.kind,'en')
  // Snapshot counts before merged cards remove or narrow the carry category.
  const eligible=items.filter(x=>x.rule).sort(compare)
  const counts=eligible.map(({kind,count})=>({kind,count}))
  const rules=eligible.map(x=>x.rule)
  const output=items.find(i=>i.kind==='output')
  const carry=items.find(i=>i.kind==='carry')
  if(output && carry && output.sample===carry.sample && output.id===carry.id){
    output.title=t('Trim large, long-lived output','精简长期携带的大段输出')
    output.metric+=' · '+carry.metric
    output.action+=' '+carry.action
    output.rule+='\n'+carry.rule
    const remaining=groups.get('carry')!.filter(h=>Number(h.sample.evidence.estimate)<10000)
    if(remaining.length)Object.assign(carry,card('carry',remaining))
    else items.splice(items.indexOf(carry),1)
  }
  const markdown=rules.length?t('## Context usage guidelines','## 上下文使用规范')+'\n\n'+rules.join('\n')+'\n':''
  items.sort(compare)
  // Only fixed category labels and counts cross into the review prompt.
  const categories:Record<string,string>={
    drop:t('Less input reused within a minute','一分钟内复用量明显下降'),
    output:t('Long results','单次返回内容较多'),
    carry:t('Long results followed by several requests','长结果后还有多次请求'),
    duplicate:t('Identical reads','相同范围和内容的重复读取'),
    startup:t('Large first inputs','首轮输入较多')
  }
  const summary=counts.map(i=>'- '+categories[i.kind]+t(': '+i.count,'：'+i.count+' 次'))
  const review=summary.length?[
    t('Read only this round. Do not modify any files.','本轮只读不改文件。'),
    t('Find the applicable project rules file. If you cannot find it, stop and ask me where it is.',
      '请先查找适用的项目规则文件。找不到就停下，问我文件在哪里。'),
    t('[Report summary start]','【报告摘要开始】'),...summary,t('[Report summary end]','【报告摘要结束】'),
    t('Compare these anonymous counts with the existing rules. Do not guess causes or estimate costs or savings.',
      '请对照现有规则审阅这些匿名统计。不要猜测原因，也不要估算金额或节省比例。'),
    t('If evidence is limited or the rules already cover this, say “No rule needed” and explain why.',
      '如果证据不足或已有规则覆盖，可以回答「无需入规」并说明理由。'),
    t('Only if needed, propose 1–3 small, local diffs. Explain when each applies and its trade-offs. Preserve safety and testing requirements. Do not apply the changes.',
      '确有必要时，只给 1～3 条局部 diff，逐条说明适用场景和代价。保留安全和测试要求，不要执行修改。')
  ].join('\n'):''
  return {items,markdown,review}
}
