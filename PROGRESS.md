# Agent Autopsy

## v0.4.0 · DeepSeek Harness v4

The CLI now defaults to auto. Missing, empty and filtered-out sources are silent. Read failures remain visible. Mixed reports use the Agent platform dropdown.

Schema 1.3 adds the dsh source and discovery warnings. The package version is 0.4.0 and diagnostics remain at 0.3.0. Native Node Zstandard reads concatenated frames with a 128 MiB cap on each of the compressed and decoded sizes. Node 20 accepts plain JSONL and provides zstdcat guidance. DSH original messages remain unavailable in HTML.

On Windows, Node 20.19.5 and 26.14.0 each reported 108 passing tests and passed three synthetic 10,000-request scale checks. Chrome passed ten synthetic checks at 1320 and 360 pixels on Node 26, including DSH alone and all three sources. Read-only checks on local v4 logs verified request counts, tool pairing, cancellations and image results without measurable text. Node 26 verified streaming header discovery and a single full archive read. Node 20 exercised the plain JSONL and compressed-file fallback paths. Truncation totals now exclude discarded orphan results.

Compaction events and model-specific behavior for deepseek-chat and deepseek-reasoner still need samples. The compress tool stays in other. GitHub Actions passed on Windows and Ubuntu with Node 20 and 26 for the feature commit. The GitHub release ZIP includes the compiled CLI. npm publication is separate.

## v0.3.0 · Local verification complete, unpublished

Schema 1.2 adds suspectedDuplicate, media reads and optional warningCounts. Diagnostics 0.3.0 separates exact from inferred matches, checks range-specific overlap evidence and excludes valid timestamp envelopes from comparison. Suspected repeats are excluded from the confirmed count and both rule exports. Recovery, directory isolation and Codex usage warnings now have synthetic regression cases.

The offline viewer is built from TypeScript modules using esbuild as a development dependency. Real reports exclude demo messages. The overview and trends use browser-local dates. The CLI exposes version, full help and optional sanitized failure locations. CI defines Windows and Linux jobs for Node 20 and 26.

On Windows, Node 20.19.5 and 26.14.0 passed 98 unit tests and both scale cases each. Chrome passed six synthetic checks at 1320 and 360 pixels. A local offline pack/install check verified 40 package entries, zero runtime dependencies, metadata and byte-identical demo HTML. The demo and screenshot are current. Access denial was simulated. No hosted CI run, Linux run or publication.

## Beginner review and mixed-source reports

Beginner cards now explain what happened, why it matters and what to do. The read-only AI review prompt uses localized delimiters and anonymous category counts captured before output and carry cards merge. A result may qualify for both categories. The headline follows the advice scope. The overview distinguishes completed and measured requests and states the minimum prior reuse for a drop.

The page filter scopes statistics, coverage, advice, usage and grouped session choices. The current-conversation checkbox narrows advice only. Both folder pickers show local paths and independent match counts. Changing clients retains file selections. Turning off messages clears both. Selecting a folder with no eligible files keeps prior matches and shows a warning. Mode and language changes preserve expanded details.

Windows verification passed 86 tests and six Chrome checks across Antigravity, Codex and mixed synthetic reports at 1320 and 360 pixels. Regenerated the synthetic HTML demo and its 1320 × 940 screenshot.

## v0.2.1 · Opt-in Codex messages

Regenerate offline reports to use Codex message lookup. The viewer checks a unique request prefix and task ownership, uses explicit user items and corroborated visible assistant phases, and clears selection across clients. No schema or diagnostic rule changes. Raw logs stay outside generated artifacts.

Verification passed 84 tests and both scale cases. Chrome passed six desktop/mobile cases twice after extending the virtual time budget for asynchronous local reads. Synthetic tests cover ambiguity, conflicting tasks, privacy, progress versus final replies and clearing. Other log variants lacking these fields may have no visible messages.

## v0.2.0 · Codex and source-aware reports

Antigravity remains the default. Use --source codex for Codex or --source auto for discovery across both sources. Schema 1.1 adds sources and per-session source. Startup comparisons isolate source, model and initial cache state. Only Antigravity supports message lookup. Codex shell operations count as commands.

Verification on Node 26.14.0 passed 80 tests, including synthetic privacy and fallback cases. Scale checks passed for 10,000 requests per source, including 100 repeated Codex snapshots. Browser checks passed for Antigravity, Codex and mixed reports at 1320 and 360 px.

Precise mappings for Codex context compression and explicit failure states remain unverified. Unknown events and statuses break continuity and are excluded with coverage warnings. No standalone token_usage_record fallback. No release or Git commit.


## v0.1.6 · Question details

Request sources → User questions now opens an on-demand execution trace in the offline HTML and selects the peak request on the timeline. The trace includes unmeasured steps, tool calls and results, file read counts, compression and linked diagnostic evidence. Positive changes compare adjacent measured requests within the same question and known model without crossing continuity breaks. JSON schema 1.0 and the PNG remain unchanged. No coverage panel or automatic message loading.

Windows Node 26.14.0 passed 70 tests, zero skips. Chrome passed the 1320 and 360 px synthetic fixture for peak, change breakdown, navigation and evidence. The 10,000-request / 100 million character check took 1.31 s with 106 MiB peak RSS, excluding browser layout. Native directory selection, clipboard, downloads and Edge were not retested. No publication.

## v0.1.5 · 2026-12-24

