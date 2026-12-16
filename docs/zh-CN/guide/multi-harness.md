# 多 harness 支持

自 **v0.4.0** 起，Harness Score 可跨多种工具测量 AI 编码 harness 的成熟度，不限于 Cursor。它读取 **11 种工具**的原生配置：Claude Code、Cursor / Grok Build、GitHub Copilot、Codex、Devin Local（包含旧版 Windsurf 文件）、Cline、Continue、OpenCode、Antigravity、Kiro 和 Zed。任何读取 `AGENTS.md` 等共享文件的其他工具也能受益于与工具无关的检查。同一套 108 分评分模型适用于所有工具，但各工具的覆盖范围不同：请看下方的支持工具矩阵。

::: info 截至 2026-12-16 的工具名称
Cursor 于 2026-11-30 更名为 **Grok Build**，其桌面应用仍读取 `.cursor/`。Windsurf 于 2026-06-02 成为 **Devin Desktop**（旧版 Cascade 运行至 2026-07-01），因此 `.windsurf/` 文件作为旧版列在 Devin Local 旁边。
:::

## 为何多 harness 支持重要

harness 与工具无关。写得好的 `AGENTS.md`、能保护密钥的 `.gitignore`、运行测试的 CI 流水线 — 对 Cursor、Claude Code、Windsurf 或任何其他智能体完全相同。你构建一次的 harness 基础设施，会让项目中的*每一个* AI 工具受益。

Harness Score 把这一点说清楚了：测量一次，任意工具受益。你无需分别构建 Cursor harness 与 Claude Code harness — 你构建*一个 harness*，每个兼容工具继承它所能理解的部分。

## 工作原理：OR 语义

扫描器对工具特定工件使用 **OR 语义**。每项 check 问的是「*任意*已识别工具是否提供此项？」— 而非「Cursor 是否提供？」。例如：

- `.cursor/rules/*.mdc` **或** `.windsurf/rules/*.md` **或** `.clinerules/*.md` **或** `.claude/rules/**/*.md` **或** 代码子目录中嵌套的 `AGENTS.md` / `CLAUDE.md` → 计入 **rules**
- `.cursor/hooks.json` **或** 带 `hooks` 节的 `.claude/settings.json` **或** `.devin/hooks.v1.json` **或** 带 `hooks` 节的 `.devin/config.json` → 计入 **hooks**
- `.cursor/skills/<name>/SKILL.md` **或** `.claude/skills/<name>/SKILL.md` **或** `.devin/skills/<name>/SKILL.md` → 计入 **skills**
- `.cursor/agents/*.md` **或** `.claude/agents/*.md` **或** `.opencode/agents/*.md` → 计入 **subagents**
- 根目录 `AGENTS.md` **或** `CLAUDE.md` **或** `GEMINI.md` **或** `.claude/CLAUDE.md` **或** `.claude/AGENTS.md` → 计入 **context guides**

无需全部配置 — 有一个即可。自 v0.5.0 起，添加第二个工具永远不会*降低*分数：存在多个 hooks 配置时，注册事件最多者胜出。

## 支持的工具

