# 测量与改进

本指南的一切浓缩为一条命令：

```bash
npx harness-score
```

扫描器遍历你的仓库（仅读取文件系统 — 无 LLM、无网络、无遥测），对任意 AI 工具运行 36 项确定性检查，报告成熟度等级及距下一级的精确差距：

```
  harness-score v1.0.0  /work/my-app

  Maturity: L2 · Guided   Score: 66/108 (61%)
  Detected: Cursor / Grok Build, Claude Code

  Context & Guides     ████████████████░░░░  80%
  Skills & Commands    █████████████░░░░░░░  67%
  Hooks & Guardrails   ░░░░░░░░░░░░░░░░░░░░   0%
  ...

  To reach L3: sensors ≥ 60%; ci ≥ 50%
```

> **多工具：** 扫描器通过 OR 语义识别 Cursor、Claude Code、Windsurf、Cline、Continue 等工具的 harness 产物 — 配置任一工具即计入 Harness Score。详见 [多 harness 支持](./multi-harness)。

## 安装

```bash
npx harness-score                                       # no install
npm install -g harness-score                            # global binary
npm install --save-dev harness-score                    # pinned devDependency
```

亦镜像于 [GitHub Packages](https://github.com/paladini/harness-score/pkgs/npm/harness-score)
（`@paladini/harness-score`）与 [JSR](https://jsr.io/@paladini/harness-score)，
供 Deno/Bun 项目使用。

## 作为库使用

CLI 是完整类型化编程 API 的薄包装 — 适用于自定义仪表盘、机器人，或任何需要原始 `Report` 而非解析终端输出的工具：

```ts
import { score } from 'harness-score';

const report = score('/path/to/repo');
console.log(report.level.name, report.score.percent, report.dimensions);
// With global scopes: score(path, { scopeFlags: ['user'] })
console.log(report.effective.level.index);
```

`Report`、`Check`、`CheckResult`、`DimensionScore`、`LevelInfo`、`ScoreSnapshot` 及所有其他类型均以 TypeScript 声明导出 — 通过显式 `"types"` 字段解析，编辑器与 `tsc` 无需额外配置即可识别。更低层构建块同样导出，供 `score()` 未直接覆盖的场景使用：

```ts
import { score, computeDiff, renderMarkdown } from 'harness-score';

const report = score('/path/to/repo');
const markdown = renderMarkdown(report);          // same renderer the CLI's --md uses
```

## 扫描配置 {#scan-configuration}

默认情况下，扫描器仅测量**仓库成熟度** — 随代码一起流转、在 CI 中可复现的 harness。可选包含用户级或共享 harness 树以得到 **effective** 分数（开发者笔记本上 agent 可能看到的内容）。

```json
{
  "scopes": { "user": false, "system": false },
  "extraRoots": [{ "id": "team-shared", "path": "../shared-harness" }],
  "gate": "maturity"
}
```

保存为扫描根目录的 `.harness-score.json`，或传递 `--config <file>`。完整键参考：[指标与代码 — 配置](./metrics-and-codes#configuration-file-harness-scorejson)。

```bash
harness-score --scope user              # repo + ~/.cursor, ~/.claude, …
harness-score --scope user,system
harness-score --gate effective --min-level 2   # gate on effective score
```

终端报告显示 **Maturity**（repo）与 **Effective**（当两者不同时）。CI 应保持 `gate: maturity`，除非你刻意在带有用户 harness 的自托管 runner 上运行。

## CLI 参考

```bash
harness-score [path]              # human report (default: current directory)
harness-score --json              # full report as JSON
harness-score --md report.md      # markdown report (use "-" for stdout)
harness-score --sarif harness.sarif   # SARIF 2.1.0 for Code Scanning; findings sit on AGENTS.md (or CLAUDE.md, README.md…) line 1
harness-score --html report.html  # 单个自包含 HTML 页面：可离线打开，无脚本，便于分享。单个仓库自 1.19.0 起可用（团队模式：1.17.0）
harness-score --junit junit.xml       # JUnit XML for the CI test-report tab (available from 1.18.0)
harness-score --codequality gl-code-quality-report.json   # GitLab Code Quality widget (available from 1.18.0)
harness-score --badge badge.svg   # SVG pill: harness + detected level (L0–L4)
harness-score --min-level 3       # exit 1 if below L3 — the CI gate (uses gate mode)
harness-score --diff base.json    # compare maturity against a previous --json report
harness-score --config .harness-score.json
harness-score --scope user        # include user-level harness in effective score
harness-score --gate maturity     # or effective — which score --min-level uses
harness-score --repos ~/work      # 团队模式：扫描 ~/work 下的每个 Git 仓库
```

### 扫描多个仓库 {#team-mode}

传入多个路径，或使用 `--repos <dir>` 扫描某个文件夹下直接包含的每个 Git 仓库。
每个仓库的扫描方式与单次运行完全相同；输出会额外给出整个团队的汇总：级别分布、
平均分、各工具在哪些仓库中配置，以及在最多仓库中重复失败的检查项（覆盖面最广的修复）。

```bash
harness-score --repos ~/work                  # ~/work 下的每个 Git 仓库
harness-score ./api ./web ./mobile            # 显式列表
harness-score --repos ~/work --md team.md     # Markdown 团队报告
harness-score --repos ~/work --json           # 汇总 JSON
harness-score --repos ~/work --min-level 2    # 任一仓库低于 L2 时以 1 退出
harness-score --repos ~/work --diff last-month.json   # 自上次保存的运行以来发生了什么变化
```

每个仓库保留自己的 `.harness-score.json`，也可以在其中声明为[仅报告](#report-only)。`--badge` 只描述单个仓库，
在团队模式下不可用。不完整的扫描会列出，但不计入汇总，且运行以 2 退出。

要查看团队的变化，先用 `--json > last-month.json` 保存一次运行，之后把该文件传给 `--diff`。
报告会列出哪些仓库进步或退步（以及新失败或已修复的检查项）、级别分布如何变化，
以及哪些修复现在覆盖更多或更少的仓库。仓库按文件夹名称匹配；新增或移除的仓库会单独列出。
如果两次运行使用了不同版本的 `harness-score`，报告会提示部分变化可能来自评分模型，而不是你的仓库。


**保留历史记录。** 加上 `--history <dir>`，每次运行都会保存 `<dir>/YYYY-MM-DD.json`
（属于你自己的普通文件；同一天再次运行会替换当天的文件）。下一次运行会自动与最近的更早快照比较，
因此每周的 CI 任务无需额外参数就能告诉你"相比上周发生了什么变化"。可以把该文件夹提交到仓库，或作为 CI 产物保存。快照包含仓库路径，提交到公开仓库前请三思。无法读取或比较的快照（损坏、来自旧版本或使用了其他 gate）会带警告被跳过，运行仍会保存今天的快照。

**按团队分组仓库。** `--teams teams.json` 读取
`{"teams": {"Payments": ["api", "ledger"], "Web": ["site", "app"]}}`（使用文件夹名称），
并为每个团队补充平均分、最低级别和级别分布。未出现在任何团队中的仓库归入 "Unassigned"；未被扫描的名称会被标出。 团队列表也可以写成 `[{"name": "Payments", "repos": ["api"]}]`，以便精确控制团队顺序（JSON 对象总会把 `2024` 这类数字名称排在最前）。

**一个可分享的页面。** `--html report.html` 生成单个自包含页面：级别分布、各团队、相对基线的变化、
惠及最多仓库的修复，以及（配合 `--history`）平均分随时间的趋势。页面不含脚本，也不加载任何网络资源，
可以直接发邮件、附到工单或离线打开。

```bash
harness-score --repos ~/work --teams teams.json --history ./harness-history --html report.html
```

### 扫描整个 GitHub 组织 {#org-mode}

::: warning 自 2.0.0 起可用
`--org`、`--include-archived`、`--include-forks`、`--org-cache` 和 `--org-concurrency` 自 2.0.0 起提供。
:::

`harness-score --org acme` 无需克隆，即可为 GitHub 组织（或用户）的每个仓库打分，
并输出与 `--repos` 相同的团队报告：等级分布、平均分，以及惠及面最广的修复。
`--json`、`--md`、`--html`、`--teams`、`--history`、`--diff` 和 `--min-level` 均可使用，
得分与对同一提交做本地扫描的结果一致。

```bash
export GITHUB_TOKEN=...                       # 或：gh auth login
harness-score --org acme                      # 令牌可见的公开和私有仓库
harness-score --org acme --html report.html --history ./harness-history
harness-score --org acme --org-cache ./.org-cache   # 可续跑：中断的运行会从中断处继续
```

**这是扫描器唯一会使用网络的地方**，且仅在传入 `--org` 时；其他运行保持离线，网络代码甚至不会被加载。
令牌只会发送到 `api.github.com` 和 `raw.githubusercontent.com`，扫描器只读取仓库列表、
每个文件树，以及检查所需的那些文件。令牌来自 `GITHUB_TOKEN`、`GH_TOKEN` 或已有的
`gh auth login`；绝不接受命令行参数，也不会被打印或保存。没有令牌时只能访问公开仓库，
且受 GitHub 每小时 60 次请求的限制。

- **扫描哪些仓库。** 默认跳过已归档仓库和 fork；用 `--include-archived` 或
  `--include-forks` 把它们算进来。空仓库同样会被跳过。
- **速率限制。** 较短的等待会自动完成。当 GitHub 要求长时间等待时，运行会停止，
  列出未扫描的仓库并以退出码 2 结束；配合 `--org-cache <dir>`（每个仓库一个 JSON，以提交为键），
  再次运行同一命令即可从中断处继续，未变化的提交直接取自缓存。
- **大型组织。** `--org-concurrency <n>`（默认 4，最大 16）设置并行打分的仓库数。
  大到 GitHub 无法一次列出，或需要读取超过 1,500 个文件的仓库，会被报告为未扫描
  （请在本地打分），且运行以退出码 2 结束。
- **限制。** `--config`、`--scope`、`--references` 和 `--conflicts` 读取本地文件，
  不能与 `--org` 一起使用；各仓库自己的 `.harness-score.json` 会被遵守，用户级 harness 文件绝不会被读取。

- **部分运行会明确提示。** 只要有已选仓库缺失，`--org --json` 会输出 `org-report` 文档，含 `scanComplete` 和 `coverage`（含 
  `failed`、`notScanned` 以及带原因的跳过仓库），终端、Markdown 和 HTML 报告开头会写
  "INCOMPLETE: N of M repositories"，避免不完整的报告被当成完整报告。
- **缓存含私有数据。** `--org-cache` 会把每个仓库的报告（路径和证据行，私有仓库也一样）
  保存为仅所有者可读的文件，绝不保存令牌。请勿把它放进会提交的仓库。仅当提交、扫描器构建
  和设置都相同时才复用缓存条目。没有缓存时，每个仓库需要两到三次请求（无令牌时每小时 60 次）。 不再需要时请删除该文件夹（`rm -r <dir>`）。
- **各仓库自己的配置。** 与本地扫描一样，会遵守每个仓库自己的 `.harness-score.json`（包括 `reportOnly`）。
- **随时间查看。** `--html`、`--history` 和 `--diff` 的用法与团队模式相同。若某次运行漏掉了仓库，则不会保存历史快照（否则下次对比会把它们当作已移除），其 diff 带有 `scanComplete: false` 和 `coverage`。`--org-group-by topics` 按 GitHub 主题分组；要自定义分组请用 `--teams <文件>`（二者不能同时使用）。

### 随时间跟踪分数 {#diff-mode}

`--diff <file>` 将当前扫描与较早一次 `--json` 运行保存的基线报告对比 — 等级与分数的增量、各维度变动，以及具体哪些检查项发生了变化：

```bash
harness-score --json > baseline.json   # save today's report
# ...later, after changes...
harness-score --diff baseline.json     # see what moved
```

```
  Compared to baseline:
    Level: L2 · Guided → L3 · Sensing (+1)
    Score: 61/108 (56%) → 84/108 (78%) (+22pp)
    Sensors & Feedback   20% → 90% (+70pp)
    Newly passing: SNS-01, SNS-02, SNS-04, CI-01, CI-02
```

`--diff` 可与 `--json`（向 payload 添加 `current`/`baseline`/`diff`）及 `--md`（添加「Compared to baseline」章节）配合使用 — GitHub Action 借此在 PR 上评论「harness 分数从 L2 升到 L3」。

## 生成缺失的文件 {#init}

```bash
npx harness-score init            # 预览：文件、依据、前后等级
npx harness-score init --write    # 创建尚不存在的文件
npx harness-score init --force    # 同时覆盖已有文件（需显式指定，绝非默认）
```

`init` 把评分变成修复。它从仓库中读取事实（`package.json` 的 scripts 与 lockfile、`pyproject.toml`、`go.mod`、`Cargo.toml`、`Makefile` 目标、linter 配置、顶层目录、CI 工作流名称），并写出包含真实命令的 `AGENTS.md`，以及 `.claude/settings.json`：对 force push 的 deny 规则（存在 `.git` 时）、对读取 `.env` 的 deny 规则（存在此类文件时），以及每次编辑后运行检测到的格式化器或 linter 的反馈 hook。

如果仓库已有 `CLAUDE.md`、`.claude/CLAUDE.md` 或 `GEMINI.md`，`init` 不会再写一份指令：它会写一个只指向该文件的 `AGENTS.md`，让读取 `AGENTS.md` 的工具看到同样的内容，指令只有一个来源。评分会按指针所指向的文件来判断它。

对于仓库已在使用的工具，`init` 会写入该工具自己的文件：存在 `.cursor/` 或 `.cursorrules` 时写入带 lint 反馈 hook 的 `.cursor/hooks.json`；存在 `.codex/` 时写入带 force push `forbidden` 规则的 `.codex/rules/default.rules`。看不到任何工具时默认使用 Claude Code。Cursor 的门禁需要脚本，因此不会凭空编造。

Gemini CLI（`GEMINI.md` 或 `.gemini/`）会得到带 `AfterTool` lint hook 的 `.gemini/settings.json`，GitHub Copilot（`.github/copilot-instructions.md` 或 `.github/hooks/`）会得到带 `postToolUse` lint hook 的 `.github/hooks/lint-after-edit.json`。只有快速的 linter（eslint、ruff、rubocop、composer lint）会在每次编辑后运行；依赖编译的（如 clippy、golangci-lint）留在 `AGENTS.md` 清单中。Kiro 暂不写入，因为其 hook 格式尚未确认。

它是确定性的（无 LLM、无网络）且保守：没有真实内容可写的文件不会生成，没有检测到事实的小节会被省略而不是凑数，预览会显示基于将写入文件计算的前后评分。无法从仓库读取的内容（架构、不可妥协的规则、限定范围的规则、skills）会列为仍需人工处理。未加 `--force` 时绝不覆盖已有文件，写入时也绝不跟随符号链接。若要扫描名为 `init` 的目录，请使用 `./init`。

## Cursor 插件 {#the-cursor-plugin}

从 [本仓库的插件目录](https://github.com/paladini/harness-score/tree/main/plugins/cursor) 安装 **Harness Score**
（Cursor Marketplace 上架申请已提交、待审核 — 上线后此链接将移至该处），你将获得：

- **`/harness-audit`** — 在打开的工作区运行扫描器，让智能体展示报告及主要修复建议。
- **`harness-engineering` skill** — 当你说「修一下」或「改进我的 harness」时，智能体知道如何按本指南的方案编写缺失产物。

分析本身始终是确定性 CLI；模型只负责展示结果，并按你的要求应用修复。

## CI 门禁 {#ci-gate}

Harness 会静默退化 — 有人在清理时删掉 `hooks.json`，规则文件任其腐烂。在 CI 中锁定等级：

```yaml
- name: Harness gate
  run: npx -y harness-score --min-level 3
```

或使用打包 action，同时生成徽章：

```yaml
- uses: paladini/harness-score@v1
  with:
    min-level: '3'
    badge: 'harness-badge.svg'
```

### 仅报告的仓库 {#report-only}

遗留仓库的等级可能低于你对新服务的最低要求。如果想让它留在报告里、又不让 CI
失败，请在该仓库自己的 `.harness-score.json` 中声明：

```json
{ "reportOnly": true }
```

该仓库仍会被扫描、评分、列出，并计入团队平均值。唯一的变化是：即使等级低于
`--min-level`，它也不会再导致运行失败。终端、Markdown 和 JSON 报告以及 Action
的作业摘要都会说明最低等级未强制执行及其原因。

假设最低等级为 L2，有一个声明了 `reportOnly` 的 L0 遗留仓库和一个新服务：

| 扫描方式 | 新服务为 L1 | 新服务为 L2 |
|---|---|---|
| 团队扫描 | exit 1，仅将新服务列为未达标 | exit 0 |
| 团队扫描加 `--enforce-min-level` | exit 1，两者都列出 | exit 1，列出遗留仓库 |
| 单独扫描遗留仓库 | exit 0 | exit 0 |
| 单独扫描新服务 | exit 1 | exit 0 |

配置无效、用法错误或 gate 所选扫描不完整时，仍以 2 退出。

```yaml
# 团队扫描：遗留仓库照常列出，新服务必须达到 L2
- run: npx -y harness-score@1.17.0 --repos ./checkouts --min-level 2 --md team.md

# 或者在每个仓库中使用 Action
- uses: paladini/harness-score@v1
  with:
    min-level: '2'
    # enforce-min-level: 'true'   # 忽略 reportOnly
```

**由谁决定。** 优先级最高的是 `--enforce-min-level`（Action 输入
`enforce-min-level`），其次是 `--config` 指定的文件，最后是仓库自己的文件。显式的
`--config` 会完全取代仓库的文件：其中没有 `reportOnly` 时，对所有被扫描的仓库都强制执行；
有则对所有仓库都不强制。

**治理。** 任何能修改 `.harness-score.json` 的人都可以豁免该仓库，甚至可以在正被检查的
pull request 中这样做。请要求对该文件进行审查（例如使用 `CODEOWNERS`），或在 pull request
无法修改的 workflow 中设置 `--enforce-min-level`。

**升级顺序。** `reportOnly` 需要 harness-score 1.17.0 或更高版本。旧版本会拒绝未知键并以 2
退出，因此请先升级所有扫描该仓库的 CLI 和 Action 固定版本，再提交这个键。如果旧版 Action
通过 `version` 运行新版 CLI，它会忽略该声明，继续强制执行最低等级。
`enforce-min-level: 'true'` 同样需要 1.17.0 或更高版本。

### 公司策略与豁免 {#policies-and-waivers}

_自 1.20.0 起可用。_旧版本会把 `policy`、`waivers` 和 `--policy` 当作未知项而拒绝。

公司可以设定自己的标准并记录有理由的例外，而不改变分数。这由两部分组成。

**共享策略**是一个本地 JSON 文件，可被多个仓库复用：

```json
{
  "name": "Acme engineering baseline",
  "require": ["CTX-01", "HKS-03", "CI-02"],
  "minLevel": 2,
  "maxWaiverDays": 90,
  "noWaiver": ["HKS-03"],
  "allowRepoWaivers": false,
  "approvedWaivers": []
}
```

用 `--policy ../policies/acme.json` 应用。仓库也可以在自己的 `.harness-score.json` 中写 `"policy": "policies/acme.json"`，但该路径必须位于仓库内部（指向仓库外的符号链接会被拒绝），因为该文件由能编辑仓库的人控制。该文件只从磁盘读取：harness-score 从不下载它，除非传入 `--verify`，从不运行被扫描仓库中的代码，也从不在错误中打印策略文件的内容。

**豁免（`waivers`）**写在仓库的 `.harness-score.json` 中。每条必须包含 check、原因、负责人和到期日期：

```json
{
  "waivers": [
    {
      "check": "HKS-03",
      "reason": "Vendor sandbox blocks hooks until the migration ends",
      "owner": "platform-team",
      "expires": "2027-03-31"
    }
  ]
}
```

各部分的作用：

- `require` 列出每个仓库都必须通过的 check。未通过的必需 check 属于策略违规，运行以退出码 1 结束。
- 豁免在 `expires` 当天（含）之前免除一个未通过的必需 check。过了这一天违规会重新出现，因此例外不会无限期存在。
- `maxWaiverDays` 拒绝到期日过远的豁免。`noWaiver` 列出任何人都不能豁免的 check。`HYG-03`、`HYG-04` 和 `HYG-06`（凭据泄露）永远不能被豁免。
- 在 `rules` 中把必需 check 设为 `off` 是违规，而不是豁免。
- `minLevel` 是仓库必须真正达到的等级。
- `allowRepoWaivers: false` 让策略忽略写在仓库自身配置中的豁免（显示为 `rejected`）。只有策略自己的 `approvedWaivers`（字段与豁免相同，适用于所有使用该策略的仓库）有效。当豁免必须由公司而不是被检查的团队批准时使用。
- `noExclude: true` 会让任何设置了 `scan.exclude` 的仓库违反策略。不设置时，如果某个必需 check 本应失败、只因 `scan.exclude` 隐藏了证据才通过，就属于 `required-excluded` 违规（自 1.21.0 起可用）。

**分数从不改变。**豁免只改变策略结论。得分、百分比、等级、各维度和每个 check 的结果都保持测量时的样子，因此不同仓库仍然可以比较。每份报告（终端、Markdown、JSON）都会在 `policy` 块中列出每条豁免的负责人、到期日、原因和状态（`active`、`expired`、`unused` 或 `rejected`）。不再免除任何内容的豁免会被标为 `unused`，以便删除。

**结果取决于日期。**到期按今天的日期（UTC）判断，报告把它记录在 `policy.asOf` 中。若要在任何一天得到相同结果（测试，或查看下个月会有什么到期），请传 `--as-of 2027-04-01`。harness-score 中没有其他地方读取时钟。

```bash
harness-score --policy ../policies/acme.json --min-level 2
harness-score --policy ../policies/acme.json --as-of 2027-04-01   # 到四月前会到期的内容
```

在团队模式（`--repos`）下，每个仓库按自己的豁免判断，所有违规会连同仓库路径一起列在 stderr 上。

**治理。**任何能编辑 `.harness-score.json` 的人都可以添加豁免，包括在正在检查的 pull request 里。每条生效的仓库内豁免都会在 stderr 上打印为 "waiver granted by repo config"，但这不等于批准：评审者必须批准对该文件的修改，最好在 `.harness-score.json` 上设置 `CODEOWNERS`。若要把决定权从仓库手中拿走，请在 pull request 无法编辑的 workflow 中传入 `--policy`，并设置 `"allowRepoWaivers": false`。`reportOnly` 只放宽 `--min-level`；策略违规仍会使运行失败。

在 `--json` 中，`policy` 块（见 [JSON 契约](/reference/json-contract)）把每条豁免和每个违规列为 finding，带有稳定的 `id`（如 `required-failing:HKS-01`）、`severity`、`message`、可直接粘贴的 `fix` 和 `docsUrl`。它是唯一会改变退出码的可选部分，`policy.asOf` 是报告中唯一的日期：判断到期所用的日期，而不是时间戳。

## 展示成熟度 {#show-your-maturity}

Harness Score 提供**两种品牌 SVG 格式**，与扫描器进度条同一视觉语言 — 不依赖 shields.io、无需付费服务、渲染时无需联网：

| 格式 | 文件 | 显示内容 | 最佳用途 |
|---|---|---|---|
| **徽章** | `harness-badge.svg` 或 `badge-l0.svg` … `badge-l4.svg` | `harness` · `L4` | README 行（112×20 胶囊形徽章） |
| **分享卡片** | `card-l0.svg` … `card-l4.svg` | 带等级名称的完整横幅 | 社交帖、仓库头图（860×240） |

徽章始终**仅显示等级**（`L0`–`L4`）。等级名称
（Unharnessed、Guided…）出现在分享卡片与扫描器输出中。

无论 CI 重新生成还是固定静态文件，胶囊形徽章外观相同 — 只是接入方式不同。

### 徽章 — 自动更新（推荐）

`harness-score --badge` 为扫描器检测到的等级写入 SVG。
在 CI 中配置一次；README 中的图片会随 harness 改进自动更新。

```yaml
# .github/workflows/harness.yml
name: Harness Score
on: { push: { branches: [main] } }
permissions: { contents: write }
jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: paladini/harness-score@v1
        with: { badge: 'harness-badge.svg' }
      - uses: JamesIves/github-pages-deploy-action@v4
        with: { branch: badges, folder: ., clean: false }
```

在 README 中引用已发布文件 — 完整复制粘贴方案见
[嵌入片段](#embed-snippets)：

```md
<img alt="Harness Score" src="https://raw.githubusercontent.com/<you>/<repo>/badges/harness-badge.svg" height="20">
```

在 `<img>` 上设置 `height="20"`，使胶囊形徽章与同行的 npm/CI shields 对齐
（112×20 SVG；仅显示等级 — 分数百分比留在 CLI 报告中）。

本仓库自举示例（本指南在 GitHub Pages 上的实时徽章）：

<div class="hs-visual">
  <p class="hs-visual-label">Badge (this repo)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" src="/harness-badge.svg" alt="Harness Score" height="20">
  </div>
</div>

与检测等级匹配的分享卡片发布为
`harness-card.svg`（本仓库当前为 L4）：

<img class="hs-share-card" src="/harness-card.svg" alt="Harness Score L4 · Self-correcting">

### 徽章 — 固定等级

同一胶囊形徽章、静态文件 — 若不想由 CI 重新生成图片，选用 `badge-l0.svg` … `badge-l4.svg`。
Markdown、HTML、iframe、JSX 等用法见 [嵌入片段](#embed-snippets)。

### 分享卡片

用作头图或社交帖时，使用横幅式分享卡片 — 包含等级名称
（`Unharnessed`、`Guided`…）：

| Level | Badge | Share card |
|---|---|---|
| L0 · Unharnessed | [badge-l0.svg](https://paladini.github.io/harness-score/maturity/badge-l0.svg) | [card-l0.svg](https://paladini.github.io/harness-score/maturity/card-l0.svg) |
| L1 · Documented | [badge-l1.svg](https://paladini.github.io/harness-score/maturity/badge-l1.svg) | [card-l1.svg](https://paladini.github.io/harness-score/maturity/card-l1.svg) |
| L2 · Guided | [badge-l2.svg](https://paladini.github.io/harness-score/maturity/badge-l2.svg) | [card-l2.svg](https://paladini.github.io/harness-score/maturity/card-l2.svg) |
| L3 · Sensing | [badge-l3.svg](https://paladini.github.io/harness-score/maturity/badge-l3.svg) | [card-l3.svg](https://paladini.github.io/harness-score/maturity/card-l3.svg) |
| L4 · Self-correcting | [badge-l4.svg](https://paladini.github.io/harness-score/maturity/badge-l4.svg) | [card-l4.svg](https://paladini.github.io/harness-score/maturity/card-l4.svg) |

<div class="hs-visual">
  <p class="hs-visual-label">All badge levels (112×20)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" alt="L0" src="/maturity/badge-l0.svg" height="20">
    <img class="hs-badge" alt="L1" src="/maturity/badge-l1.svg" height="20">
    <img class="hs-badge" alt="L2" src="/maturity/badge-l2.svg" height="20">
    <img class="hs-badge" alt="L3" src="/maturity/badge-l3.svg" height="20">
    <img class="hs-badge" alt="L4" src="/maturity/badge-l4.svg" height="20">
  </div>
</div>

<div class="hs-visual">
  <p class="hs-visual-label">Share card example (860×240)</p>
  <img class="hs-share-card" alt="L4 · Self-correcting" src="/maturity/card-l4.svg">
  <p class="hs-visual-detail">从上方表格下载任意等级 — 分享卡片包含等级名称。</p>
</div>

## 嵌入片段 {#embed-snippets}

复制粘贴即可分享的方案。替换占位符：

| 占位符 | 自动更新徽章 | 固定徽章（等级 `{N}`） | 分享卡片 |
|---|---|---|---|
| `{BADGE_URL}` | `https://raw.githubusercontent.com/{owner}/{repo}/badges/harness-badge.svg` | `https://paladini.github.io/harness-score/maturity/badge-l{N}.svg` | — |
| `{CARD_URL}` | — | — | `https://paladini.github.io/harness-score/maturity/card-l{N}.svg` |
| `{LINK}` | 你的仓库或 `https://paladini.github.io/harness-score/` | 同上 | 同上 |

`{N}` 为 `0`–`4`。本仓库的实时徽章（你的 fork 无需 CI）：
`https://raw.githubusercontent.com/paladini/harness-score/main/docs/public/harness-badge.svg`

**徽章尺寸：** 112×20 — 始终设置 `height="20"`（或 `height={20}`），使胶囊形徽章与同行的 shields.io 徽章对齐。

### 徽章 — Markdown

仅图片（GitHub、GitLab、dev.to — 若纯 `![]()` 会被拉伸，请用 HTML）：

```md
<img alt="Harness Score L4" src="{BADGE_URL}" height="20">
```

带链接（可点击）：

```md
[![Harness Score L4]({BADGE_URL})]({LINK})
```

引用式：

```md
[![Harness Score][hs-badge]][hs-link]

[hs-badge]: {BADGE_URL}
[hs-link]: {LINK}
```

### 徽章 — HTML

```html
<img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
```

带链接：

```html
<a href="{LINK}">
  <img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
</a>
```

### 徽章 — iframe

适用于仅允许 iframe、不允许 `<img>` 的 CMS 或 wiki：

```html
<iframe
  src="{BADGE_URL}"
  title="Harness Score L4"
  width="112"
  height="20"
  style="border:0;overflow:hidden"
></iframe>
```

### 徽章 — SVG object / embed

```html
<object data="{BADGE_URL}" type="image/svg+xml" width="112" height="20">
  <a href="{BADGE_URL}">Harness Score L4</a>
</object>
```

```html
<embed src="{BADGE_URL}" type="image/svg+xml" width="112" height="20" />
```

### 徽章 — JSX / React

```jsx
<a href="{LINK}">
  <img
    alt="Harness Score L4"
    src="{BADGE_URL}"
    height={20}
    width={112}
    style={{ verticalAlign: 'middle' }}
  />
</a>
```

### 徽章 — AsciiDoc

```asciidoc
image:{BADGE_URL}[Harness Score L4,link={LINK},height=20]
```

### 徽章 — BBCode（论坛）

```text
[url={LINK}][img]{BADGE_URL}[/img][/url]
```

### 徽章 — 直接 URL

粘贴到聊天、Notion 图片块、Slack、Discord，或任何接受原始图片 URL 的工具：

```text
{BADGE_URL}
```

### 分享卡片 — Markdown / HTML

用于 README 头图、博客或社交预览的横幅（`{N}` = `0`–`4`）：

```md
[![Harness Score L4 · Self-correcting]({CARD_URL})]({LINK})
```

```html
<a href="{LINK}">
  <img
    alt="Harness Score L4 · Self-correcting"
    src="{CARD_URL}"
    width="560"
    style="max-width:100%;height:auto;border-radius:8px"
  />
</a>
```

### 分享卡片 — iframe

```html
<iframe
  src="{CARD_URL}"
  title="Harness Score L4 · Self-correcting"
  width="560"
  height="157"
  style="border:0;max-width:100%"
></iframe>
```

### 分享卡片 — 直接 URL

```text
{CARD_URL}
```

### 完整示例（固定 L3 徽章）

```md
<a href="https://paladini.github.io/harness-score/">
  <img alt="Harness Score L3" src="https://paladini.github.io/harness-score/maturity/badge-l3.svg" height="20">
</a>
```

```html
<iframe
  src="https://paladini.github.io/harness-score/maturity/badge-l3.svg"
  title="Harness Score L3"
  width="112"
  height="20"
  style="border:0"
></iframe>
```

> **shields.io 爱好者？** 你的 Action 也可以写入一个小 JSON 文件，并指向
> [shields endpoint](https://shields.io/badges/endpoint-badge)
> （`{ "schemaVersion": 1, "label": "harness", "message": "L3", "color": "brightgreen" }`）。
> 上方的品牌 SVG 自包含，无需第三方。

## 检查目录 {#the-check-catalog}

扫描器运行的每一项检查及其修复方案。检查 ID 稳定；CLI 将每项失败链接到此条目。

### Context & Guides (20 pts)

#### CTX-01 · Agent context file present — 4 pts {#ctx-01}
存在项目 guide：根目录 `AGENTS.md`、`AGENT.md`、`AGENTS.local.md`、`CLAUDE.md` 或 `GEMINI.md`，或 Claude Code
在 `.claude/CLAUDE.md` / `.claude/AGENTS.md` 的 session-start 说明（非 scoped rules），或 JetBrains Junie 旧版的 `.junie/guidelines.md`。Junie 的 `.junie/AGENTS.md` 作为嵌套 `AGENTS.md` 规则计入 CTX-03..06，与 Junie 成为受支持工具之前相同。
**修复：** 创建 `AGENTS.md`，回答：项目是什么、如何构建与测试、有哪些约定、哪些地方绝对不能动。方案见
[第 3 章](./guides-feedforward#writing-an-agents-md-that-works)。

#### CTX-02 · Context file is substantive — 3 pts {#ctx-02}
≥20 行有意义的内容且 ≥2 个标题 — 占位内容不得分。
只计入真正的 Markdown 标题：`#` 标题和 setext 标题（下一行用 `===` 或 `---` 标出的行）。代码块、HTML 注释或 frontmatter 里的 `#` 行不算。
**修复：** 涵盖目录结构、构建与测试命令、约定、禁止区域。
优先写命令而非描述；指向 rules 而非粘贴全文。

#### CTX-03 · Scoped rules in use — 4 pts {#ctx-03}
任意受支持工具至少有一条 scoped rule 文件（如 `.cursor/rules/*.mdc`、
`.windsurf/rules/*.md`、`.clinerules/*.md`、`.cline/rules/*.md`、`.devin/rules/*.md`、`.continue/rules/*.md`、
`.github/copilot-instructions.md`、`.github/instructions/*.instructions.md`、`.rules`、`.agents/rules/*`、`.claude/rules/**/*.md`、`.junie/rules/*.md`、`.kilo/rules/*.md`、`.kiro/steering/*.md`、`.grok/rules/*.md`）。代码子目录中的嵌套 context
文件（根目录以下、且非 `.claude/CLAUDE.md` 或 `.claude/AGENTS.md` 的 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`）同样计入 — 在 Claude
Code、Codex 等工具中，它们相当于目录级 rules。
**修复：** 先写一条简短的 always-on rule 承载不可妥协的底线，
再按区域添加 path-scoped rules（或按子树添加嵌套 context 文件）。

#### CTX-04 · Rules have valid frontmatter — 3 pts {#ctx-04}
每条 rule 都声明激活元数据（`description`、`globs`/`trigger`/`paths`/`applyTo`，或 `alwaysApply`）。
工具无需元数据即自动加载的 rules — `.continue/rules/*`、`.cline/rules/*`、`.clinerules/*`、`.rules`、`.github/copilot-instructions.md`、`.junie/rules/*`、`.kilo/rules/*`、`.kiro/steering/*`、`.grok/rules/*`、`.claude/rules/*`（仅可选 `paths`）与嵌套
context 文件 — 按设计即通过。
**修复：** 添加 frontmatter 块；没有它，智能体无法判断 rule 何时生效。

#### CTX-05 · Rules are scoped — 2 pts {#ctx-05}
并非每条 rule 都是全局 always-on。嵌套 context 文件视为 scoped —
仅作用于其所在子树。Claude Code 的 `.claude/rules/*.md` 若无 `paths` frontmatter 则为 always-on；仅保留一条无 `paths` 的 rule，或使用 `paths:` 限定范围。
**修复：** 将 rules 限定到路径（`globs:`、`trigger:` glob、`paths:`、`applyTo:`、Kiro `inclusion: fileMatch`），
仅在相关时加载 — 每条 always-on rule 都会占用每次请求的 context。

#### CTX-06 · No bloated rules — 2 pts {#ctx-06}
单条 rule 不超过 500 行。
**修复：** 按关注点拆分，或将流程性内容移入 skill。

#### CTX-07 · README present — 1 pt {#ctx-07}
**修复：** 添加 README.md；它是人类的首要导向文档，也是智能体的后备参考。

#### CTX-08 · No legacy .cursorrules — 1 pt {#ctx-08}
已弃用的单文件格式不存在（或另有现代 scoped rules）。
**修复：** 将 `.cursorrules` 内容迁移到对应工具的 scoped rules。

### Skills & Commands (17 pts)

#### SKL-01 · At least one skill — 4 pts {#skl-01}
`.cursor/skills/<name>/`、`.claude/skills/<name>/`、`.commandcode/skills/**/`、`.agents/skills/<name>/`、`.cline/skills/<name>/`、`.clinerules/skills/<name>/`、`.devin/skills/<name>/`、`.junie/skills/<name>/`、`.kilo/skills/<name>/`、`.kiro/skills/<name>/`、`.grok/skills/<name>/`、`.gemini/skills/<name>/`、`.github/skills/<name>/` 或 `.opencode/skills/<name>/` 下存在 `SKILL.md`；或当扫描根为 Claude Code / Cursor plugin 仓库时，在默认 plugin `skills/<name>/` 下（扫描根存在 `.claude-plugin/plugin.json` 或 `.cursor-plugin/plugin.json`）。
**修复：** 将最常重复的流程（部署、发布、迁移）
封装为 skill — [第 3 章](./guides-feedforward#skills-the-procedural-layer)。

#### SKL-02 · Skills declare name and description — 3 pts {#skl-02}
每条 skill 的 frontmatter 含 `name:` 与 `description:`。
**修复：** 智能体仅凭这两个字段决定是否加载 skill；
缺少它们，skill 等于不可见。

#### SKL-03 · Explicit workflows/commands defined — 3 pts {#skl-03}
存在 command 或 workflow 文件（`.cursor/commands/`、`.windsurf/workflows/`、
`.claude/commands/`、`.commandcode/commands/**/*.md`、`.continue/prompts/`、`.zed/commands/`、`.agents/workflows/`、`.github/prompts/`、`.opencode/commands/`、`.devin/workflows/`、`.cline/workflows/`、`.clinerules/workflows/`、`.gemini/commands/`、`.junie/commands/`、`.kilo/commands/`、`.kiro/workflows/`，或扫描根下的 plugin `commands/`）。
**修复：** 将你有意触发的 workflow（`/review`、`/release`）
编码为 command/workflow 文件。

#### SKL-04 · Skill descriptions are trigger-worthy — 2 pts {#skl-04}
description ≥40 字符。
**修复：** 将 description 写成触发条件 — 「当用户要求部署或发布时使用；涵盖打 tag、流水线、回滚、冒烟测试。」

#### AGT-01 · Custom subagent defined — 3 pts {#agt-01}
`.cursor/agents/`、`.claude/agents/`、`.opencode/agents/`、`.devin/agents/`、`.codex/agents/*.toml`、`.gemini/agents/`、`.junie/agents/`、`.kilo/agents/`、`.kiro/agents/` 或扫描根下的 plugin `agents/` 下存在可委派 subagent 文件。Copilot custom agents 可用于识别工具，但不计为 subagents。
**修复：** 为主智能体应委派的任务（规划、审查、发布）封装专用 subagent — 见
[Subagents](./cursor-harness-surface#subagents-purpose-built-delegates)
（第 2 章）。

#### AGT-02 · Subagents declare name and description — 2 pts {#agt-02}
每条 subagent 定义都含 `name` 与 `description`：Markdown agent 写在 frontmatter 中，Codex `.codex/agents/*.toml` agent 写为顶层键。
**修复：** 父智能体仅凭这两个字段决定是否委派；
缺少它们，subagent 永远不会被调用。

### Hooks & Guardrails (14 pts)

Harness 工件既可从仓库根目录按规范路径识别，也可在工具目录本身作为扫描根目录时识别。
例如，扫描 `.claude` 时，物理路径 `settings.json`、`hooks/`、`skills/` 和 `agents/`
会被识别为对应的 `.claude/...` 路径；扫描 `.devin` 时，同样识别 `hooks.v1.json`、
`config.json`（`hooks` 键）、`hooks/` 和 `skills/`。扫描 plugin 仓库根（扫描根存在
`.claude-plugin/plugin.json` 或 `.cursor-plugin/plugin.json`）时，默认识别 `skills/`、`commands/`、
`agents/` 与 `hooks/hooks.json` 为对应工具的规范路径；树内其他位置的嵌套 plugin manifest 不会启用此别名。其他名称的通用根目录不会应用此规则。证据始终使用
实际读取的物理路径。

**Antigravity、Cline 与 OpenCode。** Antigravity 的 `.agents/hooks.json` 是具名 hook 的映射；
合并每个已启用 hook 的事件，`PreToolUse` 计为 gate（HKS-03），`PostToolUse` 或 `Stop` 计为 feedback
（HKS-04）。`"enabled": false` 的 hook 不注册任何事件。Cline 的 hooks 是 `.cline/hooks/` 或
`.clinerules/hooks/` 中每个事件一个脚本，以事件命名（`PreToolUse`，Windows 上为 `PreToolUse.ps1`）；
`PreToolUse` 是 gate，`PostToolUse` 或 `TaskComplete` 是 feedback，文件夹中的其他文件会被忽略。不检查可执行位。
`.opencode/plugins/*.{ts,js}` 中的 OpenCode 插件是代码：它们用于识别 OpenCode，但不计入本维度。

#### HKS-01 · Hooks configuration present and valid JSON — 4 pts {#hks-01}
`.cursor/hooks.json`、`.claude/settings.json`（`hooks` 键）、`.commandcode/settings.json`（`hooks` 键）、`.github/hooks/*.json`、`.gemini/settings.json`（`hooks` 键）、`.agents/hooks.json`（Antigravity）、`.kiro/hooks/*.json`、`.cline/hooks/<Event>` / `.clinerules/hooks/<Event>`、`.codex/hooks.json` 或 `.codex/config.toml` 中的 `[[hooks.*]]`、扫描根下的 plugin `hooks/hooks.json`、`.devin/hooks.v1.json`（独立
event 映射）或 `.devin/config.json`（`hooks` 键）存在且可解析为 JSON。当存在多个配置时，优先选择有效且非空的配置；再依次按原生根目录深度、gate 与 feedback 覆盖（gate 权重高于 feedback）、hook 脚本是否存在、事件数量
和路径字典序进行确定性选择。gitignore 的 `.devin/config.local.json` 不会被扫描。
**修复：** 创建 hooks 配置，并按
[第 5 章](./guardrails-and-safety#gate-hooks) 的方案逐步扩展。

#### HKS-02 · Hook events and handlers are structurally valid — 2 pts {#hks-02}
事件映射非空，每个事件都包含有效 handler，并且包含供应商要求的元数据，例如 Cursor 的
`version`。Claude Code handler 可使用 `command`、`http`、`mcp_tool`、`prompt` 或
`agent`；每种类型都必须提供必填字段。目录包含 Claude Code 文档中的全部 31 个事件：
`SessionStart`、`Setup`、`InstructionsLoaded`、`UserPromptSubmit`、`UserPromptExpansion`、
`MessageDisplay`、`PreToolUse`、`PermissionRequest`、`PostToolUse`、`PostToolUseFailure`、
`PostToolBatch`、`PermissionDenied`、`Notification`、`SubagentStart`、`SubagentStop`、
`TaskCreated`、`TaskCompleted`、`Stop`、`StopFailure`、`TeammateIdle`、`ConfigChange`、
`CwdChanged`、`DirectoryAdded`、`FileChanged`、`WorktreeCreate`、`WorktreeRemove`、
`PreCompact`、`PostCompact`、`SessionEnd`、`Elicitation` 和 `ElicitationResult`。Devin 的
独立映射文档列出 `PreToolUse`、`PostToolUse`、`PermissionRequest`、`UserPromptSubmit`、
`Stop`、`PostCompaction`、`SessionStart` 和 `SessionEnd`（无需 `version` 字段）。
**向前兼容：** 未知但结构有效的事件保留分数，并产生 `unknown-hook-event` warning。
空事件或结构错误的事件仍会失败。

#### HKS-03 · Risky operations are gated — 4 pts {#hks-03}
已注册 gate hook（Cursor：`beforeShellExecution`、`beforeMCPExecution`、
`preToolUse` 或 `beforeReadFile`；Claude Code、Codex 或 Devin：`PreToolUse` 或 `PermissionRequest`；Copilot：`preToolUse` 或 `permissionRequest`；Antigravity、Cline：`PreToolUse`；Gemini CLI：`BeforeTool`；Kiro：`PreToolUse` 或 `PermissionRequest`）。
或者一个已提交的声明式 guardrail，由工具直接执行、无需运行仓库代码：`.claude/settings.json` (`permissions.deny`, `permissions.ask` or `sandbox.enabled: true`), `.codex/rules/*.rules` (`prefix_rule` with `decision = "forbidden"` or `"prompt"`), `opencode.json(c)` (`ask`/`deny` permission rules, global or per agent), `.kiro/settings/sandbox.json` (`"enabled": true`)。保存在仓库之外的规则（Kiro `permissions.yaml`、Grok Build 用户级规则）不会被读取。
**修复：** 添加第 5 章的 destructive-command deny gate — 文字 rules 是请求；gate 是事实。

#### HKS-04 · Feedback hook observes output — 2 pts {#hks-04}
已注册 feedback hook（Cursor：`afterFileEdit`、`postToolUse` 等；
Claude Code/Codex：`PostToolUse`；Devin：`PostToolUse` 或 `Stop`；Copilot：`postToolUse`、`postToolUseFailure` 或 `agentStop`；Antigravity：`PostToolUse` 或 `Stop`；Cline：`PostToolUse` 或 `TaskComplete`；Gemini CLI：`AfterTool` 或 `AfterAgent`；Kiro：`PostToolUse`、`PostFileSave`、`Stop` 或 `SubagentStop`）。
**修复：** 编辑时 format-and-lint，让智能体在会话内获得即时反馈。

#### HKS-05 · Hook scripts present — 2 pts {#hks-05}
扫描器检查命令可执行文件、shell 命令和 `args` 条目中发现的仓库本地路径。
它不检查 Git 跟踪状态；未跟踪的文件也可能通过。`node_modules/.bin` 下的路径不检查是否存在。
`${CLAUDE_PROJECT_DIR}/.claude/hooks/check.js` 与 `${DEVIN_PROJECT_DIR}/.devin/hooks/check.py`
等项目前缀规范路径也会解析到原生根目录下的物理 hook 路径。Devin 使用
`os.path.join(os.environ['DEVIN_PROJECT_DIR'], …)` 形式的命令会在不执行 Python 的情况下解析。
不执行命令的有效 handler 没有适用的本地脚本，因此可以通过。
开头的 shell `NAME=value` 赋值和已识别的输出选项（如 `--output`）不会被视为输入脚本。
**修复：** 提交所有引用的本地脚本；任何一个缺失路径都会使 HKS-05 失败。

### Sensors & Feedback (20 pts)

#### SNS-01 · Test runner configured — 6 pts {#sns-01}
存在真实的测试脚本/配置（vitest、jest、pytest、go test、cargo test、rspec/minitest、dotnet test、
文件加载 `node:test` 时的 `node --test`、phpunit.xml、pest.php 等），或在 Composer 中声明的测试包
（`phpunit/phpunit`、`pestphp/pest` 等）。
对于根目录包含 `Cargo.toml` 的 Cargo 项目，`src/**/*.rs` 中由 `#[test]` 标记的
Rust 函数会被视为静态测试证据。它们可以位于 `#[cfg(test)]` 模块中，但单独的
`#[cfg(test)]` 不足以作为证据；注释或字符串字面量中的属性不计入。这并不能
证明 Cargo 会发现或运行测试。
对于 Gradle Kotlin DSL，扫描器识别 `build.gradle.kts` 中显式声明的 JUnit 或 Kotlin Test。
**修复：** 配置 runner 并提供一个明确的入口，在 AGENTS.md 中记录 —
测试是智能体验证自身工作的方式。

#### SNS-02 · Linter configured — 5 pts {#sns-02}
eslint/biome、ruff、golangci-lint、rubocop、phpcs/rector 或等价工具。
在 `build.gradle.kts` 中应用 Checkstyle、ktlint 或 detekt 插件也可通过此检查。
**修复：** 能用 lint rule 表达的约定就不再需要文字说明。

#### SNS-03 · Type checking in place — 4 pts {#sns-03}
tsconfig（理想情况下 `strict: true`）、mypy/pyright/ty、phpstan/psalm，或静态类型语言。
如果根目录的 `settings.gradle.kts` 通过字面量 `include(...)` 声明了某个 Gradle Kotlin 子项目，该子项目中显式应用的 JVM 或 Android 插件也可作为证据。
**修复：** 类型检查器是唯一免费审查每次智能体编辑的传感器 —
[第 4 章](./sensors-feedback#type-checking-the-free-sensor)。

#### SNS-04 · Formatter configured — 3 pts {#sns-04}
prettier/biome/oxfmt、black/ruff-format、gofmt/rustfmt/dotnet format、rubocop、pint 或 php-cs-fixer
（无配置文件时，`composer.json` 中的 `laravel/pint` 也算）。
在 `build.gradle.kts` 中应用 Spotless 插件也可通过此检查。Gradle 传感器检查覆盖根项目以及通过字面量 `include(...)` 声明的子项目，包括用 `projectDir = file("...")` 映射的目录。检查可解析 `gradle/libs.versions.toml` 中的 `libs.plugins` 别名，以及 `testImplementation(...)` 所用的 JUnit 或 Kotlin Test 别名。
**修复：** diff 中的格式噪音会掩盖审查中的真实错误。

#### SNS-05 · Test files exist — 2 pts {#sns-05}
树中至少有一个真实测试文件。
**修复：** 配置了 runner 却没有测试，等于没人挣来的绿灯。

### CI Feedback (14 pts)

#### CI-01 · CI pipeline configured — 4 pts {#ci-01}
Buildkite 的 YAML 流水线也会在任意深度被检测：`buildkite.yml`、`.buildkite/pipeline.yml` 或 `buildkite/pipeline.yml`（也包括 `.yaml` 变体）。

以下也会在任意深度被检测：GitLab CI（`.gitlab-ci.yml` 以及 `.gitlab-ci/` 下的 `include:` 文件）、Azure Pipelines（`azure-pipelines.yml`）、CircleCI（`.circleci/config.yml`）、Jenkins（`Jenkinsfile`）、Bitbucket Pipelines、Semaphore、AppVeyor、Cirrus CI、Codefresh、Travis、Woodpecker/Drone 与 Cloud Build。CI-02 和 CI-03 只读取各平台的命令键，因此使用其中任何一个的仓库与使用 GitHub Actions 的仓库获得相同的 CI 分数。
GitHub Actions workflow（或 GitLab/CircleCI/Jenkins 等价物），也包括
`cloudbuild/` 下的 Google Cloud Build 配置或根目录的 `cloudbuild.yaml`。
Gitea Actions（`.gitea/workflows/`）、Travis CI、Woodpecker 和 Drone 的文件（`.travis.yml`, `.woodpecker/*.yaml`, `.woodpecker.yaml`、`.drone.yml`）同样计入。
检测基于文件系统，会计入扫描根目录下任意深度的文件，因此嵌套工作区项目中的 CI 文件也算。它不会验证 CI 平台是否实际执行该文件。
**修复：** 添加 `.github/workflows/ci.yml`，每次 push 运行传感器。

#### CI-02 · CI runs the tests — 4 pts {#ci-02}
CI 文件中的测试命令，或从它可到达的命令：package 脚本、make 目标或 shell 脚本（两层）、未跳过测试的 Maven 或 Gradle
构建，以及 Julia 和 R 的测试 action。
**修复：** 任何由智能体编写的变更，在未跑测试套件的情况下都不应可合并。

#### CI-03 · CI runs lint/typecheck — 3 pts {#ci-03}
**修复：** 廉价的计算型传感器应随每次 push 运行 — 质量左移。

#### CI-04 · Pre-commit checks installed — 3 pts {#ci-04}
husky/lint-staged、`pre-commit`、`.githooks/pre-commit` 或 lefthook。扫描到的路径中也会识别 pre-commit 配置文件。
**修复：** 提交能获得的最早反馈；在变更进入历史前捕获编辑时 hooks 漏掉的问题。
如果根目录的 Node.js 包含有 `test` 脚本，且运行足够快，报告会建议将其接入 hook，并在能识别时注明包管理器。其他技术栈仍使用通用建议。

### Hygiene & Safety (23 pts)

#### HYG-01 · .gitignore present — 2 pts {#hyg-01}
**修复：** 智能体会提交它看到的内容；让构建产物与本地状态不可见。

#### HYG-02 · .gitignore covers env files — 3 pts {#hyg-02}
.gitignore 中有 `.env` 模式。
**修复：** 添加 `.env` 与 `.env.*`（允许 `!.env.example`）— 最便宜的护栏。

#### HYG-03 · No unprotected .env files — 4 pts {#hyg-03}
树中无未 gitignore 或已被 git 跟踪的真实 env 文件（模板可保留）。已提交的 env 文件即使被 `.gitignore` 匹配也会失败，因为忽略规则不会取消跟踪；无法读取 git index 时，任何 env 文件同样会失败。
**修复：** 移走 secrets（对已提交的 env 文件执行 `git rm --cached`）；保留 `.env.example` 记录所需变量。

#### HYG-04 · MCP config free of credentials — 4 pts {#hyg-04}
MCP 配置（`.cursor/mcp.json`、`.mcp.json`、`.agents/mcp_config.json`、`.continue/mcpServers/`、`.vscode/mcp.json`、`opencode.json[c]`、`.codex/config.toml`、`.gemini/settings.json`、`.junie/mcp/mcp.json`、`kilo.jsonc`、`.kiro/settings/mcp.json`、`.grok/config.toml` 或 Devin MCP config）中无 credential 特征。
**修复：** 使用 `${ENV_VAR}` 插值 — MCP 配置中的内联 key 等于向每个 clone 公开的 secret。

#### HYG-05 · License present — 2 pts {#hyg-05}
仓库根目录存在 `LICENSE`、`LICENSE.md`、`LICENSE.txt` 或 `COPYING`。
`LICENSE-MIT`、`LICENCE`、`UNLICENSE` 等变体同样计入。
**不适用：** 该文件不存在，且根目录 `composer.json` 或 `package.json` 的
`license` 为 `proprietary` 或 `UNLICENSED`（闭源声明）。该 check 同时退出
分数的分子和分母。`"private": true` 与 Cargo 的 `publish = false` 不会触发
这一点。缺少文件且 license 为 `MIT` 等 SPDX id 时仍然失败。
**修复：** 添加 LICENSE；开源使用与插件 marketplace 所需。

#### HYG-06 · No secrets in harness files — 2 pts {#hyg-06}
AGENTS.md、rules 与 hooks 配置中无 token 特征。
**修复：** 这些文件每次会话都会加载进模型上下文 — 其中的 key 按设计会被泄露。

#### HYG-07 · Lockfile committed — 3 pts {#hyg-07}
package-lock.json、uv.lock、Cargo.lock、go.sum、pdm.lock、pylock.toml 或等价 lockfile。
npm-shrinkwrap.json 也计入，但 npm v12 起不再读取它，因此只在 npm 11 及更早版本中锁定安装。
**修复：** 可复现安装意味着传感器在各处测试同一依赖树。

#### HYG-08 · MCP config uses env interpolation for credentials — 3 pts {#hyg-08}
当存在 MCP 配置（`.cursor/mcp.json`、`.mcp.json`、`.agents/mcp_config.json`、Continue YAML、OpenCode JSONC 或 Codex TOML）时，
它必须有效，且任何 credential 形字段（token、key、secret、password 等）
引用环境变量或 secret，而非字面量。各客户端文档中的语法均可：`${VAR}`、`${VAR:-}`、`${env:VAR}`、`${input:id}`、`{env:VAR}`、<code v-pre>${{ secrets.NAME }}</code>，以及 Codex 中命名变量的 `*_env_var` 键和 `env_http_headers` 表。这是 HYG-04 的正面补充。
非空 fallback（如 `${VAR:-value}`）会失败，因为该 fallback 是提交到仓库中的字面量。
**不适用：** 仓库没有 MCP 配置。不使用 MCP 并不是缺少插值配置，因此该 check
同时退出分数的分子和分母。之后添加配置会使该 check 重新适用。
**修复：** 将 secrets 引用为 `"${VAR_NAME}"`，并在 `.env.example` 中记录所需变量。

## 实践改进计划

从典型的 L0 产品仓库出发，每级一轮专注工作：

1. **→ L1（一个下午）。** 写 `AGENTS.md`（CTX-01/02）。即使传感器较弱，也要包含构建/测试
   命令 — 智能体会用到它们。
2. **→ L2（一天）。** 三条 scoped rules + 一个最常重复流程的 skill
   （CTX-03…06、SKL-01/02）。修复卫生项：gitignore、env 文件、
   许可证（HYG-01…05）。
3. **→ L3（若缺传感器则是真功夫）。** 测试 runner + linter +
   严格类型 + 运行三者的 `ci.yml`（SNS-*、CI-01…03）。若已有，
   这一级几乎免费。
4. **→ L4（一个上午）。** 第 5 章的两个 hooks — 一个 gate、一个
   formatter — 与脚本一起提交（HKS-*）、pre-commit（CI-04），
   然后在 CI 中设置 `--min-level 4`，使其永不退化。