Unattributed output and carry now have separate request-group cards without generated rules. Short-gap high-impact drops rank high, 60–300 seconds medium and longer gaps review only. The original magnitude flag remains intact. Carry-only examples keep medium priority after a merge. Whole reads use returned bounds when present. Single-ended line ranges and xhigh/orchestrator suffixes are supported. System errors use system-error. HTML alone includes promptStep and systemStarted. JSON schema stays at 1.0.

Windows Node 26.14.0 passed 67 tests with zero skips, including junction creation. Restricted Windows environments skip only that fixture on EPERM during creation. Historical test totals below describe their original runs. Chrome passed 1320 and 360 px including group navigation. The 10,000-request / 100 million character check took 1.53 s and 111 MiB peak RSS, excluding browser layout.

Native clipboard, directory selection and downloads remain unverified.

## Request sources · 2026-12-24

HTML now distinguishes explicit questions, system-message starts and unknown origins. A continuous SYSTEM/ERROR_MESSAGE preserves origin while breaking tool and cache continuity. The warning code for that event is now system-error. JSON omits both HTML origin fields. 61 tests and Chrome checks at 1320 and 360 pixels passed.

## v0.1.4 · 2026-12-23

Stability and accuracy only. Normalized allowlisted model names, retained unique ID pairs in unbalanced groups, separated missing and extra result warnings, and merged cards with identical representative evidence. The offline viewer indexes file references before loading the current conversation. Session changes preserve the global summary. Findings build details on demand and language changes restore open evidence. JSON fields, thresholds and runtime dependencies are unchanged.

Node 26.14.0 passed 47 tests. Chrome headless at 1320 and 360 px passed synthetic interactions, including lazy details, language restoration, conversation clearing and evidence navigation. Edge returned no DOM. Native directory selection, clipboard and actual downloads were not retested. Synthetic tests cover exact matches. The 10,000-request run with 100 million Han characters took 1.37 s with 108 MiB peak RSS including HTML generation, excluding browser layout. The offline 18-file package installed and generated byte-identical demo HTML. No publication.

## v0.1.3 · 2026-12-23

Added opt-in local conversation lookup below the timeline. Select a main log or brain folder in the browser. The viewer compares the complete recorded request sequence against the selected input, rejects ambiguous matches, clears prompt continuity on gaps, and keeps user text separate from exported data. No changes to diagnostic thresholds or JSON fields.

Node 20 and 26 passed 43 tests each. Offline Edge verified fictional directory input, inert HTML text, session changes, clearing and reload, narrow screens, and the previous report actions. The local 18-file package installed offline and generated a demo. No publication.

## v0.1.2 · 2026-12-23

All ten finding types have bilingual explanations for events, impact and next steps. Cards, cache timeline details and coverage warnings also include plain-language guidance. No new inputs, model calls, quota estimates, diagnostic thresholds or JSON fields.

Node 20 and 26 passed 39 tests each. Offline Edge checked all four tabs including language switching, simulated clipboard, Markdown and PNG downloads. System clipboard access remains unverified. The 16-file local package passed offline installation and demo generation.

## v0.1.1 · 2026-12-23

Added ranked, bilingual HTML recommendations for all or selected sessions, evidence navigation and optional Markdown preview, copy and download. Thresholds and review-only categories are documented in both READMEs. The CLI version and diagnostic version are 0.1.1. JSON fields and PNG projection are unchanged.

Node 20 and 26 passed 34 tests each. Edge offline verified all six demo categories, scope changes, exact evidence targets, bilingual preview, simulated clipboard and actual Markdown download, 360 px layout and PNG export. System clipboard access remains unverified. Local pack and offline installation passed with 15 package files.
> For agentic workers: use superpowers:subagent-driven-development. Track checks below.

**Goal:** Produce trustworthy, private session diagnostics from Antigravity logs.
**Architecture:** Stream input into anonymous sessions. Compute evidence and render one shared safe report.
**Tech Stack:** Node.js 20+, TypeScript, node:test, SVG and Canvas.
**Spec:** ../agent-autopsy-plan.md (revision 1.0)

## Global Constraints
No runtime dependencies, external requests, raw text or paths in outputs. English and zh-CN. No publishing.

- [x] Parser and full-log recovery, including conflicting IDs and longer truncation markers.
- [x] Cache boundaries, weighted usage, peer baselines, grouped tool burden and read attribution.
- [x] Bilingual offline report, suggestions and separate aggregate PNG export.
- [x] CLI, synthetic demo, privacy checks.
- [x] Browser, scale, bilingual documentation, package contents and workspace review.

## Local verification · 2026-12-23

- Windows, Node 26.14.0 `npm test` and Node 20.19.5 `node --test test` passed 29 tests each. Production dependencies are empty.
- Edge offline at 1320 and 360 pixels passed synthetic session selection, language changes, SVG keyboard selection and PNG download. No external page requests or script errors observed.
- The full log is scanned at most once for recovery. The source can change between scans.
- A synthetic stream with 1,000 truncated tool results and 100 million ASCII characters in the complete stream took about 1.8 seconds and peaked at 59 MiB RSS for parsing and diagnostics on this machine. Browser rendering excluded.
- `npm pack` produced a 14-file tarball. Offline installation and the installed CLI demo passed. Only synthetic HTML and PNG files are included.

## Decisions and limits

Unknown models break continuity for baselines and carry. Only an exact match can earn a duplicate badge. Missing content is excluded from estimates. The optional --short-paths flag embeds restricted basenames in private HTML only. No original logs, file IDs from the source or raw text are included in the package.

OS browser launch, denied filesystem access under a real restricted account, system clipboard writes, other browsers and non-Windows platforms still need independent checks. Package name availability has not been checked. Nothing was published.
