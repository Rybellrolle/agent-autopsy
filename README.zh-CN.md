# Agent Autopsy

**不用另一个 AI，帮你诊断你的 AI。**

分析本机 Antigravity、Codex 和 DeepSeek Harness 会话，找出哪些请求消耗了更多 Token，生成一份可离线打开的单文件 HTML 报告。

[English](README.md) · MIT · Node.js 20+ · 零运行时依赖 · 离线运行

- **查找异常消耗**。定位缓存复用骤降、重复读取和过长的工具返回。
- **拿到可操作的建议**。新手模式会解释原因，提供可复制的提示词，并告诉你粘贴到哪里。
- **数据留在本机**。无需 API Key，不上传日志，默认报告不含对话原文和文件路径。

![虚构会话的诊断报告](docs/demo.png)

想先体验？在 GitHub 打开 [演示文件](docs/demo.html) 后，点击 **Download raw file**，再用浏览器打开下载的 HTML。演示只使用虚构数据。

## 30 秒快速开始

**使用编译好的 ZIP**　安装 Node.js 20 或更高版本，下载 [agent-autopsy-v0.4.0.zip](https://github.com/Rybellrolle/agent-autopsy/releases/download/v0.4.0/agent-autopsy-v0.4.0.zip) 并解压。在包含 `package.json` 的目录打开终端，跳过构建命令，直接执行下方的「分析本机会话」。需要读取 DeepSeek Harness 压缩日志时建议使用 Node.js 26。

**从源码构建**　在项目根目录安装开发依赖并构建。首次安装可能需要联网。

```sh
npm ci
npm run build
```

**分析本机会话**，自动查找三个来源。

```sh
node dist/cli.js
```

默认在当前目录生成 `agent-autopsy-report.html` 并请求系统打开。没有本地日志也可以直接试用下面的演示命令。

```sh
# 使用虚构数据
node dist/cli.js --demo --out demo.html

# 分析最近 7 天内主日志有修改的完整会话
node dist/cli.js --source auto --days 7 --out weekly.html

# 仅导出脱敏 JSON
node dist/cli.js --source auto --json report.json
```

**遇到 `File exists`？** 工具会保留已有文件。请用 `--out` 换一个 HTML 文件名，或在 `--json` 后换一个 JSON 文件名。Windows PowerShell 可以自动加上时间戳。

```powershell
node dist/cli.js --source auto --out "report-$(Get-Date -Format 'yyyyMMdd-HHmmss').html"
```

## 第一次打开报告

1. 在右上角切换中文。默认进入新手模式，先看「我现在应该做什么？」中的前三类建议。
2. 阅读卡片上的「发生了什么」「要紧吗」「可以怎么做」，展开「说明与判断依据」查看数据。点「查看当时的对话」核对对应步骤。
3. 按卡片上的说明手动操作，或点「复制提示词」，按按钮旁的提示选择对话，自行发送。

| 你想做什么 | 提示词粘贴到哪里 |
| --- | --- |
| 让 AI 总结进度，准备换对话 | 回到原对话发送，拿到交接摘要后再把摘要贴进新对话。 |
| 限制搜索文件或日志时的输出 | 下次提出搜索需求时一起发送，新旧对话都可以。 |
| 「打包给 AI 审阅」 | 在同一项目中新开对话，粘贴并发送。不要直接贴进 `AGENTS.md`。 |

审阅摘要只含适合审阅的匿名分类和次数。专业模式可「生成优化规则」，请人工审阅后再决定是否采用。报告不会自动发送提示词或修改项目文件。

## 核心功能

| 想了解什么 | 去哪里看 |
| --- | --- |
| 哪次提问消耗最高？ | 「请求来源」→「用户提问」，点一行查看执行过程和峰值请求。 |
| 为什么未缓存输入突然增加？ | 在请求时间线对比相邻请求，展开缓存骤降的判断依据。 |
| AI 是否反复读取同一文件？ | 查看重复读取诊断，区分已确认和疑似重复。 |
| 哪个模型平均输入更高？ | 在「模型对比」结合请求次数和复用比例查看平均未缓存输入。 |
| 最近用量如何变化？ | 「历史趋势」按本地日期汇总，图表最多显示 30 天，列表可翻阅完整历史。 |

### 多来源与筛选

默认使用 `--source auto` 查找 `~/.gemini/antigravity/brain`、`~/.codex/sessions` 和 `~/.dsh/sessions`。设置了 `CODEX_HOME` 时，Codex 使用该目录下的 `sessions`。目录不存在、目录为空或筛选后无匹配会话时，自动跳过该平台。读取失败时可在「说明与判断依据」查看告警。所有平台都没有匹配会话时，命令会提示并退出。

运行 `agent-autopsy --source dsh --days 7 --no-open` 分析 DeepSeek Harness v4。设置 `DSH_HOME` 时使用其下的 `sessions`。Node 20 起可读取明文 JSONL。直读 `.jsonl.zstd` 需要 Node 内置 Zstandard 解压能力，缺少时目录扫描会跳过压缩文件并告警。可升级 Node，或用 `zstdcat session.v4.jsonl.zstd > fresh-session.jsonl` 解压到新的私有文件。DSH 暂不支持在报告中查看原文。

混合报告顶部的「全部 / Antigravity / Codex / DSH」筛选整页。「只看当前这条」仅缩小建议范围。

### 按需查看对话原文

用浏览器打开可信的本地 HTML，在「显示对话原文」旁选择对应来源的日志文件夹或单个主日志。浏览器可能提示「上传」，文件只在本机读取。

只有请求唯一匹配且归属明确时才显示对应原文。关闭开关或刷新页面会清除已加载的对话。分享屏幕或截图前请先关闭原文。

## CLI 参数

| 参数 | 用途 |
| --- | --- |
| `--source` | 默认 `auto`，可选 `antigravity`、`codex` 或 `dsh`。 |
| `--path <路径>` | 可指定 DSH 文件或目录、Codex 会话 JSONL、sessions 或日期目录，也可指定 transcript.jsonl、会话目录或 brain 根目录。拒绝或跳过链接路径。 |
| `--session <ID>` | 按 Antigravity 会话目录名或 Codex、DSH 元数据中的会话 ID 精确筛选。 |
| `--days <正整数>` | 按主日志最近 n × 24 小时的修改时间筛选，分析入选会话全文。 |
| `--demo` | 只读内置虚构数据，不能与 `--path`、`--session`、`--days`、`--source codex` 或 `--source dsh` 同用。 |
| `--out <文件>` | 指定 HTML 保存位置，不覆盖已有文件。 |
| `--no-open` | 关闭自动打开。 |
| `--json [文件]` | 仅输出脱敏 JSON，省略文件时写入标准输出。与 --out 和 --short-paths 互斥。 |
| `--short-paths` | 在本地 HTML 请求证据中嵌入符合字符限制的文件名，默认关闭。开启后请勿分享 HTML。 |
| `-h`、`--help` | 查看完整选项和示例。 |
| `-v`、`--version` | 显示安装版本。 |
| `--debug` | 失败时向标准错误输出脱敏的内部代码位置。 |

## 隐私边界与已知限制

- 工具只分析会话日志，不打开日志提及的项目源文件，不执行其中的命令，不联网调用模型。
- 默认报告不含原文、真实会话 ID、路径或内容指纹。日期和行为模式仍可能识别个人，分享前请检查导出的汇总 PNG。
- `--short-paths` 会嵌入符合条件的文件名，可能泄露敏感信息。请勿分享这类 HTML。
- Shell 读文件计入 `command`。未确认重复读取，只说明可用记录中没有足够证据。
- 缓存骤降无法单独证明缓存过期。估算的潜在携带量不能当作账单或保证能节省的 Token 数。数据不全时请查看「说明与判断依据」。

## 开发与测试

```sh
npm test              # 构建并运行单元测试
npm run test:unit     # 使用已有构建产物
npm run test:browser  # 构建并运行浏览器测试
npm run test:scale    # 构建并运行规模测试
npm pack              # 构建并创建本地安装包
```

浏览器测试默认使用 Windows Chrome，可用 `BROWSER_PATH` 指定兼容的 Chromium。安装本地包后，可将 `node dist/cli.js` 换成 `agent-autopsy`。

## 更多文档

[诊断依据、用量计算与 JSON 格式](docs/diagnostics.zh-CN.md) · [更新日志](CHANGELOG.md)
