import {ui,t,node} from './state.js'
import type {explain} from '../explain.js'

export function warningHelp(code:string){
  if(code==='full-discarded')return t('The full scan stopped early. Staged results were discarded.','完整日志扫描中断，暂存结果未采用。')
  if(code==='full-malformed')return t('Some full log lines could not be assigned to a step.','完整日志中有记录无法识别步骤，不一定涉及待补全的结果。')
  if(code==='aborted-no-new-usage')return t('A reply and a repeated snapshot preceded cancellation. No new independent usage was observed.','任务中止前出现了回复和重复用量快照，未观察到独立的新用量。')
  if(code.startsWith('full-'))return t('Some full-log records could not be used. Visible text may understate the result size. Check that the matching full log is complete and readable.',
    '部分完整日志记录无法使用，按可见内容估算可能偏小。请核对同一会话的完整日志是否齐全、可读。')
  switch(code){
    case 'missing-result': case 'surplus-result': case 'group-mismatch': case 'orphan-result': case 'invalid-result':
      return t('A tool result is incomplete or cannot be linked reliably. Check call IDs and result counts.',
        '工具返回缺失或匹配不唯一。请检查调用编号和返回数量。')
    case 'invalid-call':
      return t('A tool call lacks usable arguments. File comparisons may be incomplete. Check paths and start and end lines.',
        '部分工具参数缺失或格式有误。请核对文件路径、起始行和结束行。')
    case 'dsh-compressed-skipped':
      return t('Upgrade Node or decompress .zstd logs with zstdcat.','请升级 Node 或用 zstdcat 解压 .zstd 日志。')
    case 'dsh-unreadable':
      return t('Check permissions and log format. For .zstd files, both compressed and decoded sizes must be at most 128 MiB.','请检查权限和日志格式。对于 .zstd 文件，压缩大小和解压大小均不得超过 128 MiB。')
    case 'dsh-no-matches':case 'antigravity-no-matches':case 'codex-no-matches':
      return t('No matching local logs for this source. Other sources are still included.','该来源没有匹配的本机日志，其他来源照常统计。')
    case 'duplicate-usage':return t('Repeated usage snapshot counted once.','重复用量快照仅计一次。')
    case 'cancelled':return t('The task stopped. Earlier measured requests remain included.','任务已中止，保留之前已计量的请求。')
    case 'unknown-model':
      return t('The model could not be identified. Same-model comparisons stop here. Check model metadata.',
        '模型名称未知，同模型对比在此处中断。请核对模型字段。')
    case 'unknown-status': case 'incomplete-usage': case 'invalid-usage':
      return t('These requests cannot contribute to the measured input total. Verify completion status and both input counts.',
        '相关请求无法计入可计量输入总量。请检查完成状态、未缓存输入和缓存读取是否完整有效。')
    case 'parent-conflict':case 'duplicate-session':
      return t('Conflicting session records limit attribution. Check session IDs and parent metadata before combining totals.',
        '会话信息有冲突，归属可能不完整。汇总前请核对会话编号和父会话记录。')
    case 'system-error':return t('The system logged an error. Tool matching and cache comparisons restart here. Check the failed step.',
      '系统记录了报错。工具匹配和缓存比较从这里重新开始，请查看报错步骤。')
    case 'gap':case 'unknown-event':case 'invalid-line':case 'invalid-step':case 'duplicate-step':
      return t('Event order or content is uncertain. Comparisons across this break are skipped. Check the step sequence and rescan after writing finishes.',
        '部分事件内容或顺序无法确认，报告会跳过跨断点的比较。请核对步骤编号，等日志写完后再扫描。')
    default:return t('An input was skipped. The totals cover only readable logs. Check the selected directory, links and permissions.',
        '部分输入已跳过，汇总只覆盖可读取的日志。请检查扫描目录、链接和访问权限。')
  }
}

