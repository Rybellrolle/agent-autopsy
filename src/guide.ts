import type {Finding} from './types.js'

// Browser code. Prompts use fixed text, never log contents.
export function guide(kind:string,sample:Finding,zh:boolean,compressed=false){
  const t=(en:string,cn:string)=>zh?cn:en
  const e=sample.evidence
  const n=(v:number)=>v.toLocaleString('en-US',{maximumFractionDigits:1})
  function entry(title:string,clue:string,action:string,prompt:string,steps:string[]){
    const reasons:Record<string,string>={
      drop:t('When less input is reused, more may need processing again.','复用得少了，可能就要重新处理更多内容。'),
      mediumGap:t('Comparing similar tasks can show whether this happens often.','对照几次相似任务，就能看出这种变化是否常见。'),
      idle:t('A pause between tasks can be routine.','换任务或中途休息时，间隔长很常见。'),
      check:t('A smaller request may simply have less to reuse.','如果这次提问更短，可复用的内容也可能更少。'),
      startup:t('Background added to every chat can make even small tasks start with a lot of text.','每次都带上的背景资料，做小任务时也要一起处理。'),
      output:t('Key details can be hard to spot in a long result.','内容太多，关键几行容易被淹没。'),
      groupOutput:t('A few relevant lines may be enough to answer the question.','回答这个问题，可能只需要其中几行。'),
      carry:t('Repeating the full result can make later requests longer.','如果每次都带上全文，后续请求就会变长。'),
      groupCarry:t('Repeating the whole group can make later requests longer.','如果反复带上整组内容，后续请求就会变长。'),
      suspectedDuplicate:t('If the file is unchanged, another read may add little.','文件没变时，重复读取可能得不到新信息。'),
      duplicate:t('Reading unchanged text again may add little information.','内容没变时，再读一遍可能得不到新信息。'),
      review:t('These records alone cannot establish a repeat read.','只看这些记录，还分不清是不是重复读取。')
    }
    const where=['drop','mediumGap','idle','check'].includes(kind)?
      t('Paste in the original conversation. Open a new conversation once you have the handoff summary.',
        '回到原对话发送，拿到交接摘要后再开新对话继续。'):
      kind==='startup'?t('Paste in a new conversation to avoid clutter from earlier tasks.',
        '新开一个对话发送，避免原任务上下文干扰。'):
      kind==='output'?t('Include this the next time you ask AI to search files or logs (works in new or existing conversations).',
        '下次让 AI 查文件或日志时附上（新旧对话都能用）。'):
      t('Paste in the original conversation where this content is available.',
        '回到原对话发送（相关内容就在那段对话里）。')
    return {title,clue,why:reasons[kind],action,prompt,steps,where}
  }
  if(['drop','check','idle','mediumGap'].includes(kind)){
    const clues:string[]=[]
    const before=Number(e.beforeTotal),after=Number(e.total)
    if(before>0&&after>0&&e.beforeCache!=null&&e.cacheRead!=null){
      const a=n(100*Number(e.beforeCache)/before),b=n(100*Number(e.cacheRead)/after)
      clues.push(t('Input reused from earlier work went from '+a+'% to '+b+'%.','输入中可直接复用的比例从 '+a+'% 变为 '+b+'%。'))
      if(kind==='drop'&&Number(e.baseline)>0){
        const multiple=(after-Number(e.cacheRead))/Number(e.baseline)
        if(multiple>=2)clues.push(t('The remaining input was '+n(multiple)+' times the earlier typical amount.','这次需要重新处理的输入量是此前通常水平的 '+n(multiple)+' 倍。'))
      }
    }
    if(e.modelChanged)clues.push(t('The model changed.','两次请求使用了不同的模型。'))
    if(compressed)clues.push(t('The log records conversation compression.','记录显示期间发生了对话压缩。'))
    if(e.shrink)clues.push(t('The input shrank by over 40%.','这次输入量减少了四成以上。'))
    if(typeof e.seconds==='number'){
      const s=e.seconds
      const gap=s>=3600?n(s/3600)+t(' hours',' 小时'):s>=60?n(s/60)+t(' minutes',' 分钟'):n(s)+t(' seconds',' 秒')
      clues.push(t('Time between requests was '+gap+'.','两次请求相隔 '+gap+'。'))
    }
    return entry(kind==='idle'?t('Less reuse after a long pause','长间隔后缓存复用减少'):
      kind==='mediumGap'?t('Less reuse after 1–5 minutes','间隔 1–5 分钟后缓存复用减少'):
      kind==='drop'?t('Less reuse within a minute','不到一分钟，复用的内容少了很多'):t('AI reused less of the previous input','AI 复用的旧内容变少了'),
      clues.join(zh?'':' ')||t('Less text came from the cache.','这次直接复用的内容比上次少。'),
      e.modelChanged?t('Check whether you meant to switch models. For a comparison, keep the same model.','先看当时是否需要换模型。继续同一任务时，可以先沿用原来的模型。'):
      compressed?t('Save a short progress note to continue after compression.','把进度和关键决定整理成一段交接说明，方便压缩后接着做。'):
      e.shrink?t('Check whether you started a smaller task. If so, keep going.','看看当时是否换成了更小的任务。若是，继续当前操作即可。'):
      kind==='idle'?t('Check whether you paused the task.','先确认是否暂停过任务。如果是，可以先不调整。'):
      kind!=='drop'?t('Compare similar requests before changing instructions.','先比较同类请求的间隔和输入变化，再判断是否需要调整。'):
      t('Keep project instructions stable during one task. Send just the changes in your next message.','同一任务中尽量保留原来的项目规则。追问时只写新增要求。'),
      t('Summarize our goal, completed work, key decisions and the next step in a short handoff. Omit full logs and secrets.','请简要整理当前目标、已完成的工作、关键决定和下一步，写成一段可直接交接的说明。省略完整日志和敏感信息。'),
      [t('Open the conversation at this step and compare the two requests.','点「查看当时的对话」，对照前后两次提问。'),
       t('If you pasted the same background twice, send just the new requirement next time.','如果两次都粘贴了相同背景，下次只补充变化的部分。'),
       t('When starting a new conversation, paste a short handoff first.','需要换对话时，先让 AI 总结进度，再把摘要贴到新对话。')])
  }
  if(kind==='startup')return entry(t('The first request was larger than usual','第一轮输入比平时多'),
    t('The first request used '+n(Number(e.total)/Number(e.median))+' times the typical input across '+n(Number(e.samples))+' similar sessions.',
      '首轮输入量是 '+n(Number(e.samples))+' 个同类会话中位数的 '+n(Number(e.total)/Number(e.median))+' 倍。'),
    t('Check which instructions load automatically. Keep task-specific guides for when you need them.','先检查每次对话都会加载的规则，把偶尔才用的教程改成按需读取。'),
    t('Review the project instructions. List repeated sections and guides that could load on demand. Preserve safety and testing requirements. Show a proposal before editing.','请帮我检查项目规则，列出重复段落和适合按需读取的教程，保留安全与测试要求。先给精简方案，等我确认再修改。'),
    [t('Open the project instructions in your editor.','在编辑器中打开项目规则文件。'),t('Ask AI to flag repeated instructions.','请 AI 标出重复的要求。'),t('Review which examples could load on demand.','核对哪些示例适合按需读取。')])
  if(kind==='groupOutput'||kind==='groupCarry'){
    const carry=kind==='groupCarry'
    return entry(carry?t('Group output may affect later requests','这组输出可能影响后续请求'):t('A group returned a lot of text','这组工具返回的内容较多'),
      t('The group returned '+n(Number(e.chars))+' visible characters in total.','这组结果合计有 '+n(Number(e.chars))+' 个可见字符。')+
      (carry?t(' Another '+n(Number(e.requests))+' requests followed.','同一段对话里，后面还有 '+n(Number(e.requests))+' 次请求。'):''),
      carry?t('Summarize the group before moving on.','先总结这组结果，再继续下一步。'):t('Search for a keyword and check the matching lines first.','先找关键词，只看命中位置附近的几行。'),
      t('Review the results as a group. Do not infer individual sources or propose project rules.','请整体审阅这组结果，不要猜测具体来源，也不要提出项目规则。'),
      [t('Open the step.','打开对应步骤。'),t('Compare the calls and their results.','核对组内调用和返回。'),t('Retest with a narrower query.','缩小查询范围后复测。')])
  }
  if(kind==='output'||kind==='carry'){
    const carry=kind==='carry'
    return entry(carry?t('Several requests followed a long result','长结果后还有多次请求'):t('A tool returned a lot of text at once','AI 一次取回了大量内容'),
      t('One result contained '+n(Number(e.chars))+' visible characters.','一次工具返回了 '+n(Number(e.chars))+' 个可见字符。')+
      (carry?t(' Another '+n(Number(e.requests))+' requests followed in this segment.','同一段对话里，后面还有 '+n(Number(e.requests))+' 次请求。'):''),
      carry?t('Ask for a short summary before moving to the next stage.','进入下一阶段前，请 AI 把长输出整理成几条结论。'):t('Ask for matching lines first. Expand the range as needed.','先让 AI 搜索关键词，只读命中位置附近的几行。'),
      carry?t('Summarize the results so far. Keep the key findings, relevant line numbers and remaining work. Refer to that summary instead of repeating full output.','请把目前的长输出整理成关键结论、相关行号和待办事项。后续优先引用摘要，需要细节时再读取对应片段。'):
      t('Search for the relevant keywords first. Read only nearby lines and expand as needed. Show the key excerpts and their locations.','请先搜索与任务有关的关键词，读取命中位置附近的内容，信息不足再扩大范围。回复时只列关键片段和位置。'),
      [t('Locate the step that returned the long result.','点「查看技术详情」，找到返回大段内容的步骤。'),t('Choose a keyword such as an error message or function name.','从任务中选一个关键词，例如报错信息或函数名。'),t('Ask for a short excerpt and a summary of what matters.','让 AI 只展示关键词附近的片段，并总结对任务有用的信息。')])
  }
  if(kind==='suspectedDuplicate')return entry(
    t('AI may have read the same content again','AI 可能又读了一遍相同内容'),
    t('Two reads appear to cover the same range and return the same text.','两次读取的范围和返回内容看起来都一样。'),
    t('Check for edits first. Reuse the earlier text if it is still available and current.','先核对文件有没有改动。内容没变且仍可用时，优先复用。'),
    t('Check whether the earlier text is still current and available. Flag uncertainty and do not change files.','请只读核对先前的内容是否仍然可用且没有变化。标出不确定之处，不修改文件。'),
    [t('Compare the ranges.','对照两次读取的范围。'),t('Check for edits.','检查中间的改动。'),t('Verify the pairing before reusing text.','确认两次返回都对应这个文件，再决定是否复用。')])
  const review=kind==='review'
  return entry(review?t('Some file reads need a closer look','有些文件读取记录需要核对'):t('AI read the same content again','AI 重复读取了相同内容'),
    review?t('The read request has no unique matching result.','日志中的读取请求和返回内容没有一一对应。'):
      t('Two reads returned identical text for the same range.','两次读取的范围相同，返回内容也一样。'),
    review?t('Check the file and line range before changing your workflow.','先核对读取的是哪个文件、哪几行，再决定是否调整。'):t('Reuse the earlier result when the file is unchanged and the text is still available.','文件没改、上次内容还在时，让 AI 直接复用。'),
    review?t('List the purpose and line range of each recent file read. Flag any missing evidence for me to check.','请列出最近几次读取文件的目的和行号，把还需要我核对的地方标出来。'):
    t('Reuse file content already available in this conversation. Read changed or missing sections again when needed.','请优先使用本次对话里已有的文件内容。文件有改动或缺少信息时，再读取相关部分。'),
    [t('Compare the two file references and line numbers.','对照前后两次读取的文件编号和行号。'),t('Check for edits between reads.','查看中间是否改过文件。'),t('After edits, verify the changed lines first.','有修改时，优先复查改动附近的内容。')])
}
