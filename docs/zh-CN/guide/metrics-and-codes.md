# 指标与代码参考

`harness-score` 报告内容的速查表：分数、scope、等级、维度、check ID、配置键、CLI 标志、Action 输入与 JSON 字段。修复方案见
[第 8 章 — 测量与改进](./measure-and-improve#the-check-catalog)。

## 分数：maturity vs effective {#scores-maturity-vs-effective}

| 代码 | 包含内容 | 用途 |
|---|---|---|
| **maturity** | 仅仓库文件（`scopes: repo`） | 默认 CI gate、badge、`--min-level`、团队官方成熟度 |
| **effective** | 仓库 ∪ 已配置的全局/额外 scope | 本地查看「此机器上 agent 实际可见内容」（启用 user/system harness 时） |

未配置额外 scope 时，`effective` 等于 `maturity`（相同等级、分数与 checks）。报告始终包含两个块以保持 JSON 稳定。

通过配置中的 `gate`、`--gate` 或 Action 的 `gate` 输入（默认 `maturity`）设置 CI 以哪个分数 gate。

## 范围 {#scopes}

| Scope | 含义 | 扫描内容 |
|---|---|---|
| `repo` | 始终开启 | 传给 `harness-score` 的目录（默认 `.`）。当扫描根为 Claude Code / Cursor **plugin 仓库**（根目录存在 `.claude-plugin/plugin.json` 或 `.cursor-plugin/plugin.json`）时，默认 plugin 的 `skills/`、`commands/`、`agents/`、`hooks/hooks.json` 按 `.claude/...` / `.cursor/...` 计分。 |
| `user` | 可选 | allowlisted 用户级路径映射为 repo-relative 形状：`~/.cursor/*`、`~/.claude/*`、来自 `~/.claude/plugins/installed_plugins.json` 的 user-scoped Claude Code plugins、`~/.codeium/windsurf/*`（Windsurf 别名）、`~/Documents/Cline/Rules` → `.clinerules/`、`~/.continue/{rules,prompts}`、`~/.agents/*`、`~/.zed/commands`、`~/.config/opencode/agents` 等。见 [多 harness — 各工具 user scope](./multi-harness#user-scope-by-tool)。**不含：** Copilot 全局（仅 repo）、Continue 在 `config.yaml` 中的内联 rules、仅 UI 的 Cursor User Rules、Cursor 用户 plugin 缓存（v1）。 |
| `system` | 可选 | 保留给已验证的系统级安装（v1 中极少） |
| `extraRoots` | 可选 | 额外目录（相对或绝对），其目录树镜像 harness 布局 — 例如共享团队 harness checkout |

冲突时（相同相对路径），项目文件**优先**于 overlay 路径。

**不扫描：** 仅存在于 IDE UI 的 Cursor User Rules（不在磁盘上）、任意 home 目录遍历，或 evidence 字符串中的 secrets 内容。

## 等级（L0–L4）

官方等级名称适用于 **maturity**，除非你设置 `gate: effective`。

| 等级 | 名称 | 要求（含所有更低等级 +） |
|---|---|---|
| L0 | Unharnessed | — |
| L1 | Documented | context ≥ 40% |
| L2 | Guided | context ≥ 60%；skills ≥ 30% **或** hooks ≥ 30%；hygiene ≥ 50% |
| L3 | Sensing | sensors ≥ 60%；ci ≥ 50% |
| L4 | Self-correcting | hooks ≥ 70%；total ≥ 80% |

完整说明：[成熟度模型](./maturity-model)。

## 维度

| ID | 标题 | 最高分 | 衡量内容 |
|---|---|---|---|
| `context` | Context & Guides | 20 | AGENTS.md、scoped rules、README |
| `skills` | Skills & Commands | 17 | Skills、commands/workflows、subagents |
| `hooks` | Hooks & Guardrails | 14 | Cursor、Claude Code、Copilot、Codex、Devin、Antigravity、Cline、Gemini CLI 与 Kiro 的 hooks 配置 |
| `sensors` | Sensors & Feedback | 20 | 测试、linter、类型、formatter |
| `ci` | CI Feedback | 14 | Pipeline、pre-commit |
| `hygiene` | Hygiene & Safety | 23 | .gitignore、secrets、lockfile、license、MCP 卫生 |

**总计：** 108 分，前提是每个 check 都适用。当某个 check 不适用（`checks[].applicable` 为 `false`）或被设为 `"off"` 时，该次 scan 的 `score.max` 会更低。

## Check 目录

稳定 ID — 链接至 [测量与改进](./measure-and-improve#the-check-catalog) 中的修复方案。

### Context & Guides

| ID | 分 | 精确分析 | 修复 |
|---|---|---|---|
| CTX-01 | 4 | 根目录 `AGENTS.md`、`CLAUDE.md` 或 `GEMINI.md`，或 `.claude/CLAUDE.md` / `.claude/AGENTS.md`，或 Junie 旧版的 `.junie/guidelines.md` | [ctx-01](./measure-and-improve#ctx-01) |
| CTX-02 | 3 | 上下文文件 ≥20 行有意义内容且 ≥2 个 heading | [ctx-02](./measure-and-improve#ctx-02) |
| CTX-03 | 4 | 至少一个 scoped rule 文件（任意支持工具）、`.claude/rules/**/*.md`，或代码子目录中的嵌套上下文文件 | [ctx-03](./measure-and-improve#ctx-03) |
| CTX-04 | 3 | 每条 rule 在 frontmatter 中声明激活元数据 | [ctx-04](./measure-and-improve#ctx-04) |
| CTX-05 | 2 | 并非所有 rule 都是 blanket always-on | [ctx-05](./measure-and-improve#ctx-05) |
| CTX-06 | 2 | 无单个 rule 文件超过 500 行 | [ctx-06](./measure-and-improve#ctx-06) |
| CTX-07 | 1 | 仓库根目录有 `README.md` | [ctx-07](./measure-and-improve#ctx-07) |
| CTX-08 | 1 | 无遗留 `.cursorrules` 且缺少现代 scoped rules | [ctx-08](./measure-and-improve#ctx-08) |

### Skills & Commands

| ID | 分 | 精确分析 | 修复 |
|---|---|---|---|
| SKL-01 | 4 | 在 recognized skills 目录下至少一个 `SKILL.md` | [skl-01](./measure-and-improve#skl-01) |
| SKL-02 | 3 | 每个 skill 的 frontmatter 含 `name:` 与 `description:` | [skl-02](./measure-and-improve#skl-02) |
| SKL-03 | 3 | 任意支持工具存在 command/workflow 文件 | [skl-03](./measure-and-improve#skl-03) |
| SKL-04 | 2 | Skill 描述 ≥40 字符 | [skl-04](./measure-and-improve#skl-04) |
| AGT-01 | 3 | 至少一个 subagent markdown 文件 | [agt-01](./measure-and-improve#agt-01) |
| AGT-02 | 2 | 每个 subagent 有 `name:` 与 `description:` frontmatter | [agt-02](./measure-and-improve#agt-02) |

### Hooks & Guardrails

| ID | 分 | 精确分析 | 修复 |
|---|---|---|---|
| HKS-01 | 4 | 存在任一受支持工具（如 Cursor、Claude Code、Copilot、Codex、Gemini CLI、Kiro）的 hooks 配置且可解析 | [hks-01](./measure-and-improve#hks-01) |
| HKS-02 | 2 | Event 与 typed handler 结构有效；未知但有效的 event 产生 warning | [hks-02](./measure-and-improve#hks-02) |
| HKS-03 | 4 | gate 类 hook 或声明式 deny/ask/sandbox 规则 | [hks-03](./measure-and-improve#hks-03) |
| HKS-04 | 2 | 注册了 feedback 类 hook（post-edit/tool） | [hks-04](./measure-and-improve#hks-04) |
| HKS-05 | 2 | Executable 与 args 中的脚本和输入路径都存在；开头的环境变量赋值和已识别的输出选项除外 | [hks-05](./measure-and-improve#hks-05) |

### Sensors & Feedback

| ID | 分 | 精确分析 | 修复 |
|---|---|---|---|
| SNS-01 | 6 | 配置了 test runner（`package.json` script、pytest、phpunit.xml、pest、go test、Rust `#[test]` 函数、node --test 等） | [sns-01](./measure-and-improve#sns-01) |
| SNS-02 | 5 | 配置了 linter（eslint、biome、ruff、phpcs、rector、golangci-lint 等） | [sns-02](./measure-and-improve#sns-02) |
| SNS-03 | 4 | 配置了 type checking（tsconfig、mypy、pyright、ty、phpstan、psalm 等） | [sns-03](./measure-and-improve#sns-03) |
| SNS-04 | 3 | 配置了 formatter（prettier、oxfmt、black、pint、php-cs-fixer、gofmt 等） | [sns-04](./measure-and-improve#sns-04) |
| SNS-05 | 2 | 目录树中至少存在一个测试文件 | [sns-05](./measure-and-improve#sns-05) |

### CI Feedback

| ID | 分 | 精确分析 | 修复 |
|---|---|---|---|
| CI-01 | 4 | 存在 CI pipeline 文件（GitHub Actions、GitLab CI 等） | [ci-01](./measure-and-improve#ci-01) |
| CI-02 | 4 | CI 执行测试命令（phpunit、pest 等；解析引用的 Composer 脚本；忽略步骤标签） | [ci-02](./measure-and-improve#ci-02) |
| CI-03 | 3 | CI 执行 lint 或 typecheck 命令（phpstan、pint、phpcs 等；解析引用的 Composer 脚本；忽略步骤标签） | [ci-03](./measure-and-improve#ci-03) |
| CI-04 | 3 | 安装了 pre-commit 或 git hook 工具 | [ci-04](./measure-and-improve#ci-04) |

### Hygiene & Safety

| ID | 分 | 精确分析 | 修复 |
|---|---|---|---|
| HYG-01 | 2 | 存在 `.gitignore` | [hyg-01](./measure-and-improve#hyg-01) |
| HYG-02 | 3 | `.gitignore` 覆盖环境文件 | [hyg-02](./measure-and-improve#hyg-02) |
| HYG-03 | 4 | 无未保护的 `.env` 文件（无 `.env.example` 模式） | [hyg-03](./measure-and-improve#hyg-03) |
| HYG-04 | 4 | MCP JSON 配置无 inline 凭证模式 | [hyg-04](./measure-and-improve#hyg-04) |
| HYG-05 | 2 | 存在 `LICENSE` 文件 | [hyg-05](./measure-and-improve#hyg-05) |
| HYG-06 | 2 | harness markdown/JSON 中无类凭证签名 | [hyg-06](./measure-and-improve#hyg-06) |
| HYG-07 | 3 | 已提交依赖 lockfile | [hyg-07](./measure-and-improve#hyg-07) |
| HYG-08 | 3 | MCP 配置对 secrets 使用 env 插值 | [hyg-08](./measure-and-improve#hyg-08) |

## 配置文件（`.harness-score.json`）{#configuration-file-harness-scorejson}

扫描根目录的可选 JSON（严格 schema — 未知键报错）：

```json
{
  "scopes": {
    "user": false,
    "system": false
  },
  "scan": {
    "includePaths": ["build/ci"],
    "exclude": ["test/fixtures"]
  },
  "extraRoots": [
    { "id": "team-shared", "path": "../shared-harness" }
  ],
  "gate": "maturity",
  "extends": ["no-hooks"],
  "rules": {
    "HYG-05": "off"
  }
}
```

| 键 | 类型 | 默认 | 含义 |
|---|---|---|---|
| `scopes.user` | boolean | `false` | 包含用户级 harness overlay |
| `scopes.system` | boolean | `false` | 包含系统级 overlay |
| `scan.includePaths` | `string[]` | `[]` | 在通常跳过的目录中额外扫描的精确仓库相对路径；不支持 glob |
| `scan.exclude` | `string[]` | `[]` | 对所有 check 隐藏的、相对仓库根目录的精确文件/目录（例如测试 fixtures）；不支持 glob。自 1.21.0 起可用 |
| `extraRoots` | `{ id, path }[]` | `[]` | 合并到 effective 的额外 harness 树 |
| `gate` | `"maturity"` \| `"effective"` | `"maturity"` | `--min-level` 使用的分数 |
| `extends` | `string[]` | `[]` | 要应用的具名 preset（见下文） |
| `rules` | `Record<checkId, severity>` | `{}` | 按 check 的 severity override，应用于 `extends` 中每个 preset 之后 |
| `reportOnly` | boolean | `false` | 为 `true` 时，低于 `--min-level` 的等级只会写入报告，不会导致运行失败。参见[仅报告的仓库](./measure-and-improve#report-only) |

优先级：**CLI 标志 → Action 输入 → 配置文件 → 默认值**。`scan.includePaths`、`extends` 和 `rules` 在配置文件中设置；可用 `--config <path>` 指向定义这些选项的 `.harness-score.json`。GitHub Action 读取同一配置文件。

`scan.includePaths` 接受相对于仓库根目录的精确路径，并使用 `/` 分隔符。路径可以指向文件或目录；选中的目录会递归包含其后代。不能使用绝对路径、`..` 或 glob。不存在的路径会被忽略。选中路径之外仍应用默认排除规则；报告会显示生效的路径列表，并与基线进行比较。

`scan.exclude` 对所有 check 隐藏精确路径（一个文件或整个目录），路径规则与 `scan.includePaths` 相同；同一路径不能同时出现在两个列表中。用于 fixtures 和 vendored 示例中那些不属于你的 harness 文件。_自 1.21.0 起可用。_排除是可见的，绝不静默：设置后，每份报告都会列出被排除的路径以及结果因此改变的 check（JSON 中的 `scan.exclude.changedChecks`，例如 `CTX-07 (pass → fail)`），或声明没有结果改变。被排除的路径也会被视为与 baseline 不同的扫描设置。凭证类 check（`HYG-03`、`HYG-04`、`HYG-06`、`HYG-08`）始终检查所有路径，因此排除永远无法隐藏泄露的密钥。

### 团队定制：`extends` 与 `rules` {#team-customization}

这套词汇直接借用自 ESLint，因为大多数团队已经熟悉它：

- **`rules`** 按 check ID 覆盖单个 check 的 severity：`"HYG-05": "off"`。severity 可以是 `"off"`、`"warn"` 或 `"error"`。`"error"` 是每个 check 的隐式默认值。`"off"` 会把该 check 同时从其 dimension 分数的**分子和分母**中移除（结构性排除，永不计为 fail）。`"warn"` 的计分方式与 `"error"` 完全相同，因此仓库之间的分数和等级仍然可比，它只把该 check 标为建议性：报告、SARIF 和 Code Quality 会把它标为警告。策略要求的 check 即使设为 `warn` 仍然有效。_`"warn"` 自 1.21.0 起可用；旧版本会拒绝它。_
- **`extends`** 应用一个由 maintainer 精心维护的具名 preset — 是经过版本管理、PR review 的一组 `rules` overrides，而不是自由裁量的 per-repo 例外。这保持了与保护 checks 目录相同的治理方式：提出新 preset 需要走 review（见 [CONTRIBUTING.md](https://github.com/paladini/harness-score/blob/main/CONTRIBUTING.md#proposing-a-preset)），而不是静默的本地 opt-out。`extends` 中的 preset 按数组顺序应用，`rules` 中任何显式条目始终优先于 preset。

任何被 `extends`/`rules` 排除的 check 都始终会被披露 — 在终端输出中（`Preset: ...` 行）、Markdown 报告中（`**Preset:**` 行以及 checks 表格中的 `➖` 状态）、以及 `--json` 的 `preset` 字段中 — 绝不会被静默隐藏在某个 flag 后面。

有一个例外，是刻意为之的：`HYG-03`、`HYG-04`、`HYG-06` — 这些检测「实际泄露或暴露的凭证」的 checks — 无论通过 `rules` 还是 preset，都永远不能设为 `"off"`。这套配置格式里的其他一切都依赖披露与 PR review 来维护 integrity；这三个是唯一不可协商的例外。

#### 内置 preset

| Preset | 效果 | 原因 |
|---|---|---|
| `no-hooks` {#preset-no-hooks} | 将 `HKS-01`–`HKS-05`（整个 Hooks & Guardrails dimension，占 108 分中的 14 分）设为 `"off"` | 用于本地 hook 脚本执行被 policy 禁止的环境 — 被锁定的 dev container、受监管的组织、没有权限安装 hooks 的共享 runner。这类场景下 guardrail 只能在 CI 中生效。|

排除整个 dimension 有一个值得提前知道的、诚实的后果：由于 **L4 · Self-correcting** 就是由 runtime guardrail hooks *定义*的（见[成熟度模型](./maturity-model)），采用 `no-hooks` preset 的仓库永远无法达到 L4 — 该 level 会变成 **capped**，而不是「未通过」。`report.level.capped` 为 `true`，`report.level.capReason` 解释原因；其他所有 dimension 的分数完全不受影响。这是 scanner 在「self-correcting」这个词的含义上保持诚实，而不是对排除 hooks 的惩罚。

优先级：**CLI 标志 → Action 输入 → 配置文件 → 默认值**。

## CLI 标志（扫描配置）

仓库 maturity 发现没有生产环境深度上限。跳过已知依赖和生成目录后，它会包含 tracked、
untracked 和 ignored 文件。仓库扫描中的 `file-count-limit` 表示 1,000,000 个文件的
紧急保险丝；有界的 user 和 extra-root overlay 仍可能报告 `depth-limit`。如果 check
请求检查一个已发现但无法读取的路径，则报告 `unreadable-path`；有意跳过的 512 KiB
以上文件内容不会报告该原因。内部 symlink 会被跟随并去重；指向扫描根目录之外的目标会
报告 `outside-root-symlink`，且不会被遍历或读取。

| 标志 | 含义 |
|---|---|
| `--config <file>` | 从指定路径加载配置 |
| `--scope user` | 启用 user scope（逗号分隔：`user`、`system`） |
| `--gate maturity\|effective` | `--min-level` 使用的分数 |
| `--min-level <0-4>` | 完整 gated 分数低于等级时 exit 1；gate 选择的 snapshot 不完整时 exit 2 |
| `--enforce-min-level` | 即使配置设置了 `reportOnly`，也强制执行 `--min-level` |
| `--json` | 完整报告，含 `scopes`、`gate`、`effective` 与 `verdicts` |
| `--references` | 同时检查 `AGENTS.md`、规则、skills 与 specs 中写出的文件、目录、glob 与锚点引用。仅供参考：不会改变分数、等级或 exit code。规则见 [`REFERENCE-CHECK.md`](https://github.com/paladini/harness-score/blob/main/packages/cli/REFERENCE-CHECK.md) |
| `--conflicts` | 同时比较 `AGENTS.md`、`CLAUDE.md`、Copilot 指令和始终生效的规则，彼此之间以及与仓库自身声明（lockfile、`packageManager`、`.nvmrc`、`.tool-versions`、`go.mod`、`engines`、`requires-python`、`.editorconfig`）之间，并报告其中的矛盾：包管理器、缩进、运行时版本以及带标签的 test/lint/build 命令，均附文件与行号。子目录中的 `AGENTS.md`/`CLAUDE.md` 只比较包管理器。同时列出这些文件引用但仓库中不存在的路径和 npm 脚本（每个文件前 5 个），以及内容有差异的近似副本。仅供参考：不会改变分数、等级或 exit code 声明绝不使用某个包管理器的文件会与使用它的文件冲突；带条件或仅限某个目录的说明（如“在 Windows 上”“在 web/ 包中”）不会与无条件说明比较；Claude 的 `@path` 导入视为导入文件的一部分。 带标签的任务命令（`Test: yarn test`）还会与仓库自身 CI 工作流为该任务使用的包管理器进行比较。 |
| `--verify` | 可选：真正运行检测到的测试、lint 和类型检查命令，并向仓库的 hook 发送示例事件，报告它们是否有效。它会执行仓库中的代码，请只在你信任的仓库上使用。运行前会列出所有命令并要求确认（在非交互终端中使用 `--yes`）。仅限单个仓库；绝不属于团队模式、`/try/` 或常规扫描。仅供参考：不会改变分数、等级或退出码 自 1.20.0 起可用。 |
| `--yes` | 不再询问，直接确认 `--verify` 自 1.20.0 起可用。 |
| `--verify-timeout <s>` | `--verify` 的每个进程在被停止前最多运行的秒数（默认 120） 自 1.20.0 起可用。 |
| `--verify-strict` | 与 `--verify` 一起使用：当验证发现失败或超时的命令或 hook，或拦截一切或放过高风险调用的拦截型 hook（严重级别为 `error` 的发现）时，以退出码 1 退出。缺少工具只会警告。不使用它时，验证绝不改变退出码。自 1.21.0 起可用。 |
| `--packages` | 同时为仓库声明的每个工作区包打分（npm/yarn/pnpm workspaces、Lerna、Rush、Nx、Cargo、Go、Gradle、Maven、Bazel、uv、.NET 解决方案、Dart、Elixir umbrella）。是对仓库分数的补充，仓库分数不会改变。见[按包评分](#按包评分) |

### 验证 hook 和测试（`--verify`） {#verify}

普通扫描只检查测试命令和 hook 是否*已配置*。`--verify`（自 1.20.0 起可用）会真正运行它们并报告是否有效：检测到的测试、lint 和类型检查命令，以及 `.claude/settings.json`、`.codex/hooks.json` (`.codex/config.toml` from 2.0.0) 和 `.cursor/hooks.json`（以及 `.gemini/settings.json`、`.github/hooks/*.json`，均自 1.22.0 起；`.kiro/hooks/*.json`，自 2.0.0 起）  中的每个命令 hook，使用无害的示例事件。对于拦截型 hook，它还会把 hook 自身提到的高风险调用（`rm -rf`、`git push --force`、`.env`……）作为纯文本放入事件，检查 hook 是否会拦截。harness-score 绝不会执行这些命令。

它会**执行仓库中的代码**：只在你信任的仓库上使用。它绝不属于普通扫描、团队模式或 `/try/`，运行前会列出全部内容并要求确认，每个进程（连同其子进程）在 `--verify-timeout` 秒后被停止。持有令牌或凭据的环境变量不会传入，但没有沙箱：你主目录中的文件仍可被该代码读取。

结果取决于机器。它们出现在 `verify` 部分，以带稳定 id（`verify-command-failed`、`verify-gate-misses-risky-call`……）、`severity` 和可直接粘贴的 `fix` 的发现呈现，绝不改变分数、等级或退出码。 加上 `--verify-strict` 可让验证错误使命令失败（退出码 1），例如在 CI 中。缺少工具只会警告。

## GitHub Action 输入

| 输入 | 默认 | 含义 |
|---|---|---|
| `include-user-harness` | `false` | 传递 `--scope user` |
| `include-system-harness` | `false` | 传递 `--scope system` |
| `gate` | `maturity` | 传递 `--gate` |
| `config` | `''` | 设置时传递 `--config` |
| `min-level` | `0` | gated 分数低于等级时失败 |
| `enforce-min-level` | `false` | 为 `true` 时传递 `--enforce-min-level` |
| `verify` | `false` | 运行 `--verify`（会执行仓库代码；在 fork 和不受信任的事件上跳过）。自 1.21.0 起可用 |
| `verify-strict` | `false` | 与 `verify` 一起使用：验证发现错误时使该步骤失败（`--verify-strict`） |
| `verify-timeout` | `120` | 与 `verify` 一起使用：每个命令或 hook 最多运行的秒数 |

Outputs：`level`、`level-name`、`percent`（maturity）；`effective-level`、`effective-percent`。`enforced` 在 `reportOnly` 生效时为 `false`，其他情况为 `true`。
Action 仅在 maturity 完整时发布 maturity outputs、badge 和报告，仅在 effective 完整时发布 effective outputs。若只有 effective 不完整，`gate: maturity` 可在给出警告后通过；`gate: effective` 返回 exit 2。Maturity 不完整时不发布 maturity outputs、badge、报告或 PR comment。

## 报告 JSON 字段（稳定）

| 字段 | 描述 |
|---|---|
| `root` | 绝对扫描根 |
| `scopes.maturity` | 始终 `["repo"]` |
| `scopes.effective` | 如 `["repo"]`、`["repo","user"]` |
| `gate` | `"maturity"` 或 `"effective"` |
| `enforcement` | 可选；仅当配置设置了 `reportOnly: true` 时出现。结构为 `{ enforced, reason }`，`reason` 为 `"report-only"` 或 `"report-only-overridden"`。缺少该字段表示强制执行。团队报告在每个 `repos[]` 条目中包含它 |
| `resolvedRoots` | overlay 的可选 `{ scope, absPath }` 列表 |
| `level`、`score`、`dimensions`、`checks` | **maturity** 快照 |
| `preset` | `{ extends, rules, resolved }` — 本次 scan 实际应用的团队定制；`resolved` 只列出 severity 不同于默认值的 checks |
| `level.capped`、`level.capReason` | 当下一 level 的某个 blocking requirement 在当前配置下永远无法满足时（例如其 dimension 被 preset 排除），`capped` 为 `true`；`capReason` 说明原因 |
| `dimensions[].applicable` | 当该 dimension 中没有 check 计入分数时为 `false`：每个 check 都是 `"off"` 和/或 `checks[].applicable` 为 `false` |
| `checks[].applicable` | 当该 check 不适用于此仓库时为 `false`（HYG-05 的闭源 `license`，或 HYG-08 在没有 MCP 配置时）。同时从分子和分母中排除。默认 `true`。旧报告省略该字段，含义为适用 |
| `checks[].severity` | `"off"` \| `"warn"` \| `"error"` — 本次 scan 对该 check 使用的最终 severity |
| `checks[].warnings` | 可选的非致命诊断 `{ code, message, source? }`；terminal 与 Markdown 会显示它们，但不改变分数 |
| `references` | 可选；仅在使用 `--references` 时出现，且为最后一个键。`references.occurrences[]` 中的每一项具有五种状态之一（`consistent`、`inconsistent`、`not-evaluable`、`not-supported`、`ambiguous`），并附规则与证据。不影响 `level`、`score` 或 `checks` |
| `conflicts` | 可选；仅在使用 `--conflicts` 时出现。`conflicts.findings[]` 列出每处矛盾及其 `kind` 与两个 `sides`（`file`、`line`、`column`、`text`、`value`）。不影响 `level`、`score` 或 `checks` |
| `verify` | 可选；仅在使用 `--verify` 时出现。`verify.results[]` 为每个命令或 hook 一项（`status`：`pass`、`fail`、`unavailable`、`timeout`），`verify.plan` 列出实际运行的内容，`verify.changedByRun` 列出运行期间被改动的路径。取决于机器；绝不影响 `level`、`score` 或 `checks` |
| `packages` | 可选；仅在使用 `--packages` 时出现。`packages.packages[]` 每个工作区包一项（`path`、`name`、`source`、`level`、`score`、`dimensions`、`checks[]`，通过的检查带有 `origin`：`package` 或 `inherited`，以及 `failedChecks`）。绝不影响顶层的 `level`、`score` 或 `checks` |
| `effective` | 相同结构：`{ level, score, dimensions, checks, detectedHarnesses }` |
| `detectedHarnesses` | **repo** 中看到的工具（仅供参考） |
| `verdicts.maturity`、`verdicts.effective` | 每个 snapshot 的完整性状态与确定性原因：`complete` 或 `incomplete` |
| `verdicts.*.reasons[]` | `file-count-limit`、`depth-limit`、`unreadable-directory`、`unreadable-path` 或 `outside-root-symlink`，可带 `path` 与 `limit` |
| `truncated` | 兼容别名；maturity 或 effective snapshot 因任何原因不完整时为 `true` |

`references.npmScripts` 将根目录指令代码中对 `npm run <script>` 的字面引用与根目录的 `package.json` 比较。明确标记为示例的引用不可评估；未明确标记的示例不一定能识别。没有明确运行指令的代码块命令，以及带动态目标、选项、参数或 shell 运算符的命令也会标记为不可评估。报告不判断命令是否能运行或应使用哪个目录。详情参见引用检查规范。

`level`、`score`、dimensions 与 checks 仍会保留用于诊断，但对应 verdict 为 `incomplete` 时仅是 provisional。Terminal 与 Markdown 会明确指出不可用的 snapshot。Badge 始终表示 maturity；当 maturity 不完整时值为 `incomplete`，绝不显示 L0-L4。旧报告缺少 `verdicts` 时，`truncated: false` 视为完整，`truncated: true` 视为不完整。

`--diff` 默认比较 **maturity** 字段（顶层 `level` / `score` / `checks`），并拒绝 maturity 不完整的 baseline 或当前结果。Effective 不完整不会阻止 maturity diff。Check 在适用与不适用之间变化时是单独的 delta（`became-applicable` / `became-not-applicable`），与 newly passing 或 newly failing 分开。

## 按包评分

::: warning 自 1.19.0 起可用
`--packages` 和 JSON 的 `packages` 部分从 1.19.0 开始提供。
:::

在 monorepo 中，仓库分数会掩盖哪个应用缺少测试、上下文或护栏。`--packages` 在仓库分数旁为每个包增加一份分数，出现在终端、`--json`、`--md` 和团队报告中（`--repos` 会显示每个仓库中得分最低的包）。

**哪些包。** 仅限根目录中真实的工作区定义所声明的包：`package.json` workspaces（npm、Yarn、Turborepo）、`pnpm-workspace.yaml`、`lerna.json`、`rush.json`、Nx 的 `project.json`、`Cargo.toml` 的 `[workspace]` 成员、`go.work`、`settings.gradle(.kts)`、Maven 的 `<modules>`、前两级目录中的 Bazel `BUILD` 文件、`[tool.uv.workspace]`、`.sln` 项目、`melos.yaml` 或 `pubspec.yaml` 工作区以及 Elixir umbrella 应用。仅凭文件夹名称不算。每个文件归属于包含它的最深一层的包。

**包继承什么。** 包按自己的文件，加上从仓库根目录继承的内容来评分：直接位于根目录的文件（`AGENTS.md`、`CLAUDE.md`、lint 与测试配置、根清单文件）以及根目录下隐藏文件夹中的全部内容（`.github`、`.claude`、`.cursor`、`.husky` 等）。包内同名文件优先于根目录文件。其他包和根目录的源码文件夹不会被继承。`--json` 中每个通过的检查都会说明证据来自 `package` 还是从根目录 `inherited`。

**继承的得分绝不会被当作包自己的。** 每个包都会在综合分数旁显示仅凭自身文件得到的分数（`--json` 中的 `ownScore`、`ownLevel` 和 `inheritedPoints`）。没有任何自有源码文件的包会标记为 `noOwnCode`，显示为“继承全部”，并且不计入平均分和等级统计（`withoutOwnCode` 为其数量）。

**什么不变。** 无论是否使用 `--packages`，仓库的分数、等级、检查和退出码都相同；按包评分绝不会用于 `--min-level`。
