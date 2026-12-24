# Agent Autopsy

[简体中文](README.zh-CN.md) · MIT · Node.js 20+

Inspect local Antigravity and Codex sessions in one offline HTML file. Select a session and click a bar or use the arrow buttons to compare requests. The demo includes a step where uncached input rises by 31,310 tokens but total input grows by only 668.

[Open the synthetic demo](docs/demo.html)

![Synthetic session report](docs/demo.png)

## Run from source

```sh
npm ci
npm test
node dist/cli.js --demo --no-open
node dist/cli.js --days 7 --out weekly.html
node dist/cli.js --path ./logs/transcript.jsonl --json report.json
```

Building requires TypeScript, Node type declarations and esbuild. The browser modules are bundled at build time and embedded in each HTML file. After building, `npm run test:unit` runs tests without rebuilding. The compiled CLI only uses Node built-ins. Run `npm pack` to build a local tarball. After installing it, use `agent-autopsy` in place of `node dist/cli.js`.

With no arguments the CLI scans `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`, saves `agent-autopsy-report.html` in the current directory and asks the OS to open it. Use a new output path each time. Failures exit with code 1. Warnings about incomplete data appear under Coverage.

| Option | Behavior |
| --- | --- |
| `--source` | `antigravity` (default), `codex` or `auto`. |
| `--path <path>` | A Codex session JSONL, sessions or date directory, or one transcript.jsonl, a session directory or a brain root. Linked paths are skipped or rejected. |
| `--session <id>` | Match the Antigravity directory name or Codex metadata session ID exactly. |
| `--days <n>` | Select entire sessions whose main file changed within the past n × 24 hours. Positive integers only. |
| `--demo` | Synthetic events only. Cannot combine with the three filters above. |
| `--out <file>` | Write HTML without replacing existing files. |
| `--no-open` | Skip automatic browser launch. |
| `--json [file]` | Redacted JSON only. Defaults to stdout. Excludes --out and --short-paths. |
| `--short-paths` | Embed eligible basenames in private HTML request details. Filenames can reveal sensitive information. |
| `-h`, `--help` | Show options and examples. |
| `-v`, `--version` | Print the installed version. |
| `--debug` | Add sanitized internal code locations to stderr on failure. |

## v0.3.0 · Reading evidence and compatibility

- **Possible repeat read** means two successful, complete results for the same file and range match, with at least one uniquely inferred pairing. These findings are for review only. They do not enter the confirmed count, project rules or AI review export. Writes, compression and gaps break comparison. Overlap confidence uses the ranges that establish the overlap.
- Antigravity comparisons ignore recognized timestamp pairs before a valid line header. Character counts still include the envelope. Reads with `ImageOptions` are reported separately as `media`. If a recovery scan breaks, staged data is discarded and flagged.
- Codex reads and writes accept structured `arguments` or `input`. Repeated warnings appear once per code per session, with occurrence counts. A repeated snapshot after a reply in a new task followed by cancellation without fresh usage is flagged separately. Earlier measured usage is retained.
- A failed child directory is skipped with a warning. Auto discovery can continue with another readable source. Explicit inaccessible roots still fail. Both the overview and daily trends use browser-local dates.

## Multiple sources

Run `node dist/cli.js --source codex --no-open` for Codex sessions under CODEX_HOME or the default home directory's .codex/sessions. Use --source auto for both defaults. Coverage identifies missing sources. With --path, detection stays inside the specified input. Codex files must start with session_meta. The demo uses Antigravity.

JSON schema **1.2** retains source fields and adds the `suspectedDuplicate` rule, `media` category, new warning codes and optional per-session `warningCounts`. Update strict validators. The diagnostics version is **0.3.0**. First-request peers share source, model and cache state. Overall reuse divides total cache reads by total measured input, with null for zero input.

Antigravity input_tokens excludes cache reads. Codex input_tokens includes cached_input_tokens, and output_tokens includes reasoning_output_tokens. Single-request token_count values are checked against cumulative changes and available token_usage_record data. Repeated snapshots count once. Missing required values and inconsistencies trigger warnings and exclusion. Standalone usage records are not counted. Aborts preserve prior measured requests. Codex question groups follow task_started.

