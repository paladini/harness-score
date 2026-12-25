# 从一个仓库到一家公司

::: warning 2.0.0 尚未发布
下文标注为**自 2.0.0 起可用**的部分(`--org`、MCP 服务器)随 2.0.0 发布。其余内容都已在 npm 上。2.0.0 是产品里程碑:不会改变任何现有的分数、flag、退出码或 JSON 字段。
:::

harness-score 最初只是给一个仓库打分的命令。从 1.17 到 2.0,这个命令逐步覆盖了团队、monorepo、整个 GitHub 组织以及编码智能体本身,而分数的计算方式没有改变。本页就是这张地图。

扫描器仍然是原来的样子:本地运行、只读、不用 LLM、无遥测。唯一用到网络的是可选的 `--org`。

## 一个仓库

```bash
npx -y harness-score
```

你会得到一个等级(L0 到 L4)、各维度的得分,以及最值分的修复项。加上 `--html report.html` 可得到一个便于分享的单页报告(1.19.0),用 `harness-score explain CTX-01` 查看某项检查的要求(1.18.0),用 `--json` 获得带有每种文档 JSON Schema 的[稳定契约](/reference/json-contract)(1.18.0)。

## 一个团队

```bash
npx -y harness-score --repos ../api ../web ../mobile --html team.html
```

团队模式(1.14)一次为多个本地仓库打分,显示等级分布和影响面最广的修复项。自 1.19.0 起,它还会为整个团队生成 SARIF、JUnit 和 Code Quality。见[扫描多个仓库](./measure-and-improve#team-mode)。

## 一个 monorepo

```bash
npx -y harness-score --packages
```

自 1.19.0 起可用。每个 workspace 包在仓库分数之外都有自己的分数,并继承它所共享的根目录文件。见[衡量与改进](./measure-and-improve)。

## 一家公司

```bash
npx -y harness-score --policy ../policies/acme.json --min-level 2
```

自 1.20.0 起可用。一个共享的策略文件可以要求所有仓库满足某些检查和最低等级,各仓库则以 waiver 记录有理由的例外,并写明负责人和到期日。waiver 不会改变分数,只影响策略判定。见[公司策略与 waiver](./measure-and-improve#policies-and-waivers)。

```bash
npx -y harness-score --org acme --html report.html --history ./harness-history
```

**自 2.0.0 起可用。** `--org` 无需克隆即可为 GitHub 组织下的所有仓库打分,带可恢复的缓存,并在运行不完整时明确说明。`--history` 保存快照,下次运行即可看出谁有进步。见[扫描整个 GitHub 组织](./measure-and-improve#org-mode)。

## 在你的流水线中

自 1.18.0 起可用。面向 GitHub Code Scanning 的 SARIF,面向 Jenkins、GitLab、Azure Pipelines 和 CircleCI 的 JUnit,GitLab Code Quality,pre-commit 钩子,以及 GitHub Action 的输入项。见 [CI 配方](./ci-recipes)。

## 它真的能运行吗?

```bash
npx -y harness-score --verify
```

自 1.20.0 起可用,默认关闭。普通扫描只检查文件是否存在。`--verify` 还会运行检测到的测试、lint 和类型检查命令,并向你的钩子发送示例事件,然后报告失败项。它会执行仓库中的代码,因此只在你信任的仓库上使用。它从不改变分数。

## 在智能体内部

**自 2.0.0 起可用。** `harness-score mcp` 会启动一个只读的 [MCP 服务器](./mcp-server),让 Claude Code、Cursor、Codex、Copilot、Gemini CLI、Kiro 等 MCP 客户端为自己正在处理的仓库打分,修复最主要的一项,再复查结果。扫描与 CLI 运行的完全相同。

## 没有改变的部分

- 分数。2.0.0 本身不改变任何分数。自 1.17 以来的少数变化(1.21.0:MCP 配置中的明文凭据;1.22.0:不再计入无法失败的 CI 命令)已在各版本说明中以 **Scores:** 标注。
- Flag、退出码和 JSON 字段。没有任何内容被删除或重命名;新字段都是可选的。
- 普通扫描不运行仓库代码、不使用网络、不调用 LLM 的规则。

## 仍未完成的部分

分数越高是否真能预测智能体表现更好,尚未用真人评估验证。人工验证研究已列入计划,完成后会公布。在此之前,请把等级当作结构性检查清单,而不是承诺。
