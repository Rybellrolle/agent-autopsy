# Changelog · 更新日志

[English README](README.md) · [中文首页](README.zh-CN.md)

## v0.4.0 · Multi-platform reports / 多平台会话报告

- The CLI now scans Antigravity, Codex and DeepSeek Harness by default. Use `--source antigravity` to keep the previous scope. Missing platforms are skipped silently. Read failures still produce warnings.
- Choose an Agent platform in a mixed HTML report to filter the entire page. DSH supports usage and tool diagnostics. Original message viewing remains available for Antigravity and Codex only.
- DeepSeek Harness v4 supports plain JSONL on Node.js 20+ and concatenated Zstandard frames with native Node support. The compressed and decoded sizes are each limited to 128 MiB. JSON schema 1.3 adds the `dsh` source. Diagnostic rules remain at 0.3.0.

- 默认扫描 Antigravity、Codex 和 DeepSeek Harness。使用 `--source antigravity` 可保持原有扫描范围。缺失的平台会静默跳过，读取失败仍会告警。
- 混合 HTML 报告新增「Agent 平台」下拉框，可筛选整页。DSH 支持用量和工具诊断，原文查看仅适用于 Antigravity 和 Codex。
- Node.js 20 及以上可读 DeepSeek Harness v4 明文 JSONL。具备原生 Zstandard 支持时可直读多帧压缩日志，压缩大小和解压大小各限 128 MiB。JSON 格式版本 1.3 新增 `dsh` 来源，诊断规则版本保持 0.3.0。

## v0.3.0 · Reading evidence and compatibility / 读取证据与兼容性

- **Possible repeat read** means two successful, complete results for the same file and range match, with at least one uniquely inferred pairing. These findings are for review only. They do not enter the confirmed count, project rules or AI review export. Writes, compression and gaps break comparison. Overlap confidence uses the ranges that establish the overlap.
- Antigravity comparisons ignore recognized timestamp pairs before a valid line header. Character counts still include the envelope. Reads with `ImageOptions` are reported separately as `media`. If a recovery scan breaks, staged data is discarded and flagged.
- Codex reads and writes accept structured `arguments` or `input`. Repeated warnings appear once per code per session, with occurrence counts. A repeated snapshot after a reply in a new task followed by cancellation without fresh usage is flagged separately. Earlier measured usage is retained.
- A failed child directory is skipped with a warning. Auto discovery can continue with another readable source. Explicit inaccessible roots still fail. Both the overview and daily trends use browser-local dates.

- **疑似重复读取**表示同一文件同一范围的两次完整读取成功，内容一致，但至少一次调用归属来自唯一推断。只供核对，不计入已确认重复，不生成项目规则，也不进入 AI 审阅摘要。写入、压缩和记录断点会中断比较。重叠判断按实际覆盖相关行的证据确定可信度。
- Antigravity 只在有效行号头前忽略可识别的成对时间戳，字符统计仍包含完整返回。带 `ImageOptions` 的读取单列为 `media`。补全扫描中断时放弃未验证的暂存并提示。
- Codex 读写支持结构化的 `arguments` 或 `input`。同一会话中相同告警只列一项，保留发生次数。新任务出现回复和重复用量快照，随后中止且未观察到新用量时，单独提示。之前已计量的请求仍然保留。
- 子目录不可读时提示并继续扫描。自动发现时，单个来源不可用仍可分析另一个来源。明确指定的根目录不可读时仍报错。概览与历史趋势统一按浏览器本地日期显示。

## v0.1.6 · Question details / 单次提问详情

Select a row under Request sources → User questions for an execution trace. Jump to the peak, largest increase or longest complete individual result. Select a step for its timeline or a diagnostic label for evidence. Back to questions returns to the same page.

在「请求来源 → 用户提问」点击一行，查看同一会话中归属于该提问的模型请求。点峰值、最大增量或最长完整返回定位步骤。点步骤编号跳转到时间线，点诊断标签核对证据。「返回提问列表」保留原来的页码。

## v0.1.5 · Diagnostics and compatibility / 诊断与兼容性

Model names accept xhigh and orchestrator model suffixes. An omitted StartLine defaults to line 1. An omitted EndLine matches through the end of the file using the result header. Whole reads use reported bounds when available. Overlap after a whole read without a range header is tentative. Carry-only findings retain medium priority when output and carry cards merge.

只传 EndLine 时从第 1 行开始，只传 StartLine 时按开放区间匹配返回头。没有可靠结束行时不推断实际长度。模型白名单支持 xhigh 和 orchestrator 后缀。整文件读取优先使用返回头的实际范围，无行号头时后续重叠只作推断。合并输出和携带量卡片后，仅满足携带量门槛的案例仍按中优先级独立排序。

## v0.1.4 · Stability / 稳定性

Model names may include a `models/` prefix and still require an allowlisted format. IDs unique on both sides of a group remain exact even when counts differ. Missing and surplus results have separate warnings. Output and carry cards sharing the same strongest result retain both metrics and both Markdown rules. Folder selection scans the main logs to verify request sequences. Only the selected session keeps message frames. Switching sessions clears previous messages and disabling the viewer releases file references.

模型名允许前缀 `models/`，仍须通过名称白名单。输出量与潜在携带量的最强证据为同一条返回时，合并建议卡，保留两项指标与两条导出规则。选择文件夹后先扫描主日志以验证请求序列，仅为当前会话构建原文明细。切换会话即释放上次的原文，关闭开关同时清除文件引用。