Tool matching uses unique call_id values within a session. Shell reads count as commands, limiting duplicate-read detection to explicit file evidence. Context compression and explicit error or failure states were not observed in the sample. Precise mappings await real examples. Unknown events and statuses are excluded, break continuity and appear in Coverage as unknown-event or unknown-status.

## Recommended actions

Beginner mode opens by default. Start with the top suggestions, edit and copy a prompt into your AI chat, or follow the manual instructions. Each card explains what happened, why it matters and what to try. Prompts come from local templates. Draft edits stay in memory until reload. The report makes no model calls and never sends prompts. View conversation navigates to the selected step with message access still opt-in. Expert mode opens the timeline, token counts and diagnostic records.

The HTML overview shows the first three categories across all sessions. Use the scope selector for the current session. Open Evidence to inspect the strongest example, or expand the list for the remaining categories. High-impact cache drops rank high under 60 seconds and medium from 60 through 300 seconds. Longer gaps, unknown intervals and other drops prompt review only. The raw highImpact flag still measures magnitude.

Complete results estimated at 10,000 tokens or more rank high. Medium priority covers confirmed matching reads, startup input at least 50% above a positive peer median and estimated carry of at least 30,000 token·requests across at least three later requests. Unattributed results use the same thresholds on complete results summed per request, with separate cards and no tool-specific attribution or exported rules. Findings can overlap. When output and carry share their strongest example, carry-only hits keep their own medium-priority ranking.

**Prepare for AI review** creates a read-only prompt with anonymous categories and counts from eligible cards, including collapsed ones. Copy or download it and send it yourself. Do not paste it into a project rules file (such as AGENTS.md). The reviewer may recommend no rule or propose 1–3 local diffs with trade-offs. Expert mode retains Generate rules. The report works offline without an agent, network access or an API key. It never edits project files.

| Beginner mode | 新手模式 |
| --- | --- |
| Start here / Worth a quick adjustment / No rush | 建议先看 / 可以顺手优化 / 先留着不用急 |
| Conversations / Completed requests | 对话数 / 已完成的请求 |
| Drops in reuse / Input reused | 复用量骤降次数 / 输入复用比例 |
| Prepare for AI review | 打包给 AI 审阅 |

“Zero repeat reads” can be misleading because shell commands count as commands. Use “No repeat reads confirmed” or “No matching reads in the available records.”

Version 0.1.5 accepts xhigh and orchestrator model suffixes. An omitted StartLine defaults to line 1. An omitted EndLine matches through the end of the file using the result header. Whole reads use reported bounds when available. Overlap after a whole read without a range header is tentative.

Each card counts all findings and affected sessions in scope. Expand the additional examples to see up to five cases, each with its own explanation and evidence link. Cache drops start with the largest uncached increase, then consider hit-rate decline, short and long request intervals and recurring findings, favoring different sessions. Intervals alone cannot establish cache expiry.

## Interpret the evidence

### Usage across sessions

Switch between questions, models and daily totals below the suggestions. All views count completed requests with both input values. Bars use uncached input. Reuse is total cache reads divided by total input. Select a row to locate its largest uncached request.

In v0.1.6, select a row under Request sources → User questions for an execution trace. Jump to the peak, largest increase or longest complete individual result. Select a step for its timeline or a diagnostic label for evidence. Back to questions returns to the same page.

Questions need at least one measured request to appear. The trace includes failed, cancelled and incomplete requests without adding them to input totals. Increases compare adjacent measured requests within that question and stop at breaks, compression and changed or unknown models. Evidence may reference a previous question. File counts reflect calls, not confirmed duplicates. Tool estimates are separate from input totals. Unattributed results stay unassigned. Message text remains opt-in. The trace uses existing local HTML fields and leaves JSON and shared images unchanged.

