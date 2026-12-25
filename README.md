# Agent Autopsy

**Diagnose your AI coding agent without another AI.**

See which requests use the most tokens in your local Antigravity, Codex and DeepSeek Harness sessions. Explore the results offline in a single HTML file.

[简体中文](README.zh-CN.md) · MIT · Node.js 20+ · Zero runtime dependencies · Offline

- **Spot costly patterns.** Find drops in cache reuse, repeated file reads and long tool responses.
- **Know what to try next.** Beginner mode explains each finding and gives you a prompt to copy, with instructions on where to paste it.
- **Keep your data local.** No API key or uploads. Reports omit conversation text and file paths by default.

![Suggestions from two synthetic sessions](docs/demo.png)

Want to try it first? Open the [demo file](docs/demo.html) on GitHub, select **Download raw file**, then open the downloaded HTML in your browser. All demo data is synthetic.

## 30-second quick start

**Ready-to-run ZIP** — Install Node.js 20 or later. Download [agent-autopsy-v0.4.0.zip](https://github.com/Rybellrolle/agent-autopsy/releases/download/v0.4.0/agent-autopsy-v0.4.0.zip), extract it and open a terminal in the folder containing `package.json`. Skip the build commands and go straight to **Analyze local sessions**. Node.js 26 supports compressed DeepSeek Harness logs.

**From source** — In the project root, install the development dependencies and build. The first install may need internet access.

```sh
npm ci
npm run build
```

**Analyze local sessions** from all three sources.

```sh
node dist/cli.js
```

The CLI saves `agent-autopsy-report.html` in the current directory and asks your system to open it. If you have no logs yet, start with the demo below.

```sh
# Try synthetic data
node dist/cli.js --demo --out demo.html

# Analyze full sessions whose main logs changed in the last 7 days
node dist/cli.js --source auto --days 7 --out weekly.html

# Export redacted JSON only
node dist/cli.js --source auto --json report.json
```

**Seeing `File exists`?** The CLI preserves existing files. Choose a new HTML filename with `--out` or a new JSON filename after `--json`. In Windows PowerShell, add a timestamp automatically.

```powershell
node dist/cli.js --source auto --out "report-$(Get-Date -Format 'yyyyMMdd-HHmmss').html"
```

## Your first report

1. Use the language switch in the top right if needed. Beginner mode opens by default. Start with the top three categories under **What to do first**.
2. Read **What happened**, **Why it matters** and **What to do now**. Expand **How we assessed this** for the numbers or select **View conversation** to check the step.
3. Follow the manual instructions or select **Copy prompt**. Check the note beside the button, then paste and send the prompt yourself.

| Goal | Where to paste |
| --- | --- |
| Summarize progress before switching chats | Send the prompt in the original chat, then take the handoff summary to a new one. |
| Limit output from a file or log search | Include the prompt with your next search request in a new or existing chat. |
| Prepare for AI review | Start a new chat in the same project. Never paste the review prompt directly into `AGENTS.md`. |

The review summary includes only eligible anonymous categories and counts. In Expert mode, use **Generate rules** and review the suggestions before adopting them. The report never sends prompts or edits project files.

## Explore the report

| Question | Where to look |
| --- | --- |
| Which question used the most tokens? | Under **Request sources → User questions**, select a row for the execution trace and peak request. |
| Why did uncached input jump? | Compare adjacent requests on the timeline and inspect the evidence for a drop in reuse. |
| Did the agent read the same file twice? | Check repeat reads and distinguish confirmed matches from possible ones. |
| Which model averaged more input? | In **By model**, compare mean uncached input alongside request counts and reuse. |
| How has usage changed? | **Daily trend** groups requests by local date. The chart covers up to 30 days and the list covers the full history. |

### Sources and filters

By default, `--source auto` looks in `~/.gemini/antigravity/brain`, `~/.codex/sessions` and `~/.dsh/sessions`. If you set `CODEX_HOME`, Codex uses its `sessions` directory. Missing directories, empty directories and sources without matching sessions are skipped silently. Read failures appear in **How we assessed this**. If no sessions match anywhere, the command exits with an error.

Run `agent-autopsy --source dsh --days 7 --no-open` for DeepSeek Harness v4. Set `DSH_HOME` to override the directory containing `sessions`. Plain JSONL works on Node 20+. Reading `.jsonl.zstd` requires native Node Zstandard support. Otherwise, upgrade Node or use `zstdcat session.v4.jsonl.zstd > fresh-session.jsonl` with a new private output file. Directory scans warn about skipped compressed logs. Original message viewing is unavailable for DSH.

In mixed reports, **All / Antigravity / Codex / DSH** filters the entire page. **Only this conversation** narrows the suggestions alone.

### View original messages on demand

Open a trusted local HTML report. Under **Show original messages**, choose the source’s log folder or a single main log. Your browser may say “Upload”. The viewer reads the files locally.

The viewer shows messages only when it can uniquely match the request and confirm attribution. Turning off the switch or reloading clears loaded messages. Turn it off before sharing your screen or taking screenshots.

## CLI options

| Option | Behavior |
| --- | --- |
| `--source` | `auto` (default), `antigravity`, `codex` or `dsh`. |
| `--path <path>` | A DSH file or directory, a Codex session JSONL, sessions or date directory, or one transcript.jsonl, a session directory or a brain root. Linked paths are skipped or rejected. |
| `--session <id>` | Match the Antigravity directory name or Codex / DSH metadata session ID exactly. |
| `--days <n>` | Select entire sessions whose main file changed within the past n × 24 hours. Positive integers only. |
| `--demo` | Synthetic events only. Excludes `--path`, `--session`, `--days` and explicit Codex or DSH sources. |
| `--out <file>` | Write HTML without replacing existing files. |
| `--no-open` | Skip automatic browser launch. |
| `--json [file]` | Redacted JSON only. Defaults to stdout. Excludes --out and --short-paths. |
| `--short-paths` | Embed eligible basenames in private HTML request details. Filenames can reveal sensitive information. |
| `-h`, `--help` | Show options and examples. |
| `-v`, `--version` | Print the installed version. |
| `--debug` | Add sanitized internal code locations to stderr on failure. |

## Privacy and limitations

- The tool analyzes session logs. It never opens project files named in logs, runs logged commands or contacts a model.
- Default reports omit messages, real session IDs, paths and content hashes. Dates and activity patterns may still identify someone. Review the summary PNG before sharing.
- `--short-paths` embeds eligible filenames, which may reveal sensitive information. Keep that HTML private.
- Shell reads count as `command`. Zero confirmed repeats means the available evidence was insufficient to confirm any.
- A drop in reuse alone cannot establish cache expiry. Estimated carry cannot establish actual charges or guaranteed savings. Check **How we assessed this** for gaps.

## Development and testing

```sh
npm test              # Build and run unit tests
npm run test:unit     # Use the existing build
npm run test:browser  # Build and run browser checks
npm run test:scale    # Build and run scale tests
npm pack              # Build a local installation archive
```

Browser checks default to Chrome on Windows. Set `BROWSER_PATH` to a compatible Chromium executable if needed. After installing the local package, replace `node dist/cli.js` with `agent-autopsy`.

## Further reading

[Diagnostics, usage calculations and JSON format](docs/diagnostics.md) · [Changelog](CHANGELOG.md)