export function label(key:string) {
  const warnings:Record<string,string>={
    'antigravity-no-matches':'Antigravity 无匹配日志','codex-no-matches':'Codex 无匹配日志','duplicate-usage':'重复用量快照',
    'missing-result':'工具返回不足','surplus-result':'工具返回多余','unknown-model':'模型未知',
    'invalid-call':'工具调用字段无效','unknown-status':'状态未知','invalid-usage':'用量无效','incomplete-usage':'用量不完整','group-mismatch':'工具调用与返回不匹配',
    'dsh-no-matches':'DSH 无匹配日志','dsh-unreadable':'DSH 日志不可读','dsh-compressed-skipped':'已跳过 DSH 压缩日志',
    'codex-unreadable':'Codex 目录不可读','antigravity-unreadable':'Antigravity 目录不可读',
    'full-discarded':'补全暂存未采用','full-malformed':'完整日志格式异常','aborted-no-new-usage':'任务中止前未见新用量',
    'full-invalid':'完整日志记录无效','full-unavailable':'完整日志不可读','full-incomplete':'未能补全全部返回','invalid-step':'步骤无效','invalid-line':'记录损坏',
    'parent-conflict':'父会话冲突','duplicate-step':'步骤重复','orphan-result':'孤立返回','invalid-result':'返回无效','unknown-event':'未知事件','system-error':'系统报错',
    'duplicate-session':'会话重复','unsafe-or-unreadable':'不安全或不可读','linked-entry':'已跳过链接'
  }
  if(ui.chinese&&warnings[key])return warnings[key]
  const labels:Record<string,string>={
    'dsh-no-matches':'No matching DSH logs','dsh-unreadable':'Unreadable DSH log','dsh-compressed-skipped':'Compressed DSH logs skipped',
    group:t('Group','调用组'),missing:t('Missing','缺失'),
    suspectedDuplicate:t('Possible repeat read','疑似重复读取'),duplicate:t('File repeater','文件复读机'),attempt:t('Read attempt','读取尝试'),overlap:t('Overlapping read','区间重叠'),page:t('Pagination','分页读取'),modified:t('After edit','修改后复查'),restored:t('Restored context','压缩后恢复'),uncertain:t('Uncertain','证据不足'),
    drop:t('Cache drop','缓存骤降'),startup:t('First input','首轮输入'),carry:t('Potential carry','潜在携带量'),
    media:t('Read with image options','带图片选项的读取'),read:t('Read','读取'),write:t('Write','写入'),web:t('Web','网络'),command:t('Command','命令'),other:t('Other','其他'),
    exact:t('Exact','精确'),inferred:t('Inferred','推断'),unattributed:t('Unattributed','未归属'),
    singlePair:t('Single pair','一对一推断'),range:t('Unique line range','唯一区间'),commandExit:t('Unique command with exit code','唯一命令与退出码'),
    ambiguousMatch:t('Ambiguous match','候选冲突'),noEvidence:t('Insufficient evidence','匹配证据不足'),
    idConflict:t('Unmatched or duplicate ID','ID 不匹配或重复'),unequalGroup:t('Unequal group sizes','调用与返回数量不等'),
    duplicateStep:t('Duplicate step','步骤重复'),
    done:t('Completed','已完成'),cancelled:t('Cancelled','已取消'),failed:t('Failed','失败'),unknown:t('Unknown','未知'),conflict:t('Conflict','冲突'),
    measured:t('Measured','实测'),candidate:t('Candidate','候选'),estimated:t('Estimated','估算'),compression:t('Compression','压缩'),gap:t('Gap','数据断点'),
    total:t('Input','输入'),cached:t('Cached start','带缓存启动'),samples:t('Peers','可比会话'),median:t('Median','中位数'),percentile:t('Percentile','百分位'),
    beforeTotal:t('Previous input','之前输入'),totalDelta:t('Input Δ','输入差'),beforeCache:t('Previous cache','之前缓存'),cacheRead:t('Cache read','缓存读取'),uncachedDelta:t('Uncached Δ','未缓存差'),
    modelChanged:t('Model switch','模型切换'),shrink:t('Input down >40%','输入下降 >40%'),highImpact:t('High impact','高影响'),seconds:t('Gap (s)','间隔（秒）'),tools:t('Tools','工具'),baseline:t('Local median','局部中位数'),baselineDelta:t('Above median','超出中位数'),
    chars:t('Visible characters','可见字符'),estimate:t('Est. tokens','估算 Token'),otherChars:t('Uncounted characters','未估算字符'),truncated:t('Truncated','截断'),attribution:t('Attribution','归属'),category:t('Category','类别'),requests:t('Later requests','后续请求'),
    start:t('Start line','开始行'),end:t('End line','结束行'),offset:t('Byte offset','字节偏移'),whole:t('Whole file','整文件'),overlapLines:t('Shared lines','重叠行')
  }
  return labels[key]??key
}
export function explanation(info:ReturnType<typeof explain>){
  const block=node('dl','','plain')
  const simple=info.plain
  block.append(node('dt',t('What happened','发生了什么')),node('dd',simple.what),
    node('dt',t('Impact','要紧吗')),node('dd',simple.impact),
    node('dt',t('What to do','可以怎么做')),node('dd',simple.action))
  if(ui.chinese){
    const toggle=node('button','查看判断依据')
    const evidence=node('dd')
    evidence.append(node('p',info.what),node('p',info.impact))
    evidence.hidden=true
    toggle.setAttribute('aria-expanded','false')
    toggle.onclick=()=>{
      evidence.hidden=!evidence.hidden
      toggle.textContent=evidence.hidden?'查看判断依据':'收起判断依据'
      toggle.setAttribute('aria-expanded',String(!evidence.hidden))
    }
    const term=node('dt')
    term.append(toggle)
    block.append(term,evidence)
  }
  return block
}