- Request sources show counts and shares of uncached input. User questions use the latest explicit user step. When step zero is a system message, requests before the first question or log gap are grouped by session under System start. Other requests appear under Unknown source. A logged system error preserves the active source when steps are continuous, while tool matching and cache comparisons restart. Only HTML adds the numeric prompt step and system-start flag. Regenerate older reports from the original logs.
- Models are sorted by mean uncached input per request. Compare task mix, sample sizes and reuse rates together.
- Daily totals use local browser dates. The chart shows up to 30 calendar days ending on the last measured day. A dash indicates no data. Choose a bar to locate the date. The paginated list covers the entire report, including a separate row for missing dates.

### Locate the conversation

In a mixed report, **All / Antigravity / Codex** filters the entire page. **Only this conversation** narrows suggestions alone. **Change conversation ↓** opens the grouped timeline selector.

Under **Show original messages**, choose either source’s folder directly or pick one file. Each source shows its own match count and Windows path. Selecting files enables message display. A browser may call this “Upload”, but the report reads files locally. Switching sessions or filters keeps both selections. Turn off the switch before screen sharing to clear both.

The viewer checks the request prefix by step, timestamp, model, usage and task boundaries. A unique match with confirmed ownership shows explicit user text, tool categories and visible progress or the final answer for that request. Tool-only steps may have no reply. Ambiguous or unconfirmed messages stay hidden. Internal reasoning, injected context, commands and tool output are excluded. Matching does not authenticate log contents.

#### Antigravity

Open the local HTML file, choose a session and a timeline step, then enable **Show original messages** below the chart. Choose the Antigravity brain folder or a single .system_generated/logs/transcript.jsonl. Use the single-file option if folder selection is unavailable. The demo uses fictional messages.

The report checks request steps, times, status and input counts locally. A unique match shows the opening user message preview, prompts associated with adjacent requests, local times and intervening event categories. Gaps and truncated messages limit attribution. Sequence alone cannot establish causation.

Choose logs only in trusted local reports. Messages may contain secrets. Turn the option off before sharing your screen. Turning it off or reloading clears the loaded conversations. No original prompts are included in generated HTML, JSON, PNG or Markdown. No server is required.

### Plain-language explanations

Expand a plain-language example on an action card, or open an individual finding to see what happened, the impact and what to do next. The underlying metrics remain visible. Copy advice copies only the suggested action. Cache drops on the timeline and coverage warnings have expandable explanations too.

The browser generates these explanations offline without a model. Estimates describe hypothetical carry and cannot establish actual charges. Regenerate older reports to use this view.

- Only completed planner responses with both input fields contribute to weighted cache hit rate. Output and reasoning stay separate. The first request is compared with other starts with the same source, model and cache state at 10 peers for median and 20 for P90.
- A cache read of at least 2,000 followed by at most half as much triggers a candidate. Check the model, time gap and input size. Adjacent differences and the local median answer different questions.
- Only unique call IDs and matching complete content support the repeat badge. A recovered truncated result can supply a missing ID when step, timestamp and completed status agree.
- Expand Coverage for matching rates and reasons across grouped results. Single-call matches without IDs are tentative. Equal-sized parallel groups allow inference from a read header range or command exit code only when the match is unique in both directions. Remaining results stay grouped regardless of order.
- Estimated carry multiplies approximate tool tokens by subsequent valid requests before a boundary. Truncated results rank separately. No inference establishes retention, cost or guaranteed savings.

The main transcript determines order. The sibling full transcript is scanned at most once for missing tool content. No referenced source files are opened. Text, IDs, original paths and content hashes stay out of default reports. Timestamps and activity patterns may still identify a session. Share only the reviewed PNG generated from aggregate fields. No telemetry, uploads or automatic edits.

### v0.1.4 stability checks

Model names may include a `models/` prefix and still require an allowlisted format. IDs unique on both sides of a group remain exact even when counts differ. Missing and surplus results have separate warnings. Output and carry cards sharing the same strongest result retain both metrics and both Markdown rules. Folder selection scans the main logs to verify request sequences. Only the selected session keeps message frames. Switching sessions clears previous messages and disabling the viewer releases file references.

From source, run `npm test`, `npm run test:scale` and `npm run test:browser`. Browser checks default to Windows Chrome. Set `BROWSER_PATH` for another compatible Chromium executable.
