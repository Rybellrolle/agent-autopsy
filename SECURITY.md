# Security and privacy · 安全与隐私

## Report a vulnerability privately

If you suspect a data leak or another security issue, open **Security → Report a vulnerability** on this repository when available. If the button is missing, open a public issue with only the title **Private security contact requested** and remove the template body. Wait for a private channel before sharing details.

In private, include the affected version or commit, operating system, Node.js or browser version, expected behavior, observed impact and minimal steps using synthetic data. The built-in demo is a safe starting point.

```sh
node dist/cli.js --demo --no-open --out demo.html
```

Never send real session logs, conversation text, credentials or private reports, even in a private submission. Replace paths, filenames and session IDs with invented examples. If a credential was exposed, revoke or rotate it promptly.

## Before sharing a report

Default reports can reveal timestamps, models and usage patterns. HTML generated with `--short-paths` may also contain filenames. Keep these files private. Only select logs in a trusted local report. Turn off **Show original messages** before screen sharing and review any screenshot or summary PNG before posting.

## 私下报告安全问题

如果怀疑发生数据泄露或发现其他安全问题，请在本仓库的 **Security** 页面选择 **Report a vulnerability**。若没有该按钮，请新建公开 Issue，标题只写「请求私下联系安全维护者」，清空模板正文。等获得私下联系渠道后再提供详情。

私下报告时，请说明受影响的版本或提交、操作系统、Node.js 或浏览器版本、预期行为、实际影响，以及使用虚构数据复现问题的最少步骤。可以从上面的内置演示命令开始。

即使私下沟通，也请勿发送真实日志、对话原文、凭据或私人报告。请用虚构示例替代真实路径、文件名和会话 ID。若凭据已经泄露，请尽快撤销或轮换。

## 分享前检查

默认报告可能暴露时间、模型和使用习惯，使用 `--short-paths` 生成的 HTML 还可能包含文件名。请妥善保管这些文件。只在可信的本地报告中选择日志。共享屏幕前关闭「显示对话原文」，发布前检查截图或汇总 PNG。
