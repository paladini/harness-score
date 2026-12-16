# Multi-Harness Support

Starting from **v0.4.0**, Harness Score measures the maturity of your AI coding harness across tools, not just Cursor. It reads the native config of **11 tools**: Claude Code, Cursor / Grok Build, GitHub Copilot, Codex, Devin Local (including legacy Windsurf files), Cline, Continue, OpenCode, Antigravity, Kiro, and Zed. Any other tool that reads shared files like `AGENTS.md` benefits from the tool-agnostic checks. The same 108-point scoring model applies to all of them, but coverage differs per tool: the [support matrix](#supported-tools) below shows exactly what each one gets.

::: info Tool names as of 2026-12-16
Cursor was renamed **Grok Build** on 2026-11-30, and its desktop app still reads `.cursor/`. Windsurf became **Devin Desktop** on 2026-06-02 (legacy Cascade ran until 2026-07-01), so `.windsurf/` files are listed as legacy, next to Devin Local.
:::

## Why multi-harness support matters

The harness is tool-agnostic. A well-written `AGENTS.md`, a `.gitignore` that protects secrets, a CI pipeline that runs tests — these work identically for Cursor, Claude Code, Windsurf, or any other agent. The harness infrastructure you build once benefits *every* AI tool in your project.

Harness Score makes this explicit: you measure once, any tool benefits. You don't build a Cursor harness and a Claude Code harness separately — you build *one harness*, and every compatible tool inherits the parts it understands.

## How it works: OR semantics

The scanner uses **OR semantics** for tool-specific artifacts. Each check asks "does *any* recognized tool provide this?" — not "does Cursor provide this?". For example:

- `.cursor/rules/*.mdc`, `.cline/rules/*.md`, `.devin/rules/*.md`, `.github/instructions/*.instructions.md`, or a nested `AGENTS.md` / `CLAUDE.md` → counts toward **rules**
- `.cursor/hooks.json`, `.github/hooks/*.json`, `.codex/hooks.json`, `.claude/settings.json`, or Devin hook files → counts toward **hooks**
- `.cursor/skills/<name>/SKILL.md`, `.cline/skills/<name>/SKILL.md`, `.github/skills/<name>/SKILL.md`, or shared `.agents/skills/<name>/SKILL.md` → counts toward **skills**
- `.cursor/agents/*.md`, `.claude/agents/*.md`, `.opencode/agents/*.md`, or `.devin/agents/*.md` → counts toward **subagents**
- A root `AGENTS.md`, `AGENT.md`, `AGENTS.local.md`, `CLAUDE.md`, or `GEMINI.md`, or `.claude/CLAUDE.md` / `.claude/AGENTS.md` → counts toward **context guides**

You don't need to configure all of them — one is enough. And since v0.5.0, adding a second tool can never *lower* your score: when several hooks configs exist, the one with the most registered events wins.

## Supported tools

Harness Score recognizes these artifacts (the exact patterns live in the scanner's
harness registry — [`registry.ts`](https://github.com/paladini/harness-score/blob/main/packages/cli/src/harness/registry.ts)):

| Tool | Rules | Skills | Commands / workflows | Subagents | Hooks | MCP |
|---|---|---|---|---|---|---|
| **Cursor / Grok Build** | `.cursor/rules/*.mdc` | `.cursor/skills/*/SKILL.md` | `.cursor/commands/*.md` | `.cursor/agents/*.md` | `.cursor/hooks.json` | `.cursor/mcp.json` |
| **Grok Build (`.grok/`)** | `.grok/rules/*.md` (front matter ignored, always-on) | `.grok/skills/*/SKILL.md` | — | — | `.grok/hooks/` (detected, not scored) | `[mcp_servers.*]` in `.grok/config.toml` |
| **Claude Code** | `.claude/rules/**/*.md`, nested `AGENTS.md` / `CLAUDE.md` in code dirs | `.claude/skills/*/SKILL.md` | `.claude/commands/*.md` | `.claude/agents/*.md` | `.claude/settings.json` (`hooks` key) | `.mcp.json` |
| **Devin Local** | `.devin/rules/*.md`, `.devin/global_rules.md`, nested `AGENT*.md` | `.devin/skills/*/SKILL.md` | `.devin/workflows/*.md` | `.devin/agents/*.md` or `<name>/AGENT.md` | `.devin/hooks.v1.json`, legacy `.devin/config.json` | `.devin/mcp_config.json` |
| **Windsurf / Cascade (legacy)** | `.windsurf/rules/*.md`, `.windsurf/global_rules.md`, `.windsurfrules` | — | `.windsurf/workflows/*.md` (Cascade) | — | — | — |
| **Cline** | `.clinerules/*.md`, `.cline/rules/*.md`, legacy `.clinerules` | `.cline/skills/*/SKILL.md` | — | — | — | — |
| **Continue** | `.continue/rules/*.md` | — | `.continue/prompts/*` | — | — | `.continue/mcpServers/*.{json,yaml,yml}` |
| **GitHub Copilot** | `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md` | `.github/skills/*/SKILL.md` | `.github/prompts/*.prompt.md` | Custom agents in `.github/agents/*.md` are detected but not counted as delegable subagents | `.github/hooks/*.json` | `.vscode/mcp.json` |
| **Codex** | nested `AGENTS.md` files | `.agents/skills/*/SKILL.md` | — | — | `.codex/hooks.json`, inline `[[hooks.*]]` in `.codex/config.toml` | `[mcp_servers.*]` in `.codex/config.toml` |
| **Gemini / Antigravity** | `.agents/rules/`, `.agent/rules/`, `.gemini/rules/`, nested `GEMINI.md` | `.agents/skills/*/SKILL.md` | `.agents/workflows/`, `.agent/workflows/` | — | — | `.agents/mcp_config.json`, `.agent/mcp_config.json` |
| **OpenCode** | shared `AGENTS.md` instructions | `.opencode/skills/*/SKILL.md` and root `*.md` | `.opencode/commands/**/*.md` | `.opencode/agents/*.md` | — | `opencode.json[c]` |
| **Zed** | `.rules` (legacy); shared `AGENTS.md` | `.agents/skills/*/SKILL.md` | `.zed/commands/*.md` (existing format) | — | — | — |
| **Kiro** | `.kiro/steering/*.md` | `.kiro/skills/*/SKILL.md` | `.kiro/workflows/*.{json,yaml,yml}` | `.kiro/agents/*.{md,json}` | `.kiro/hooks/*.json` | `.kiro/settings/mcp.json` |

Kiro paths follow the [configuration reference](https://kiro.dev/docs/configuration/) and [hooks guide](https://kiro.dev/docs/hooks/); `.kiro/specs/` and `.kiro/settings/sandbox.json` identify Kiro but are not scored. Grok Build paths follow its [settings reference](https://docs.grok.com/build/settings/reference.md) and [project rules](https://docs.grok.com/build/features/project-rules.md); `.grok/hooks/`, `.grok/plugins/` and `.grok/sandbox.toml` identify Grok Build but are not scored, because the hooks format is not documented yet.

The supported paths reflect current vendor documentation as of November 2026.
See the official references for [Copilot customizations and hooks](https://docs.github.com/en/copilot/reference/customization-cheat-sheet),
[OpenCode commands and skills](https://opencode.ai/docs/commands),
[Cline rules and skills](https://docs.cline.bot/customization/cline-rules),
[Zed instructions and skills](https://zed.dev/docs/ai/instructions), and
[Devin Local customizations](https://docs.devin.ai/desktop/devin-local/customizations).
Codex hook files and inline TOML are described in the official
[hooks guide](https://learn.chatgpt.com/docs/hooks) and
[configuration reference](https://learn.chatgpt.com/docs/config-file/config-advanced).
Shared Agent Skills locations are attributed to each documented consumer for
detection, while the artifact is collected and scored once. Copilot's custom
agent definitions identify Copilot but do not count as subagents because their
delegation semantics differ.

When a newly recognized file matches one of the scored categories above, the
existing check collects it as evidence and can award its existing points. For
example, a recognized Copilot instruction file can satisfy the rules check, and
a recognized OpenCode skill can contribute to the skills checks. This can raise
a repository's score; the check IDs, point values, dimensions, and level
thresholds remain the same. User-level files contribute only to the effective
score when that scope is enabled.

Windsurf's Cascade-specific rules/workflows remain recognized for existing
repositories. Devin Local is the current Devin Desktop agent and has a distinct
configuration layout; legacy Cascade workflows are not treated as Devin Local
workflows.

### Devbox environment compatibility

Harness Score supports repositories that use [Devbox](https://www.jetify.com/docs/devbox)
as their development environment. This is filesystem compatibility, not AI-harness
detection: Devbox does not appear in `detectedHarnesses`, and its configuration does
not earn maturity points.

Devbox creates a project-local `.devbox/` directory for the isolated environment.
That directory can contain generated state such as `.devbox/virtenv/` and the
`.devbox/bin/devbox` symlink used inside a pure shell. Harness Score skips the entire
`.devbox/` directory, including symlinks, so generated environment files do not make
the scan incomplete. See the [Devbox FAQ](https://www.jetify.com/docs/devbox/faq)
and the [Devbox implementation](https://github.com/jetify-com/devbox/blob/main/internal/devbox/pure_shell.go)
for the upstream paths.

Keep project configuration in `devbox.json`, `devbox.lock`, and `devbox.d/` at the
project root. Those paths remain scan-visible. Files placed under `.devbox/` are
intentionally not scored as harness artifacts.

Root context files (`AGENTS.md`, `AGENT.md`, `AGENTS.local.md`, `CLAUDE.md`, `GEMINI.md`) count as shared context guides.
And the most important artifacts are **tool-agnostic** anyway: tests, CI pipelines, linters, type checkers, `.gitignore`, lockfiles, and `SECURITY.md` score the same no matter which tool you use.

::: tip A tool's column being sparse is not a penalty
Windsurf has no supported agent lifecycle hook system for the scanner to recognize — but hooks are only one dimension of six. A Windsurf-only repository with strong rules, sensors, and CI still climbs to L3. L4 requires gate hooks, which can come from Cursor, Claude Code, Copilot, Codex, or Devin configurations.
:::

## Building your harness once

Here's a typical upgrade path for a multi-tool repository:

1. **Start with one tool** (e.g., Cursor). Write `AGENTS.md`, add `.cursor/rules/`, and set up your sensors (tests, linting, types, CI).
2. **Your team adds a second tool** (e.g., Claude Code). The shared artifacts — `AGENTS.md`, tests, CI, hygiene — already work. Add tool-native pieces only where behavior differs: nested `CLAUDE.md` files for directory-scoped guidance, a `.claude/settings.json` for hooks.
3. **The harness stays in one place.** All sensors, guards, and guides are repo-level — every tool inherits them automatically.
4. **Gate on maturity, not tools.** Your CI runs `harness-score --min-level 3` and holds every tool to the same standard.

## Project vs user/global harness

The **maturity** score counts only files in the repository — what your team
reviews in pull requests. The optional **effective** score can include
user-level installs when you pass `--scope user` or set `scopes.user` in
[`.harness-score.json`](/guide/measure-and-improve#scan-configuration).

| Location | Examples | Counted in maturity | Counted in effective (when enabled) |
|---|---|---|---|
| Repository | `.cursor/`, `AGENTS.md`, CI, tests | Yes | Yes |
| User home | `~/.cursor/…`, `~/.claude/…`, `~/.codeium/windsurf/…`, `~/Documents/Cline/Rules`, `~/.continue/…`, `~/.agents/…`, `~/.zed/…` | No | Yes |
| Shared checkout | `extraRoots` path to team harness repo | No | Yes |

Global paths are **allowlisted** per tool — the scanner never walks all of
`$HOME`. Cursor User Rules stored only in the IDE settings UI are invisible
to both scores.

### User-scope coverage by tool {#user-scope-by-tool}

When `--scope user` is enabled, physical paths are mapped to the same
repo-relative shapes the harness registry uses, so checks behave like repo
files. See [Metrics & Codes — scopes](./metrics-and-codes#scopes) for the
full list.

| Tool | User-scope paths (examples) | Notes |
|---|---|---|
| **Cursor / Grok Build** | `~/.cursor/{skills,commands,agents,rules}`, `~/.cursor/mcp.json` | IDE-only User Rules still invisible |
| **Claude Code** | `~/.claude/{skills,commands,agents}`, `~/.claude/settings.json`, `~/.mcp.json`, user-scoped plugins from `~/.claude/plugins/installed_plugins.json` | User plugins count toward effective score only |
| **Windsurf / Cascade** | `~/.codeium/windsurf/memories/global_rules.md` → `.windsurf/rules/…`, `~/.windsurf/{rules,workflows}/`, `~/.codeium/windsurf/global_workflows/` | Cascade legacy locations; no unsupported MCP/hooks aliases |
| **Cline** | `~/Documents/Cline/Rules/*.md`, `~/.cline/rules/`, `~/.cline/skills/` | Fallback rules: `~/Cline/Rules` |
| **Continue** | `~/.continue/{rules,prompts,mcpServers}/` | Inline rules in `config.yaml` not parsed (v1) |
| **Codex / Antigravity** | `~/.agents/{skills,rules,workflows}/`, `~/.agent/…`, `~/.gemini/rules/`, `~/.codex/{skills,hooks.json,config.toml}`, `~/.agents/AGENTS.md` | |
| **OpenCode** | `$XDG_CONFIG_HOME/opencode/{agents,commands,skills}/`, `opencode.json[c]` | |
| **Zed** | `~/.agents/skills/`, `~/.config/zed/AGENTS.md` or `%APPDATA%\Zed\AGENTS.md`, `~/.zed/commands/` | Personal instructions are mapped to the shared context guide |
| **Kiro** | `~/.kiro/{steering,skills,agents,workflows}/`, `~/.kiro/settings/mcp.json` | Global steering, skills, agents, workflows |
| **GitHub Copilot** | `~/.copilot/{skills,agents,hooks}/` | Personal hooks are recognized; global instructions remain UI/config-managed |
| **Devin Local** | `$XDG_CONFIG_HOME/devin/{rules,skills,agents,workflows,AGENTS.md,hooks.v1.json,mcp_config.json}` | User files map to equivalent project paths for effective score |

See the full scope table in [Metrics & Codes](./metrics-and-codes#scopes).

## Practical examples

### Example 1: Cursor-first repo adds Claude Code

You have a repo with a strong Cursor setup:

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

Your team wants to use Claude Code alongside Cursor. Nothing is required —
the score already counts everything above. To give Claude Code sessions the
same guidance Cursor gets from `.cursor/rules/`, add the Claude-native
equivalents:

- **Directory-scoped guidance**: drop a `CLAUDE.md` in the subdirectories your
  `.mdc` rules were scoped to (nested `CLAUDE.md` files count as scoped rules
  since v0.5.0). Many teams make the root `CLAUDE.md` a one-line pointer to
  `AGENTS.md` — or a symlink — so there's a single source of truth.
- **Hooks**: mirror your gate hook into `.claude/settings.json` (see Example 3).
- **Subagents**: `.claude/agents/reviewer.md` counts toward the same subagent
  check as `.cursor/agents/reviewer.md`.

Either way, Harness Score counts the strongest configuration — adding the
second tool can only maintain or raise the score, never lower it.

### Example 2: Greenfield, multi-tool from day one

You're starting a new project that will use both Cursor and Windsurf. Build once:

1. Write `AGENTS.md` in the root.
2. Create `.cursor/rules/` with your architecture and naming conventions.
3. Mirror the rules that Windsurf needs into `.windsurf/rules/` (plain
   markdown, no `.mdc` frontmatter).
4. Write tests, configure CI, add a linter.
5. Run `npx harness-score` → L2 or higher. Both tools are equally well-supported.

### Example 3: Hooks for safety (multiple tools benefit)

You add a gate hook to block dangerous shell commands. In Cursor's format:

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

Claude Code uses a different config file and event names, but the same script:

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

Harness Score rewards either one in the "Hooks & Guardrails" dimension — gate
events (`beforeShellExecution`, `PreToolUse`) satisfy the gate-hook checks,
and the referenced script must actually exist in the scanned files. The check
does not verify whether Git tracks it. One script, two configs,
both tools protected.

## Scoring logic

The scanner evaluates each dimension via OR semantics, then assigns a single **maturity level** to the repository. The thresholds (mirrored from the scanner's `LEVEL_REQUIREMENTS`):

- **L0 · Unharnessed** → the default; no requirements met.
- **L1 · Documented** → context ≥ 40% (a substantive root guide).
- **L2 · Guided** → context ≥ 60%, skills ≥ 30% **or** hooks ≥ 30%, hygiene ≥ 50%.
- **L3 · Sensing** → sensors ≥ 60% and CI ≥ 50%.
- **L4 · Self-correcting** → hooks ≥ 70% and total score ≥ 80%.

The level applies to the entire repository, not per-tool. This is intentional: your goal is to raise the overall quality of AI-assisted work in your project, regardless of which tool the developer picked. The full model, with rationale per threshold, lives in [the Maturity Model](./maturity-model).

## Migrations and tool changes

If you switch primary tools (e.g., Cursor → Claude Code), the harness transfers gradually and the score never cliff-drops:

1. Add the Claude-native artifacts (nested `CLAUDE.md` files, `.claude/skills/`, `.claude/settings.json` hooks) alongside the existing `.cursor/` config.
2. Run `npx harness-score` → **same level**, because guides, tests, CI, and hygiene are tool-agnostic, and both tools' artifacts satisfy the same checks.
3. Deprecate the old `.cursor/` config when nobody uses Cursor anymore (optional — keeping it costs nothing).
4. Harness Score continues to recognize both — no regression risk.

## Limitations and roadmap

**Current:**

- Plugin support is staggered: **Cursor** (flagship, full audit-and-fix), **Claude Code** (Phase 0, read-only audit), others TBD (see [PLUGINS-ROADMAP.md](https://github.com/paladini/harness-score/blob/main/PLUGINS-ROADMAP.md)).
- The CLI is tool-aware and fully multi-harness: the terminal and markdown reports show a `Detected:` line naming every recognized tool, and `--json` output includes the same list as a `detectedHarnesses` array. Plugins catch up over time.
- Hooks are normalized for Cursor, Claude Code, Copilot, Codex, and Devin. Devin is **detection-only** in the CLI (no plugin yet); the scanner reads supported repository `.devin/` paths and allowlisted Devin Local user paths, not gitignored `.devin/config.local.json`.

## FAQs

**Q: Do I need to configure all supported tools?**

A: No. If you configure Cursor, Harness Score counts it. If you later add Claude Code artifacts, both are recognized — but one well-configured tool is enough to score well.

**Q: If I use only Cursor, can I still share my score?**

A: Yes. The maturity level is a repo-level measure, not a tool-level one. A repository at L3 means "AI-assisted work is well-gated and verified here" — it doesn't specify *which* tool. When you share the badge, it's credible whether your team uses Cursor, Claude Code, or both.

**Q: What if my tool isn't listed?**

A: Open an issue with the tool's config format, and we'll add support. The most reliable path in the meantime is to either (1) use `AGENTS.md` + tool-agnostic sensors (tests, linters, types, CI), which work everywhere, or (2) map your tool's harness artifacts to the ones we already recognize.

**Q: Can I see which tools were detected?**

A: Yes — `npx harness-score --json` includes a `detectedHarnesses` array. A typical CI flow:

Names reflect recognized artifact paths, not verified active use or a complete tool
configuration. Shared paths can identify multiple compatible tools; for example,
`.claude/skills/` identifies Claude Code, Cline, Copilot, and OpenCode. A path such
as `.claude/agents/` is specific to Claude Code.

```yaml
- name: Audit harness maturity
  run: npx harness-score --min-level 3

- name: Fail if no tool-compatible artifact is detected
  run: npx harness-score --json | jq -e '.detectedHarnesses | length > 0'
```

This ensures the maturity gate passes *and* at least one compatible artifact path was recognized (`jq -e` exits non-zero when the expression is `false`).