Harness Score 识别以下工件（精确模式见扫描器 harness registry — [`registry.ts`](https://github.com/paladini/harness-score/blob/main/packages/cli/src/harness/registry.ts)）：

| 工具 | Rules | Skills | Commands / workflows | Subagents | Hooks | MCP |
|---|---|---|---|---|---|---|
| **Cursor / Grok Build** | `.cursor/rules/*.mdc` | `.cursor/skills/*/SKILL.md` | `.cursor/commands/*.md` | `.cursor/agents/*.md` | `.cursor/hooks.json` | `.cursor/mcp.json` |
| **Grok Build (`.grok/`)** | `.grok/rules/*.md`（忽略 front matter，始终加载） | `.grok/skills/*/SKILL.md` | — | — | `.grok/hooks/` (仅检测，不计分) | `[mcp_servers.*]` in `.grok/config.toml` |
| **Claude Code** | `.claude/rules/**/*.md`、代码目录中嵌套 `AGENTS.md` / `CLAUDE.md` | `.claude/skills/*/SKILL.md` | `.claude/commands/*.md` | `.claude/agents/*.md` | `.claude/settings.json`（`hooks` 键） | `.mcp.json` |
| **Devin Local** | `.devin/rules/*.md`、`.devin/global_rules.md`、嵌套 `AGENT*.md` | `.devin/skills/*/SKILL.md` | `.devin/workflows/*.md` | `.devin/agents/*.md` 或 `<name>/AGENT.md` | `.devin/hooks.v1.json`、旧版 `.devin/config.json` | `.devin/mcp_config.json` |
| **Windsurf / Cascade（旧版）** | `.windsurf/rules/*.md`、`.windsurf/global_rules.md`、`.windsurfrules` | — | `.windsurf/workflows/*.md`（Cascade） | — | — | — |
| **Cline** | `.clinerules/*.md`、`.cline/rules/*.md`、旧版 `.clinerules` | `.cline/skills/*/SKILL.md` | — | — | — | — |
| **Continue** | `.continue/rules/*.md` | — | `.continue/prompts/*` | — | — | `.continue/mcpServers/*.{json,yaml,yml}` |
| **GitHub Copilot** | `.github/copilot-instructions.md`、`.github/instructions/*.instructions.md` | `.github/skills/*/SKILL.md` | `.github/prompts/*.prompt.md` | `.github/agents/*.md` 自定义 agents 会被检测，但不计为可委派 subagents | `.github/hooks/*.json` | `.vscode/mcp.json` |
| **Codex** | 嵌套 `AGENTS.md` | `.agents/skills/*/SKILL.md` | — | — | `.codex/hooks.json`、`.codex/config.toml` 中的 `[[hooks.*]]` | `.codex/config.toml` 中的 `[mcp_servers.*]` |
| **Gemini / Antigravity** | `.agents/rules/`、`.agent/rules/`、`.gemini/rules/`、嵌套 `GEMINI.md` | `.agents/skills/*/SKILL.md` | `.agents/workflows/`、`.agent/workflows/` | — | — | `.agents/mcp_config.json`、`.agent/mcp_config.json` |
| **OpenCode** | 共享 `AGENTS.md` 指令 | `.opencode/skills/*/SKILL.md` 和根目录 `*.md` | `.opencode/commands/**/*.md` | `.opencode/agents/*.md` | — | `opencode.json[c]` |
| **Zed** | `.rules`（旧版）；共享 `AGENTS.md` | `.agents/skills/*/SKILL.md` | `.zed/commands/*.md`（现有格式） | — | — | — |
| **Kiro** | `.kiro/steering/*.md` | `.kiro/skills/*/SKILL.md` | `.kiro/workflows/*.{json,yaml,yml}` | `.kiro/agents/*.{md,json}` | `.kiro/hooks/*.json` | `.kiro/settings/mcp.json` |

Kiro 路径依据其[配置参考](https://kiro.dev/docs/configuration/)和 [hooks 指南](https://kiro.dev/docs/hooks/)；`.kiro/specs/` 与 `.kiro/settings/sandbox.json` 仅用于识别 Kiro，不计分。Grok Build 路径依据其 [settings 参考](https://docs.grok.com/build/settings/reference.md)和 [project rules](https://docs.grok.com/build/features/project-rules.md)；`.grok/hooks/`、`.grok/plugins/` 与 `.grok/sandbox.toml` 仅用于识别 Grok Build，不计分，因为 hooks 格式尚未公开文档。

### Devbox 环境兼容性

Harness Score 支持使用 [Devbox](https://www.jetify.com/docs/devbox) 作为开发环境的仓库。
这表示文件系统兼容，而不是 AI harness 检测：Devbox 不会出现在 `detectedHarnesses` 中，
其配置也不会获得成熟度分数。

Devbox 会在项目中创建本地 `.devbox/` 目录，用于隔离环境。该目录可能包含
`.devbox/virtenv/` 等生成状态，以及纯 shell 中使用的 `.devbox/bin/devbox` 符号链接。
Harness Score 会跳过整个 `.devbox/` 目录（包括符号链接），因此生成的环境文件不会把扫描
标记为不完整。有关 upstream 路径，请参阅 [Devbox FAQ](https://www.jetify.com/docs/devbox/faq)
和 [Devbox 实现](https://github.com/jetify-com/devbox/blob/main/internal/devbox/pure_shell.go)。

请将项目配置保存在项目根目录的 `devbox.json`、`devbox.lock` 和 `devbox.d/` 中。
这些路径仍会被扫描。`.devbox/` 下的文件不会被计为 harness 工件，这是有意为之。

根上下文文件（`AGENTS.md`、`CLAUDE.md`、`GEMINI.md`）对所有工具均计数。
而最重要的工件**本就与工具无关**：测试、CI 流水线、linter、类型检查器、`.gitignore`、锁文件与 `SECURITY.md`，无论使用哪种工具，得分方式相同。

::: tip 某工具列较稀疏并非扣分
扫描器现在识别 Cursor、Claude Code、Copilot、Codex 和 Devin 文档化的生命周期 hooks。仅使用 Windsurf 的仓库仍可凭 rules、传感器和 CI 达到 L3；L4 所需的 gate hook 可以来自任一受支持工具的配置。
:::

## 一次构建 harness

多工具仓库的典型升级路径：

1. **从单一工具开始**（如 Cursor）。编写 `AGENTS.md`，添加 `.cursor/rules/`，并配置传感器（测试、lint、类型检查、CI）。
2. **团队引入第二工具**（如 Claude Code）。共享工件 — `AGENTS.md`、测试、CI、卫生项 — 已可直接使用。仅在行为不同时添加工具原生部分：用于目录级引导的嵌套 `CLAUDE.md`、用于 hooks 的 `.claude/settings.json`。
3. **harness 集中在一处。** 所有传感器、护栏与指南都在仓库级 — 每个工具自动继承。
4. **按成熟度门禁，而非按工具。** CI 运行 `harness-score --min-level 3`，对所有工具适用同一标准。

## 项目 vs 用户/全局 harness

**maturity** 分数只统计仓库内文件 — 团队在 PR 中审查的内容。可选的 **effective**
在传递 `--scope user` 或在 [`.harness-score.json`](./measure-and-improve#scan-configuration)
中设置 `scopes.user` 时，可包含用户级安装。

| 位置 | 示例 | 计入 maturity | 计入 effective（启用时） |
|---|---|---|---|
| 仓库 | `.cursor/`、`AGENTS.md`、CI、测试 | 是 | 是 |
| 用户主目录 | `~/.cursor/…`、`~/.claude/…`、`~/.codeium/windsurf/…`、`~/Documents/Cline/Rules`、`~/.continue/…`、`~/.agents/…`、`~/.zed/…` | 否 | 是 |
| 共享 checkout | 指向团队 harness 的 `extraRoots` | 否 | 是 |

全局路径按工具 **allowlisted** — 扫描器不会遍历整个 `$HOME`。仅存在于 IDE
设置 UI 中的 Cursor User Rules 对两种分数均不可见。

### 各工具的 user scope 覆盖 {#user-scope-by-tool}

启用 `--scope user` 时，物理路径会映射为 registry 使用的相同 repo-relative
形状，使 checks 像仓库文件一样工作。

| 工具 | user scope 路径（示例） | 说明 |
|---|---|---|
| **Cursor / Grok Build** | `~/.cursor/{skills,commands,agents,rules}`、`~/.cursor/mcp.json` | 仅 UI 中的 User Rules 仍不可见 |
| **Claude Code** | `~/.claude/{skills,commands,agents}`、`~/.claude/settings.json`、`~/.mcp.json`、来自 `~/.claude/plugins/installed_plugins.json` 的 user-scoped plugins | User plugins count toward effective score only |
| **Windsurf / Cascade** | `~/.codeium/windsurf/memories/global_rules.md` → `.windsurf/rules/…`、`~/.windsurf/{rules,workflows}/`、`~/.codeium/windsurf/global_workflows/` | Cascade 旧版路径；不识别未文档化的 MCP/hooks 别名 |
| **Cline** | `~/Documents/Cline/Rules/*.md`、`~/.cline/rules/`、`~/.cline/skills/` | 规则回退：`~/Cline/Rules` |
| **Continue** | `~/.continue/{rules,prompts,mcpServers}/` | `config.yaml` 内联 rules 未解析（v1） |
| **Codex / Antigravity** | `~/.agents/{skills,rules,workflows}/`、`~/.agent/…`、`~/.gemini/rules/`、`~/.codex/{skills,hooks.json,config.toml}`、`~/.agents/AGENTS.md` | |
| **OpenCode** | `$XDG_CONFIG_HOME/opencode/{agents,commands,skills}/`、`opencode.json[c]` | |
| **Zed** | `~/.agents/skills/`、`~/.config/zed/AGENTS.md` 或 `%APPDATA%\Zed\AGENTS.md`、`~/.zed/commands/` | 用户指令映射到共享上下文指南 |
| **Kiro** | `~/.kiro/{steering,skills,agents,workflows}/`, `~/.kiro/settings/mcp.json` | 全局 steering、skills、agents、workflows |
| **GitHub Copilot** | `~/.copilot/{skills,agents,hooks}/` | 识别用户 hooks；全局指令仍由 UI/config 管理 |
| **Devin Local** | `$XDG_CONFIG_HOME/devin/{rules,skills,agents,workflows,AGENTS.md,hooks.v1.json,mcp_config.json}` | 映射到 effective score 的项目等效配置 |

**GitHub Copilot** 无已文档化的磁盘全局 instructions 路径 — 团队 instructions
应放在仓库中以保持 maturity/effective 一致。

完整 scope 表：[指标与代码](./metrics-and-codes#scopes)。

## 实践示例

### 示例 1：以 Cursor 为主的仓库添加 Claude Code

你有一个 Cursor 配置完善的仓库：

```
.cursor/
  rules/
    best-practices.mdc
    architecture.mdc
  hooks.json
  skills/
    refactor/
      SKILL.md
AGENTS.md
```

团队希望与 Cursor 并用 Claude Code。无需额外操作 —
上述配置已全部计入分数。若要让 Claude Code 会话获得与 Cursor 从 `.cursor/rules/` 相同的引导，可添加 Claude 原生等价物：

- **目录级引导**：在原先 `.mdc` rules 按路径生效的子目录中放置 `CLAUDE.md`（自 v0.5.0 起，嵌套 `CLAUDE.md` 计为作用域 rules）。许多团队让根目录 `CLAUDE.md` 仅一行指向 `AGENTS.md` — 或做成符号链接 — 以保持单一事实来源。
- **Hooks**：将门禁 hook 镜像到 `.claude/settings.json`（见示例 3）。
- **Subagents**：`.claude/agents/reviewer.md` 与 `.cursor/agents/reviewer.md` 计入同一子智能体 check。

无论哪种方式，Harness Score 都会取最强配置 — 添加第二工具只能维持或提高分数，不会降低。

### 示例 2：从零开始的多工具项目

新项目将同时使用 Cursor 与 Windsurf。一次构建即可：

1. 在根目录编写 `AGENTS.md`。
2. 创建 `.cursor/rules/`，写入架构与命名约定。
3. 将 Windsurf 需要的 rules 镜像到 `.windsurf/rules/`（纯 Markdown，无 `.mdc` frontmatter）。
4. 编写测试、配置 CI、添加 linter。
5. 运行 `npx harness-score` → 达到 L2 或更高。两种工具均得到同等支持。

### 示例 3：安全 hooks（多工具受益）

添加门禁 hook 以阻止危险的 shell 命令。Cursor 格式：

```json
// .cursor/hooks.json
{
  "version": 1,
  "hooks": {
    "beforeShellExecution": [
      { "command": "./scripts/hooks/gate-shell.sh" }
    ]
  }
}
```

Claude Code 使用不同的配置文件与事件名，但可共用同一脚本：

```json
// .claude/settings.json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "${CLAUDE_PROJECT_DIR}/scripts/hooks/gate-shell.sh" }
        ]
      }
    ]
  }
}
```

Harness Score 在「Hooks & Guardrails」维度对任一配置均给分 — 门禁事件（`beforeShellExecution`、`PreToolUse`）满足 gate-hook checks，且引用的脚本必须存在于扫描到的文件中。该 check 不验证 Git 是否跟踪该文件。一个脚本、两份配置，两种工具均受保护。

## 评分逻辑

扫描器通过 OR 语义评估各维度，再为仓库分配单一 **成熟度等级**。阈值（与扫描器 `LEVEL_REQUIREMENTS` 一致）：

- **L0 · Unharnessed** → 默认；未满足任何要求。
- **L1 · Documented** → context ≥ 40%（实质性根指南）。
- **L2 · Guided** → context ≥ 60%，skills ≥ 30% **或** hooks ≥ 30%，hygiene ≥ 50%。
- **L3 · Sensing** → sensors ≥ 60% 且 CI ≥ 50%。
- **L4 · Self-correcting** → hooks ≥ 70% 且总分 ≥ 80%。

等级适用于整个仓库，而非按工具分别计算。这是有意为之：目标是提升项目中 AI 辅助工作的整体质量，与开发者选用何种工具无关。完整模型及各阈值理由见 [成熟度模型](./maturity-model)。

## 迁移与工具切换

若切换主工具（如 Cursor → Claude Code），harness 可渐进迁移，分数不会断崖式下跌：

1. 在现有 `.cursor/` 配置旁添加 Claude 原生工件（嵌套 `CLAUDE.md`、`.claude/skills/`、`.claude/settings.json` hooks）。
2. 运行 `npx harness-score` → **等级不变**，因为 guides、测试、CI、卫生项与工具无关，且两种工具的工件满足相同的 checks。
3. 当无人再使用 Cursor 时，弃用旧的 `.cursor/` 配置（可选 — 保留也无成本）。
4. Harness Score 会继续识别两者 — 无回归风险。

## 限制与路线图

**当前（v1.0.0）：**

- 插件支持分阶段推进：**Cursor**（旗舰，完整审计与修复），**Claude Code**（Phase 0，只读审计），其他待定（见 [PLUGINS-ROADMAP.md](https://github.com/paladini/harness-score/blob/main/PLUGINS-ROADMAP.md)）。
- CLI 具备工具感知能力且完全支持多 harness：终端与 Markdown 报告会显示 `Detected:` 行，列出每个已识别工具；`--json` 输出以 `detectedHarnesses` 数组包含相同列表。插件将逐步跟上。
- hooks 目前识别 Cursor、Claude Code 与 Devin — 其他工具的 hook 系统（随生态出现）需加入 registry。Devin 在 CLI 中**仅检测**（尚无插件）；扫描器只读取仓库中的 `.devin/` 路径 — 不读取 gitignore 的 `.devin/config.local.json` 或用户主目录中的 Devin 设置。

## 常见问题

**问：需要配置所有支持的工具吗？**

答：不需要。若配置了 Cursor，Harness Score 即会计入。之后添加 Claude Code 工件，两者均会被识别 — 但一个配置良好的工具就足以获得高分。

**问：若只用 Cursor，还能分享分数吗？**

答：可以。成熟度是仓库级度量，而非工具级。L3 仓库表示「此处的 AI 辅助工作门禁与验证良好」— 并不指定*哪种*工具。分享徽章时，无论团队使用 Cursor、Claude Code 还是两者并用，均具可信度。

**问：若我的工具未列出怎么办？**

答：请提交 issue 并附上该工具的配置格式，我们会添加支持。在此期间最可靠的路径是：(1) 使用 `AGENTS.md` 加与工具无关的传感器（测试、linter、类型检查、CI），这在各处均适用；或 (2) 将你工具的 harness 工件映射到我们已识别的形式。

**问：能看到检测到哪些工具吗？**

答：可以 — `npx harness-score --json` 包含 `detectedHarnesses` 数组。典型 CI 流程：

这些名称表示识别到了工件路径，并不证明工具正在使用或配置完整。共享路径可能
对应多个兼容工具：例如 `.claude/skills/` 对应 Claude Code、Cline、Copilot 和
OpenCode；而 `.claude/agents/` 等路径则是 Claude Code 专用的。

```yaml
- name: Audit harness maturity
  run: npx harness-score --min-level 3

- name: Fail if no tool-compatible artifact is detected
  run: npx harness-score --json | jq -e '.detectedHarnesses | length > 0'
```

这可确保成熟度门禁通过*且*至少识别到一个兼容工件路径（表达式为 `false` 时 `jq -e` 以非零状态退出）。
