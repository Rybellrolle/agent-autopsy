import type { Finding } from './types.js'

// Browser code. Never interpolate raw event text.
export function explain(f:Finding,zh:boolean,focus?:string){
  const t=(en:string,cn:string)=>zh?cn:en
  const n=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)?x.toLocaleString('en-US'):'—'
  const e=f.evidence
  function result(what:string,impact:string,action:string){
    const detail={what,impact,action}
    if(!zh)return {...detail,plain:detail}
    function say(what:string,impact:string,action:string){
      return {...detail,plain:{what,impact,action}}
    }
    if(f.rule==='drop'){
      const before=Number(e.beforeTotal),after=Number(e.total)
      const saved=Number(e.beforeCache)-Number(e.cacheRead)
      const increase=after-before+saved
      const similar=before>0 && Math.abs(after-before)*10<=before
      const event=similar?'两次交给 AI 的内容总量差不多。这次能直接沿用的部分少了，AI 要重新处理更多内容。':
        after<before?'这次交给 AI 的内容少了，能直接沿用的部分也少了。':
        '这次交给 AI 的内容更多了，能直接沿用的部分反而少了。'
      const effect=increase<=0?'这次需要重新处理的内容并没有增加，通常不用管。':
        saved>Math.abs(after-before)?'多出来的处理量主要来自旧内容没能直接沿用。单看这一步，还不知道原因。':
        'AI 这次要处理的内容更多。仅凭这条记录，还看不出哪些可以省掉。'
      const next=e.shrink?'这次交给 AI 的内容少了四成以上，能沿用的内容也可能变少。如果是主动精简的，先不用调整。':
        increase<=0?'照常继续就好。':e.modelChanged?'两次用的模型不同。如果是有意切换，可以先不调整。':
        e.highImpact!==false&&Number(e.seconds)>300?'两次操作隔了五分钟以上。如果中途休息过，先不用改提问方式。':
        '偶尔一次，先不用改。若连续出现，看看有没有改过开头的项目说明，或重新贴过整段背景。'
      return say(increase<=0?'这次 AI 直接沿用的旧内容少了。':event,effect,next)
    }
    if(f.rule==='startup'){
      if(e.total==null)return say('日志里缺少开头的信息。','看不出 AI 一开始读了多少内容。','想查这一项，可以换一份从头记录的日志。')
      const enough=Number(e.samples)>=10 && Number(e.median)>0
      const heavy=enough && Number(e.total)>=1.5*Number(e.median)
      return say(heavy?'这次刚开始，AI 收到的内容就比平时多了至少一半。':'这里看的是 AI 第一次收到的全部内容。',
        !enough?'能用来比较的记录还不够，暂时看不出这次算不算多。':heavy?'即使你只问了一句话，自动附上的项目说明也可能很长。':'这次没有明显偏多，先不用删项目规则。',
        heavy?'看看哪些教程只在特定任务里才用得上，让 AI 需要时再读。必需的规则请保留。':'先照常使用，之后再和相似任务比较。')
    }
    if(f.rule==='carry'){
      const group=e.attribution==='unattributed'
      const size=n(e.chars)+' 个字符'
      const event=(group?'这一步有些结果分不清是哪个工具给的，合起来有 '+size+'。':'这一步，工具给 AI 发回了 '+size+'。')+
        (e.truncated?'记录被截断了，这里只算看得到的部分。':'')
      const effect=Number(e.requests)===0?'这之后没有可比较的请求，看不出这段内容又被用过。':
        '后面 AI 又处理了 '+n(e.requests)+' 次请求。如果每次都带着这些内容，就可能反复读到它们。日志看不出实际带了几次。'
      const next=Number(e.requests)>=3 && Number(e.carry)>=30000 && focus!=='output' && focus!=='groupOutput'?
        '可以对 AI 说：“把有用的结论和位置记下来，后面需要细节时再查原文。”':
        '比如查报错时，可以说：“先给我报错那一行和前后各五行，不够再多看。”'
      return say(event,effect,next)
    }
    const maybe=f.confidence==='uncertain'?'从记录看，AI 可能':'AI '
    switch(f.rule){
      case 'suspectedDuplicate':return say(what,impact,action)
      case 'duplicate':return say('AI 又读了一遍同一段内容，两次拿到的文字完全一样。','如果上次的内容还在，这次可能白读了。','可以说：“文件没改的话，先用刚才读到的内容。”')
      case 'overlap':return say(maybe+'读到了一些之前看过的行。','为了看懂前后文，多看几行很正常。','如果总是大段重读，可以让 AI 从上次停下的地方接着读。')
      case 'page':return say(maybe+'在接着读文件的另一部分。','这次读的行和之前记录的范围没有重合。','正常分段阅读，不用调整。')
      case 'modified':return say('AI 之前尝试改过这个文件，现在又打开了它。','它可能在检查修改结果，这一步通常值得保留。','先让 AI 检查改过的几行和周围的内容。')
      case 'restored':return say('之前的对话被缩短后，AI 又读了这个文件。','有些细节可能没保留下来，重新查看很正常。','下次整理对话时，让 AI 记下关键文件和行号。')
      case 'attempt':return say('AI 尝试读文件，但日志里没找到成功读到内容的记录。','这次不算确认读过。','如果反复出现，先检查文件是否还在、路径是否正确。')
      default:return say('日志里能看到 AI 想读文件，但看不清它具体读到了什么。','还不能说 AI 重复读了同一段内容。','先不用改。想确认时，可以打开当时的对话，看看前后两次读到了什么。')
    }
  }
  if(f.rule==='drop'){
    const rate=(read:number,total:number)=>total>0?(read/total*100).toLocaleString('en-US',{maximumFractionDigits:2})+'%':t('unknown','无法计算')
    const a=Number(e.beforeTotal), b=Number(e.total), x=Number(e.beforeCache), y=Number(e.cacheRead)
    const seconds=typeof e.seconds==='number'?Math.round(e.seconds):null
    const time=seconds===null?'':(seconds>=60?Math.floor(seconds/60)+t(' min ',' 分 '):'')+seconds%60+t(' s',' 秒')
    const what=[
      t('At steps '+f.previous+' and '+f.step+', the share of input read from cache went from '+rate(x,a)+' to '+rate(y,b)+'.',
        '第 '+f.previous+' 步到第 '+f.step+' 步，输入中从缓存复用的比例从 '+rate(x,a)+' 变为 '+rate(y,b)+'。'),
      time?t('The requests were '+time+' apart.','两次请求间隔 '+time+'。'):'',
      e.modelChanged?t('The model changed.','期间有模型切换。'):e.modelChanged===false?t('The model stayed the same.','模型未变。'):t('The model comparison is unavailable.','无法确认模型是否变化。'),
      e.shrink?t('Input shrank by over 40%.','输入总量缩减超过 40%。'):''
    ].filter(Boolean).join(zh?'':' ')
    const change=(v:number)=>v===0?t('was unchanged','没有变化'):v>0?t('rose by ','增加了 ')+n(v):t('fell by ','减少了 ')+n(-v)
    const overall=change(b-a),uncached=change((b-y)-(a-x))
    const base=typeof e.baseline==='number'&&Number(e.baselineDelta)>0?
      t(' That is '+n(e.baselineDelta)+' above the earlier typical value of '+n(e.baseline)+' tokens.',
        '此前正常请求的中位数是 '+n(e.baseline)+'，本次比它高 '+n(e.baselineDelta)+'。'):''
    return result(what,
      t('Total input '+overall+'. Uncached input '+uncached+' ('+n(a-x)+' → '+n(b-y)+' tokens).',
        '总输入'+overall+'，未缓存输入从 '+n(a-x)+' 变为 '+n(b-y)+'，'+uncached+' Token。')+base,
      e.highImpact!==false&&Number(e.seconds)>300?t('Check for a pause or model change. The gap alone cannot confirm cache expiry.','核对任务暂停和模型变化。仅凭长间隔无法确认缓存过期。'):
      e.modelChanged||e.shrink?
        t('Check whether you switched models or shortened the conversation on purpose. Compare similar requests with the same model before changing anything.',
          '先确认是否主动换了模型或精简了对话。如果符合预期，无需调整。复测时用同一模型、相近的输入量对比。'):
        t('Check for changes to shared instructions and earlier messages. Compare similar runs at different intervals.',
          '先看公共指令或前面的对话是否改动，再对比相似任务在不同间隔下的表现。'))
  }
  if(f.rule==='startup'){
    if(e.total==null)return result(
      t('The log does not establish the first request and its input.','日志无法确认首轮请求或其输入量。'),
      t('This session is excluded from the startup comparison.','首轮输入对比已跳过此会话。'),
      t('Rescan a complete session with both input fields.','换用从开头记录、同时包含未缓存输入和缓存读取的会话复查。'))
    const total=Number(e.total),median=Number(e.median)
    const known=Number(e.samples)>=10&&e.median!=null
    const diff=median>0?n(Math.abs(total-median)/median*100)+'%':n(total)+' Token'
    const comparison=total===median?t('matched the median','与中位数相同'):total>median?t('exceeded the median by ','比中位数高 ')+diff:t('was below the median by ','比中位数低 ')+diff
    return result(
      t('The first request used '+n(total)+' input tokens'+(e.cached?', including cached input.':', with no cache reads.'),
        '第一轮共输入 '+n(total)+' Token，'+(e.cached?'其中一部分来自缓存。':'没有读取缓存。')),
      known?t('Across '+n(e.samples)+' comparable sessions the median was '+n(median)+'. This request '+comparison+'.',
        n(e.samples)+' 个同模型、同缓存启动状态的会话中，首轮输入中位数为 '+n(median)+'。本次'+comparison+'。'):
        t('Only '+n(e.samples)+' comparable sessions. At least 10 are needed to judge this value.','可比会话有 '+n(e.samples)+' 个，不足 10 个。满 10 个后显示中位数。'),
      known&&median>0&&total>=1.5*median?
        t('Review optional instructions and skills. Load them on demand and compare similar starts.',
          '检查是否默认加载了不相关的指南或技能。保留必需规则，把可选内容改为按需加载，再对比相似任务。'):
        t('Keep required instructions. Compare similar tasks with the same model and starting cache state before trimming anything.',
          '先保留必需指令。用相同模型和缓存启动状态的相似任务做对比，再决定是否精简。'))
  }
  if(f.rule==='carry'){
    const grouped=e.attribution==='unattributed'
    const source=grouped?t('This group of tools','这组工具'):t('The tool','这次工具调用')
    const what=source+t(' returned '+n(e.chars)+' visible characters, about '+n(e.estimate)+' tokens.',
      '返回了 '+n(e.chars)+' 个可见字符，估算约 '+n(e.estimate)+' Token。')+
      (e.truncated?t(' The result was truncated. Only visible text counts.','输出已截断，只统计看得到的部分。'):'')+
      (e.attribution==='inferred'?t(' The match to the call is inferred.','返回与调用的对应关系是推断的。'):'')
    const impact=(e.requests===0?
      t('No later requests in this segment. This result adds no estimated carry here.','这段对话中没有后续有效请求，估算的后续携带量为零。'):
      t('If all '+n(e.requests)+' later requests kept this text, the estimate is '+n(e.estimate)+' × '+n(e.requests)+' = '+n(e.carry)+' token·requests.',
        '如果后续 '+n(e.requests)+' 次请求都保留这段内容，潜在携带量约为 '+n(e.estimate)+' × '+n(e.requests)+' = '+n(e.carry)+' Token·次。'))+
      (e.otherChars?t(' The estimate excludes '+n(e.otherChars)+' characters.','另有 '+n(e.otherChars)+' 个字符未纳入估算。'):'')
    return result(what,impact,grouped?
      t('Check which calls produced long output before restricting any one tool.','先核对这组调用各自的输出，再决定限制哪个工具。'):
      focus!=='output'&&Number(e.requests)>=3&&Number(e.carry)>=30000?
      t('Summarize useful results at the end of each stage. Compare carry over a similar number of requests.',
        '在阶段结束时只保留关键结论和必要片段，避免反复粘贴全文。按相近的请求次数复测携带量。'):
      t('Request matching lines first. Expand only if needed and compare the next result length.',
        '先按关键词或行号取需要的片段，信息不足再扩大范围。复测时比较返回字符数。'))
  }
  const range=e.start!=null&&e.end!=null?t('lines '+n(e.start)+'–'+n(e.end),'第 '+n(e.start)+' 至 '+n(e.end)+' 行'):
    e.whole?t('the entire file','整个文件'):t('a file range','部分文件内容')
  const tentative=f.confidence==='uncertain'&&['page','overlap','modified','restored'].includes(f.rule)
  const prefix=tentative?t('Based on the available evidence, ','根据现有记录推断，'):''
  switch(f.rule){
    case 'suspectedDuplicate':
      return result(t('Two reads appear to match in range and content.','两次读取的范围和内容相同。'),
        t('At least one pairing was inferred. This is excluded from confirmed repeats.','至少一次调用与返回的对应关系来自推断，未计入已确认的重复读取。'),
        t('Verify the pairing and check for edits before reusing the text.','先核对两次调用与返回，再确认文件有没有改动。'))
    case 'duplicate':
      return result(
        t('Two reads of '+range+' returned identical content.','两次读取了'+range+'，完整返回内容相同。'),
        t('No edit or compression was observed in between. The second read may add no new information.',
          '期间未发现修改或上下文压缩。后一次读取可能没有带来新信息。'),
        t('Reuse the earlier result if still available. Recheck affected lines after edits.',
          '如果上次的内容仍然可用，就直接复用。文件改动后再核对受影响的行。'))
    case 'overlap':
      return result(prefix+t('this read of '+range+' overlaps earlier reads.','这次读取的'+range+'有一部分之前读过。'),
        t(n(e.overlapLines)+' lines were covered before, counting each line once.',
          '有 '+n(e.overlapLines)+' 行与此前读取范围重合，每行只算一次。'),
        t('Read the missing ranges first. Keep extra lines when needed for context.',
          '优先补读缺少的区间。如果需要上下文，保留必要的相邻行。'))
    case 'page':
      return result(prefix+t('this read covers '+range+', a new section of the file.','这次分段读取了'+range+'，与此前已知区间没有重合。'),
        t('No repeated lines were found in the compared ranges.','已对比的范围内有 0 行重叠，属于正常分页。'),
        t('Keep reading in chunks. Jump directly to the target lines when known.',
          '可以继续分段读取。已知目标位置时，直接跳转到对应行即可。'))
    case 'modified':
      return result(prefix+t('a write was requested before the file was read again.','再次读取文件前出现了写入操作。'),
        t('The earlier copy may be stale. A verification read can be useful.','写入后重新读取可以核对修改结果。'),
        t('Verify changed lines and their surroundings. Broaden the check if the edit was extensive.',
          '先核对修改行和相邻内容，改动范围较大时再扩大检查范围。'))
    case 'restored':
      return result(prefix+t('the file was read again after conversation compression.','对话压缩后又读取了这个文件。'),
        t('Earlier details may no longer be available. This read may restore needed context.',
          '之前的细节可能已经不在对话中，这次读取可能是在恢复必要信息。'),
        t('Keep a short handoff with key line ranges. Reload only what is missing.',
          '阶段结束时记下关键结论和行号，压缩后按需补读缺失部分。'))
    case 'attempt':
      return result(t('A read was requested without a confirmed successful result.','发起了读取请求，但没有确认读取成功。'),
        t('This counts as one read attempt.',
          '本次计为一次读取尝试。'),
        t('Check the result and exit status. Fix any path or permission issue before retrying.',
          '查看返回状态和退出码，确认路径和权限后再决定是否重试。'))
    default:
      return result(e.attribution==='unattributed'?
        t('The result cannot be uniquely linked to this read.','无法确定哪条工具返回对应这次读取。'):
        e.offset!=null?t('A byte offset was recorded without a reliable end.','日志只记录了起始字节。'):
        e.attribution==='inferred'?t('The call and result were paired by inference.','这次读取与返回内容的对应关系来自推断。'):
        t('The range or content could not be confirmed as identical.','读取范围或返回内容有待核对。'),
        t('This read is flagged for review.',
          '本次读取已标记为待复核。'),
        t('Check call IDs, complete results and ranges.',
          '核对调用编号、完整返回和读取范围。'))
  }
}
