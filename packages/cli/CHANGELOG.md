# harness-score

## Unreleased

### Maintenance (dev-only, no release needed)

- Pin the dev dependency `@types/node` to `^18.19.0`, the Node floor in `engines`, so type checking only sees APIs that exist on the oldest supported Node. No change to the published package.
- Dependabot now ignores major updates of `tsup` and `@types/node`. tsup 9 needs Node 22.18 or newer, and the CLI keeps supporting Node 18, so the build and the Node 18 CI job stay as they are. No change to the published package.
- Dev dependencies: `@changesets/cli` 3.1.0 → 3.2.0 and `@types/node` 26.6.11 → 26.6.12 (supersedes Dependabot #166). Build tooling and type definitions only; no change to the published package, runtime behavior or scores.
- Update the dev-only `semver` dependency to 7.8.6 in the lockfile, which fixes a regular-expression denial of service in range parsing ([GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)). `semver` is only reached through `@changesets/cli` and `@arethetypeswrong/cli`, so it is not part of the published package or its runtime dependencies and nothing changes for users.

## 1.16.0

### Minor Changes

- 09ff3b0: Recognize JetBrains Junie as a 13th tool (`junie`). The legacy `.junie/guidelines.md` counts as a context guide (CTX-01/02), and `.junie/AGENTS.md` keeps counting as a nested `AGENTS.md` rule (CTX-03..06), as in 1.15.0; `.junie/rules/*.md` and the legacy `.junie/guidelines/` folder count as always-on rules; `.junie/skills/*/SKILL.md`, `.junie/commands/*.md`, `.junie/agents/*.md` and `.junie/mcp/mcp.json` count as skills, commands, subagents and MCP config. Junie subagents take their name from the file name, so AGT-02 only needs a `description`. Junie's project hooks file (`.junie/config.json`) is ignored by Junie unless passed with `--config-location`, so it is not read. User-level `~/.junie/` folders map to the same paths for the effective score. Part of [#44](https://github.com/paladini/harness-score/issues/44).
- 8da90fe: Recognize Kilo Code as a 14th tool (`kilo`), in place of Roo Code, whose extension shut down on 2026-05-15. `.kilo/rules/*.md` (and legacy `.kilocode/rules/`) count as always-on rules; `.kilo/skills/*/SKILL.md`, `.kilo/commands/*.md` (and legacy `.kilocode/workflows/`), `.kilo/agents/*.md` and the `mcp` key of `kilo.json[c]` or `.kilo/kilo.json[c]` count as skills, commands, subagents and MCP config. Kilo agents are named after their file, so AGT-02 only needs a `description`. Kilo plugins (`.kilo/plugin/`) are code and only identify the tool, like OpenCode's. Part of [#44](https://github.com/paladini/harness-score/issues/44).
- e8a3eb3: Detect Windsurf's legacy Cascade hooks file, `.windsurf/hooks.json`, without scoring it. Cascade was removed from Devin Desktop, whose Devin Local agent runs `.devin/hooks.v1.json` (and offers to migrate Windsurf hooks there), so these hooks may never run; the file only identifies Windsurf and does not count toward HKS-01..05. Part of [#44](https://github.com/paladini/harness-score/issues/44).
- 31955cd: **HKS-03 now accepts declarative guardrails, not only gate hooks.** The check is renamed "Risky operations are gated" and passes on a gate hook (as before) or on a committed permission or sandbox rule that the tool enforces without running repository code: Claude Code `permissions.deny` / `permissions.ask` or `sandbox.enabled: true` in `.claude/settings.json`, Codex `.codex/rules/*.rules` with a `prefix_rule` whose decision is `forbidden` or `prompt`, OpenCode `ask`/`deny` permission rules in `opencode.json(c)` (V2 `permissions` or V1 `permission`, global or per agent), and Kiro `.kiro/settings/sandbox.json` with `"enabled": true`. Points, dimension totals and level thresholds are unchanged, so no score goes down; a repository that already declared such rules but had no gate hook gains HKS-03's 4 points. In the 5,979-repository study corpus, 36 repositories (0.6%) gain 3 to 4 points and 2 move from L3 to L4. Rules kept outside the repository (Kiro `permissions.yaml`, user-level Grok Build rules) are not read. Fixes [#181](https://github.com/paladini/harness-score/issues/181), reported by [@paladini](https://github.com/paladini) from the December 2026 tool-support audit.
- **Scores:** files under `.junie/` (except `.junie/AGENTS.md`, already read as a nested rule), `.kilo/`, `.kilocode/rules/`, `.kilocode/workflows/`, and `kilo.json` or `kilo.jsonc` in any folder, were not read before 1.16.0 (`.junie/playbook.md`, `.junie/config.json` and Kilo plugins only identify the tool). They now go through the same quality checks as every other tool's files, so a repository that already has them can lose points where they fall short: an always-on rule added to rules that are all always-on (CTX-05), a rule over 500 lines (CTX-06), a `SKILL.md` without `name`/`description` front matter (SKL-02) or with a description under 40 characters (SKL-04), a subagent without a `description` (AGT-02), credential-like text in a guide, rule, skill, command or subagent (HYG-06), or credentials or invalid JSON in MCP config such as `.junie/mcp/mcp.json` or `kilo.json` (HYG-04/08; `kilo.jsonc` may hold comments). Repositories without Junie or Kilo files are not affected by this.

### Patch Changes

- A repository whose only nested `AGENTS.md` is `.junie/AGENTS.md` no longer lists Codex and Devin among the detected tools. The file still counts as a nested rule, so scores are unchanged.
- When several hook configs tie on depth, one with a gate hook now wins over one with only feedback hooks, even if the feedback-only config has more events. Before, adding another tool's feedback-only hooks next to a gate-only config swapped HKS-03 (4 pts) for HKS-04 (2 pts). With default rules scores can only go up; a repository that turns `HKS-03` off and has a gate-only and a feedback-only config side by side can lose HKS-04 (2 pts).
- When several hook configs tie on depth and gate/feedback coverage, the one whose hook scripts all exist now wins before the one with more events. Before, adding a second tool's hooks whose script was missing (for example a `.cursor/hooks.json` or a Kiro hook folder with more events next to a working `.claude/settings.json`) could replace a working config and fail HKS-05. Scores can only go up.
- c4bd825: Docs and fix hints now name every supported tool. After 1.15.0 several reference pages still described the 1.14 tool set: the check reference (CTX-03/04/05, SKL-01, SKL-03, AGT-01, HKS-01/03/04, HYG-04), the dimension table in Metrics & Codes, the maturity model's tool list and the multi-harness guide (OR-semantics examples, hook selection rule, the "sparse column" tip that still said Cline and Antigravity hooks are not read, and the user-scope table, which lacked Gemini CLI). All five locales now list the Gemini CLI, Kiro and Grok Build (`.grok/`) paths and the Antigravity, Cline, Gemini CLI and Kiro gate and feedback events. CLI remediation hints for CTX-03, SKL-01, SKL-03, AGT-01 and HYG-04 mention the same paths, and the npm package description no longer calls the scanner "Cursor-flagship, expanding to other tools". Scores and check behavior are unchanged.

## 1.15.0

### Minor Changes

- c4a7d6d: **Hooks: recognize Antigravity and Cline hooks, detect OpenCode plugins.** HKS-01..05 now read Antigravity's `.agents/hooks.json` (named hooks with an optional `enabled` flag; `PreToolUse` is a gate, `PostToolUse` and `Stop` are feedback) and Cline's file-per-event hooks in `.cline/hooks/` and `.clinerules/hooks/` (`PreToolUse`, or `PreToolUse.ps1` on Windows; `PreToolUse` is a gate, `PostToolUse` and `TaskComplete` are feedback). User scope adds `~/.gemini/config/hooks.json`, `~/.cline/hooks/` and `~/Documents/Cline/Hooks/`. OpenCode plugins in `.opencode/plugins/*.{ts,js}` (and `~/.config/opencode/plugins/`) now identify OpenCode, but are not scored as hooks because they are code with no declarative contract. Repositories that only had these hooks can score higher on the Hooks & Guardrails dimension; nothing else changes. Fixes [#178](https://github.com/paladini/harness-score/issues/178), part of [#44](https://github.com/paladini/harness-score/issues/44).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#178](https://github.com/paladini/harness-score/issues/178).
- 44f3799: Recognize Codex custom subagents and rules. Standalone TOML agents in `.codex/agents/*.toml` (and `~/.codex/agents/` for the effective score) now count toward AGT-01, and AGT-02 reads their top-level `name` and `description` keys. Starlark execpolicy files in `.codex/rules/*.rules` (and `~/.codex/rules/`) identify Codex in `detectedHarnesses` but are not scored yet; scoring command-permission rules is tracked in [#181](https://github.com/paladini/harness-score/issues/181). Fixes [#176](https://github.com/paladini/harness-score/issues/176).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#176](https://github.com/paladini/harness-score/issues/176).
- 69aecd8: **Gemini CLI is now a supported tool (`gemini-cli`).** The scanner reads the project files documented by Gemini CLI: hooks and `mcpServers` in `.gemini/settings.json`, subagents in `.gemini/agents/*.md`, custom commands in `.gemini/commands/**/*.toml` (subfolders are namespaces), and skills in `.gemini/skills/*/SKILL.md`. Hooks reuse the matcher-group schema shared with Claude Code: `BeforeTool` counts as a gate (HKS-03), `AfterTool` and `AfterAgent` as feedback (HKS-04), and `$GEMINI_PROJECT_DIR/...` script paths resolve for HKS-05. A `settings.json` without a `hooks` or `mcpServers` key still identifies the tool but is not scored as a hooks or MCP config. Nested `GEMINI.md` files are now attributed to Gemini CLI; a root `GEMINI.md` detects both Gemini CLI and Antigravity, as before. With `--scope user`, `~/.gemini/{skills,commands,agents}/`, `~/.gemini/settings.json` and `~/.gemini/GEMINI.md` are read too. Repositories without `.gemini/` files score the same as before. Fixes [#177](https://github.com/paladini/harness-score/issues/177); part of [#44](https://github.com/paladini/harness-score/issues/44). Thanks to [@paladini](https://github.com/paladini) for reporting this in [#177](https://github.com/paladini/harness-score/issues/177).
- 2e61b78: **Kiro and Grok Build (`.grok/`) support.** Two new tool ids, `kiro` and `grok-build`, read each tool's documented project files through the existing checks (no new check IDs, points or thresholds):
  
  - **Kiro:** steering in `.kiro/steering/*.md` (no front matter means always-on; `inclusion: fileMatch` counts as scoped), skills in `.kiro/skills/*/SKILL.md`, workflows in `.kiro/workflows/*.{json,yaml,yml}`, custom agents in `.kiro/agents/*.{md,json}` (the path is the agent's name, so only a description is required), hooks in `.kiro/hooks/*.json` (`PreToolUse` and `PermissionRequest` count as gates, `PostToolUse`, `PostFileSave`, `Stop` and `SubagentStop` as feedback), and MCP in `.kiro/settings/mcp.json`. `.kiro/specs/`, `.kiro/settings/sandbox.json` and the shared `.agents/skills/` identify Kiro without scoring. User-level `~/.kiro/` steering, skills, agents, workflows and MCP count toward the effective score.
  - **Grok Build terminal UI:** rules in `.grok/rules/*.md` (always-on, since Grok strips rule front matter), skills in `.grok/skills/*/SKILL.md`, and `[mcp_servers.*]` in `.grok/config.toml`. `.grok/hooks/`, `.grok/plugins/` and `.grok/sandbox.toml` identify Grok Build but are not scored until its hooks format is documented. `.cursor/` keeps counting as before.
  
  Reports now print the current tool names: `Cursor / Grok Build`, `Devin Local`, `Windsurf (legacy)`, `Kiro` and `Grok Build (.grok/)`. JSON tool ids are unchanged. Repositories with Kiro or `.grok/` files can score higher; nothing scores lower. Fixes [#180](https://github.com/paladini/harness-score/issues/180), part of [#44](https://github.com/paladini/harness-score/issues/44).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#180](https://github.com/paladini/harness-score/issues/180).

### Patch Changes

- 9886a00: docs: correct the multi-harness support matrix against vendor docs as of December 2026. `.gemini/rules/` and `.zed/commands/` are marked as undocumented paths the scanner still reads; the Windsurf row is labelled as now Devin Desktop; and the sparse-columns tip lists which tools have no scanned hook format. Scanner behavior and scores are unchanged. Closes [#175](https://github.com/paladini/harness-score/issues/175).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#175](https://github.com/paladini/harness-score/issues/175).
- **Adding another tool's hooks can no longer lower HKS-03 or HKS-04.** When several hook configurations sit at the same depth, the scanner now prefers the one that covers a gate (HKS-03) and a feedback hook (HKS-04) before the one with the most events. Before, a Gemini CLI, Kiro, Antigravity or Cline config with more events but no gate could replace a Claude Code config that had one. Kiro keeps one hook per file in `.kiro/hooks/`, so the valid files of that folder are now scored together as one configuration, without `ignored-hook-config` warnings. Repositories with a single hook configuration score the same as before; a repository whose second configuration covers a check the first one missed can only go up.
- 929c978: **Docs: the multi-harness support matrix is now generated from the scanner's registry.** Every path spec in `registry.ts` carries its matrix label, an example path, the vendor page it was checked against and a verified-on date. `npm run docs:matrix` renders the table in all five locales, with a new column linking each tool's vendor docs and the date they were checked, and `npm test` fails when the table drifts from the registry or when a path regex stops matching its documented example. No scanner behavior changes. Fixes [#182](https://github.com/paladini/harness-score/issues/182).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#182](https://github.com/paladini/harness-score/issues/182).
- 49d4e92: **Docs: current tool names and a precise support claim.** The README, npm README, landing page and multi-harness guide (all five locales) now say "Cursor / Grok Build" (Cursor was renamed Grok Build on 2026-11-30 and still reads `.cursor/`) and fold Windsurf/Cascade into "Devin Local (including legacy Windsurf files)" (Windsurf became Devin Desktop on 2026-06-02). The "works across any tool" wording is replaced by what is actually true: native config per supported tool (12 with this release), tool-agnostic checks for any tool that reads `AGENTS.md`, and a link to the dated support matrix for per-tool coverage. No scanner behavior changes. Fixes [#174](https://github.com/paladini/harness-score/issues/174).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#174](https://github.com/paladini/harness-score/issues/174).
- 7c20ea1: **Scanner: widen vendor path specs and attributions.** Rules in Cursor / Grok Build rule subfolders (`.cursor/rules/frontend/x.mdc`) and OpenCode agents in subfolders (`.opencode/agents/team/reviewer.md`) now count. Cline workflows in `.cline/workflows/*.md` and `.clinerules/workflows/*.md` count as commands, and shared `.agents/skills/` now also identifies Cline. Devin Local's legacy `.windsurf/skills/*/SKILL.md` counts as skills. Continue PR checks in `.continue/checks/*.md` and `.agents/checks/*.md` identify Continue but are not scored yet (scoring declarative PR sensors is tracked in [#181](https://github.com/paladini/harness-score/issues/181)). Repos using these paths can only gain points. Fixes [#179](https://github.com/paladini/harness-score/issues/179).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#179](https://github.com/paladini/harness-score/issues/179).
- **Maintenance: a monthly vendor docs review.** On the 1st of each month a workflow opens a "Vendor docs review" issue with a checklist of every supported tool's official docs, so renamed paths and new formats are caught early. A test fails when a tool in the registry has no entry in the checklist. No scanner behavior changes. Fixes [#183](https://github.com/paladini/harness-score/issues/183).

  Thanks to [@paladini](https://github.com/paladini) for reporting this in [#183](https://github.com/paladini/harness-score/issues/183).

## 1.14.0

### Minor Changes

- 89ef6e7: **Team mode: one command for every repository you own.** Pass several paths, or `--repos <dir>` to scan every Git repository directly inside a folder, and get one report for the whole team:
  
  ```bash
  npx harness-score --repos ~/work                 # every Git repo in ~/work
  npx harness-score ./api ./web ./mobile           # an explicit list
  npx harness-score --repos ~/work --md team.md    # a Markdown report to share
  npx harness-score --repos ~/work --min-level 2   # CI: fail if any repo is below L2
  ```
  
  - A table with each repository's level, score and detected AI tools.
  - The level spread (L0 to L4), the average score and the lowest level.
  - **Fixes with the widest reach**: the failing checks that recur across the most repositories, each with its fix, so one change can lift many repos at once.
  - `--json` for dashboards, `--md` for a report you can paste into a doc or issue, and `--min-level` to gate CI on every repository.
  
  Each repository is scanned exactly as a single run scans it, with its own `.harness-score.json`. When repositories configure different gates, pass `--gate` so they are all measured the same way. Still deterministic, local and free: no LLM calls, no network, no account.

## 1.13.2

### Minor Changes

- Compare literal npm script mentions in root instructions with the root package manifest in informational reference reports, without executing commands or treating examples as broken.

  Thanks to [@gabriee7](https://github.com/gabriee7) for contributing this change in [#153](https://github.com/paladini/harness-score/pull/153), built on their reference checker from [#115](https://github.com/paladini/harness-score/pull/115).
- SNS-01 recognizes Rust functions marked with `#[test]` in Cargo projects' `src/` files. `#[cfg(test)]` alone does not count. Crates whose tests live next to their code no longer require a `tests/` directory to receive credit. Attributes inside comments and string literals do not count. This is static evidence, not a guarantee that Cargo discovers or runs a test.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#138](https://github.com/paladini/harness-score/pull/138).

### Patch Changes

- 2bce1e2: Require a Rust `#[test]` function for SNS-01; `#[cfg(test)]` alone no longer earns test evidence.

  Thanks to [@paladini](https://github.com/paladini) for identifying this scoring false positive in [#163](https://github.com/paladini/harness-score/pull/163).
- Make CI-04 remediation reuse a detected Node.js test script and package manager while preserving the general fallback for other repositories.
- Show locations and evidence for a bounded set of ambiguous references in terminal and Markdown reports, so readers can review them without treating examples as broken.

  Thanks to [@gabriee7](https://github.com/gabriee7) for contributing this change in [#150](https://github.com/paladini/harness-score/pull/150), built on their reference checker from [#115](https://github.com/paladini/harness-score/pull/115).
- Clarify that detected harness names reflect recognized artifact paths, including shared paths, and do not establish active tool usage. The detected tools and score are unchanged.

  Thanks to [@diegomfloripa](https://github.com/diegomfloripa) for raising the original question about shared skill paths, which led to [#116](https://github.com/paladini/harness-score/issues/116) and [#155](https://github.com/paladini/harness-score/pull/155).
- Run sticky pull-request comments on GitHub's Node.js 24 action runtime in both GitHub Action entrypoints. Self-hosted runners need GitHub Actions Runner v2.327.1 or later for this step.

  Thanks to [@dependabot](https://github.com/apps/dependabot) for proposing the update in [#42](https://github.com/paladini/harness-score/pull/42).
- Avoid false HKS-05 failures for leading shell environment assignments and recognized output paths.
- Correct HKS-05 evidence and guide text to distinguish filesystem presence from Git-tracked hook scripts.
- Add a documented local example for summarizing recurring findings across complete, comparable JSON reports.
- Add filesystem-level regression cases for reported PHP, Buildkite, and Gradle Kotlin DSL detection gaps, with positive and negative scan outcomes.

  Thanks to [@andersonRogani](https://github.com/andersonRogani) for reporting a PHP detection gap in [#72](https://github.com/paladini/harness-score/issues/72).
  Thanks to [@diegomfloripa](https://github.com/diegomfloripa) for reporting a Buildkite detection gap in [#113](https://github.com/paladini/harness-score/issues/113).
  Thanks to [@romulofreires1](https://github.com/romulofreires1) for reporting a Gradle Kotlin DSL detection gap in [#132](https://github.com/paladini/harness-score/issues/132).
- 7ddd0bd: Clarify the Rust test evidence recognized by SNS-01 across all guide locales.

## 1.12.5

### Patch Changes

- bd26d87: Detect configured tests, linters, formatters, and JVM or Android plugins in Gradle Kotlin DSL projects. Resolve applied plugin aliases and JUnit or Kotlin Test dependencies from the default version catalog, and follow literal directory mappings for declared subprojects.

  Thanks to [@romulofreires1](https://github.com/romulofreires1) for reporting the missing Gradle Kotlin DSL signals.

## 1.12.4

### Patch Changes

- d204a70: Frontmatter values that wrap onto indented lines are now read in full. A skill or subagent `description:` that started on the line after the key read as empty, so SKL-02 and AGT-02 reported it missing, and one that wrapped after a few words was cut to its first line, which could fail SKL-04's 40-character bar. The parser reads indented continuations in plain and quoted values and excludes YAML comments outside the value. A key followed by a list or a nested map still reads as empty.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.3

### Patch Changes

- 1f1b2cd: HYG-02 and HYG-03 now check that `.gitignore` really ignores each env file. Before, any line starting with `.env` counted, so a `.gitignore` listing only `.envrc` or `.env.local` passed both checks, and a committed `.env` was reported as covered. Patterns now follow gitignore rules (wildcards, `**`, root-anchored `/.env`, `!` negation and ignored directories), and HYG-03 names the env files that no pattern matches.

  HYG-03 also reads the git index (including split and sparse indexes) and fails on env files git already tracks, since `.gitignore` doesn't untrack a committed file. If the scan root is in a git repository whose index can't be read or fails its checksum, HYG-03 fails instead of trusting `.gitignore`. Scan contexts expose this as an optional `ScanContext.isTracked()`.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.2

### Patch Changes

- 15b7f1b: CI-04 now recognizes every main config name lefthook reads: `lefthook` or `.lefthook` with a `.yml`, `.yaml`, `.toml`, `.json` or `.jsonc` extension at the root, and the undotted `lefthook.<ext>` names in `.config/`. Before, only `lefthook.yml` and `.lefthook.yml` counted. The evidence now names the file that was found.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
- e25494d: CTX-02 no longer counts `#` comment lines inside code blocks as headings. An AGENTS.md with no real headings but a fenced shell snippet such as `# install` used to pass the "≥2 headings" bar. Headings are now read with the same Markdown scanner the reference check uses, so code blocks, HTML comments and frontmatter are skipped, and setext headings (a line underlined with `===` or `---`) also count.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
- 67c774f: HYG-07 now accepts `pdm.lock` and `pylock.toml` (the PEP 751 standard lockfile) for Python projects, and `npm-shrinkwrap.json` for Node projects. Before, a project locked with one of these failed with "Manifest present but no lockfile". npm v12 no longer reads `npm-shrinkwrap.json`, so it only locks installs on npm 11 and earlier; the check catalog notes this.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
- 677a18e: SNS-04 now recognizes every config file name Prettier documents, including `.prettierrc.json5`, `.prettierrc.mjs` and the TypeScript forms (`.prettierrc.ts`, `prettier.config.mts`, and so on). Before, these only passed when `prettier` was also listed in the root `package.json`, which misses monorepo packages and non-Node repos.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.1

### Patch Changes

- ade2841: HYG-08 now accepts each MCP client's documented secret syntax, not only `${VAR}`: `${VAR:-}` (Claude Code), `${env:VAR}` (Cursor, VS Code), `${input:id}` (VS Code), `{env:VAR}` (OpenCode), and `${{ secrets.NAME }}` (Continue). Codex keys such as `bearer_token_env_var` hold a variable name, and VS Code `inputs` only declare prompts, so neither is read as a literal credential anymore. A non-empty `${VAR:-value}` fallback on a credential still fails, since the fallback is a committed literal.

  Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.

## 1.12.0

### Minor Changes

- 37b0930: Detect Buildkite YAML pipelines and inspect their `command` and `commands` steps for CI test and lint checks.


  Thanks to [@diegomfloripa](https://github.com/diegomfloripa) for reporting this false negative.

## 1.11.0

### Minor Changes

- 61f4ab4: Add an opt-in reference check. `harness-score --references` (or `score(root, { references: true })`) verifies that the files, directories, glob patterns and Markdown anchors cited in `AGENTS.md`/`CLAUDE.md`/`GEMINI.md` (plus a root `AGENT.md` or `AGENTS.local.md`, the same project guides CTX-01 accepts), scoped rules, skills and OpenSpec documents exist in the repository, and reports each occurrence with its position and one of five states: consistent, inconsistent, not evaluable, not supported or ambiguous. A missing target is inconsistent only when a Markdown link or a rule scope field names it; a missing path written in inline code or a code block is ambiguous, because code does not show that the path is meant as a target. A missing anchor is not supported when an `<a name>` or `<a id>` tag declares it, and inconsistent otherwise. The result is informational: it appears as a separate terminal and Markdown section and as the optional `references` field of the JSON report, and it never changes the score, the level, the checks or the exit code. Without the flag the output is unchanged. The same section also recognizes an OpenSpec structure and reports three independent properties: whether the structure exists, whether each active document has minimum content, and the states of the references those documents contain; archived changes are counted but not assessed. Every outcome carries a documented rule id (exported as `RULES`), and `packages/cli/REFERENCE-CHECK.md` specifies the exact behavior.


  `ScanContext` gains two optional read-only methods: `hasDirectory(relPath)` reports whether any scanned file lives under a directory (empty directories are not detected), and `matchingGlob(pattern)` returns the scanned files matching a glob (literal segments, `*`, `?` and `**`), or `null` for unsupported syntax such as negation, braces or character classes. Both are optional, so existing implementations of `ScanContext` keep compiling.


  Thanks to [@gabriee7](https://github.com/gabriee7) for contributing this change.

## 1.10.0

### Minor Changes

- e48b57c: Count newly recognized project and user-level configuration files from Copilot, Cline, Devin Local, Codex, OpenCode, and Zed toward their matching existing checks, so equivalent harness setups can earn the same points. Preserve documented legacy paths; the checks, point values, dimensions, and maturity thresholds stay unchanged.

## 1.9.0

### Minor Changes

- 4599f57: Improve the JSR package's generated API documentation and TypeScript declarations, document Deno usage, and test the published source entrypoints with Deno and Bun. Expand npm search keywords for supported coding-agent ecosystems.

## 1.8.5

### Patch Changes

- c3c6d1e: Recognize oxfmt as a formatter. SNS-04 accepts `.oxfmtrc.json`, `.oxfmtrc.jsonc`, `oxfmt.config.ts`, `oxfmt.config.mts`, and `oxfmt` in the root `package.json` dependencies.


  Thanks to [@jirayusueb](https://github.com/jirayusueb) for contributing this change.

## 1.8.4

### Patch Changes

- 165e6b9: Document the GitHub Dependency Review workaround for SHA-pinned Actions with unknown license metadata. Thanks to [@pavel-kalmykov](https://github.com/pavel-kalmykov) for reporting the issue.

## 1.8.3

### Patch Changes

- ca08b79: Allow repositories to opt exact paths back into scans when useful harness configuration lives inside normally skipped generated directories, and detect `.githooks/pre-commit` hooks.

  Thanks to [@renatospaka](https://github.com/renatospaka) for reporting this issue.

## 1.8.2

### Patch Changes

- 9e8b0cb: Limit CI test and static-check detection to executed commands, ignoring workflow labels.

  Thanks to [@paladini](https://github.com/paladini) for reporting this issue.

## 1.8.1

### Patch Changes

- 6f5ff5a: Recognize Node's built-in test runner (`node:test`) as a configured test runner for SNS-01, including repositories with no package.json. When test files exist without a runner, SNS-01 names them instead of claiming that no runner was found.

  Thanks to [@lglucas](https://github.com/lglucas) for reporting this.

## 1.8.0

### Minor Changes

- 99eb3f4: HYG-05 is not applicable when a repository has no LICENSE file and the root `composer.json` or `package.json` `license` is `proprietary` or `UNLICENSED`. HYG-08 is not applicable when the repository has no MCP config. Not-applicable checks stay in the report with `checks[].applicable: false` and drop out of the score numerator and denominator. Adopting MCP later, or removing a closed-source license declaration, shows up in `--diff` as an applicability change.

  Thanks to [@andersonRogani](https://github.com/andersonRogani) for reporting this.

## 1.7.5

### Patch Changes

- 3be2590: Recognize Astral ty as a Python type checker. SNS-03 accepts `ty.toml` and `[tool.ty]` tables (including nested projects), and CI-03 accepts `ty check` in CI, including `uv run` and `uvx`.

  Thanks to [@hiagot](https://github.com/hiagot) for contributing this change.

## 1.7.4

### Patch Changes

- 77dc691: No scanner changes. Corrects release attribution for the Claude Code context scoring fix ([#80](https://github.com/paladini/harness-score/issues/80)).

  Thanks to [Renato Spakauskas](https://www.linkedin.com/in/renatospakauskas/) for originally reporting this via LinkedIn. Thanks to [@paladini](https://github.com/paladini) for release maintenance.

## 1.7.3

### Patch Changes

- 6d4d281: Treat Claude Code `.claude/CLAUDE.md` and `.claude/AGENTS.md` as project guides (CTX-01/02) instead of scoped rules, and recognize `.claude/rules/**/*.md` for CTX-03..06 with optional `paths` frontmatter.

  **Score impact:** Repositories whose only rule-like file was `.claude/CLAUDE.md` or `.claude/AGENTS.md` lose 11 context points and can drop from L4 to L1; guide credit remains via CTX-01. Repos with `.claude/rules/` or nested context files in code directories keep or gain rule points.

  Thanks to [Renato Spakauskas](https://www.linkedin.com/in/renatospakauskas/) for originally reporting this via LinkedIn ([#80](https://github.com/paladini/harness-score/issues/80)). Thanks to [@paladini](https://github.com/paladini) for filing the GitHub issue and shipping the fix.

## 1.7.2

### Patch Changes

- 251d254: Recognize Claude Code and Cursor plugin default layouts when scanning a plugin repository root (`.claude-plugin/plugin.json` or `.cursor-plugin/plugin.json`), and include user-scoped Claude Code plugin installs from `~/.claude/plugins/installed_plugins.json` in the effective score when `--scope user` is enabled.

  Thanks to [@almerindo](https://github.com/almerindo) for reporting this.

## 1.7.1

### Patch Changes

- 19feb7d: Recognize PHP sensor tooling (PHPUnit/Pest, PHPStan/Psalm, PHPCS/Rector, Pint/PHP-CS-Fixer) and resolve Composer script bodies when inspecting CI workflows.

  Thanks to [@andersonRogani](https://github.com/andersonRogani) for reporting the gap and suggesting detection signals in issue #72.

## 1.7.0

### Minor Changes

- 5bebb05: Recognize Devin skills (`.devin/skills/*/SKILL.md`) and hooks (standalone `.devin/hooks.v1.json` or the `hooks` key in `.devin/config.json`), including event validation, config precedence, and `${DEVIN_PROJECT_DIR}` script path resolution.

  Thanks to [@diegoflassa](https://github.com/diegoflassa) for contributing this
  change.

## 1.6.5

### Patch Changes

- c1f6b16: Skip `.devbox/` during scans. Devbox provisions this directory with binary
  symlinks (e.g. `.devbox/bin/devbox`) that resolve outside the repo root,
  which previously made the whole scan report incomplete via
  `outside-root-symlink`.

  Thanks to [@PAHJunior](https://github.com/PAHJunior) for contributing this
  fix.

## 1.6.4

### Patch Changes

- Synchronize the compact check catalog with the implemented Harness Score weights in English,
  Portuguese, Spanish, Simplified Chinese, and Hindi. Documentation tests now protect check
  weights, complete table rows, dimension totals, detailed catalog headings, overall totals,
  and maturity thresholds across all five locales.

## 1.6.3

### Patch Changes

- 4212dab: Detect Forgejo Actions workflows in `.forgejo/workflows/` for CI checks.

## 1.6.2

### Patch Changes

- 9b55d4f: Detect Google Cloud Build CI configurations under `cloudbuild/` for CI checks.

## 1.6.1

### Patch Changes

- 7124092: Detect non-GitHub CI configuration files in nested workspace projects. Thanks
  to [@felipecontratres-gupy](https://github.com/felipecontratres-gupy) for
  reporting the issue and contributing the initial fix.
  Thanks also to [@dbtorrico](https://github.com/dbtorrico) for catching the
  guide locale parity gap and providing translation suggestions.

## 1.6.0

### Minor Changes

- 22767b4: Scan the complete repository tree without a production depth cap, raise the
  file-count fuse to 1,000,000, and decide incomplete-scan failures from the
  selected gate while preserving authoritative maturity outputs. Discovered
  paths that cannot be inspected and symlinks that escape the scan root now also
  make the affected snapshot incomplete.

## 1.5.3

### Patch Changes

- 0007d96: Fail closed when repository or effective-scope filesystem walks are incomplete, with deterministic verdict reasons, diagnostic-only provisional output, and safe CLI, badge, diff, and GitHub Action behavior.
- 653de57: Recognize supported tool directories as scan roots, select hook configurations deterministically,
  and validate the current Claude Code event and handler contract with forward-compatible warnings.

## 1.5.2

### Patch Changes

- 98e1127: Credit Birgitta Böckeler (not Martin Fowler) for the harness engineering articles, and fix related secondary attributions.
- 9959ce8: Keep the navigation header legible after scrolling in dark mode.

## 1.5.1

### Patch Changes

- Prepare the GitHub Action for its Marketplace launch with concise metadata,
  version-aligned execution, hardened input handling, stable `v1` usage, and an
  end-to-end CI smoke test.
- Keep the CLI, JSR manifest, lockfile, and both GitHub Action entrypoints
  version-aligned automatically during future releases.

## 1.5.0

### Minor Changes

- cbc7b98: Add ESLint-flavored team customization to `.harness-score.json`: `extends` (named, maintainer-curated presets) and `rules` (per-check severity override, `"off"` or `"error"`). Ships one built-in preset, `no-hooks`, for environments where local hook execution is disallowed by policy.

  Excluded checks are removed from both the numerator and denominator of their dimension's score — never penalized, never silently hidden. If a preset excludes every check in a dimension a maturity-level requirement depends on, that level is now correctly reported as `capped` (with a `capReason`) instead of showing a misleading "0%, keep trying" gap — L4 in particular is definitionally tied to the Hooks & Guardrails dimension, so a repo under `no-hooks` can climb every other dimension freely but stays capped at L3.

  New additive `Report` fields: `preset` (what customization was actually applied), `checks[].severity`, `dimensions[].applicable`, `level.capped`/`level.capReason`. `--diff` gains a `presetChanged` flag mirroring the existing `maturityModelChanged`.

## 1.3.3

### Patch Changes

- bed0c5c: Improve navigation contrast and control colors in the dark theme.
- 6c80f21: Add the Harness Maturity Showcase to the shared documentation navigation.
- 1fc1a2e: Expose the GitHub Action at the repository root so dependency-review can resolve the repository's MIT license.
- 71a4f70: Align the documentation header with the Harness Maturity Showcase product shell.

## 1.3.2

### Patch Changes

- Fix the v1.3.1 release foot-gun: `sync-version.mjs` now biome-formats `jsr.json` after rewriting it (so release commits stay CI-green), and `package.json` uses npm 11's canonical `bin` / `repository.url` forms so Trusted Publishing no longer warns that the CLI bin was "invalid and removed".

## 1.3.1

### Patch Changes

- 4f4d771: Extend `--scope user` allowlist to cover all multi-harness tools with documented global paths (Windsurf, Cline, Continue, Zed, Antigravity), including path aliases where tools store globals outside the repo layout.

## 1.3.0

### Minor Changes

- 64bee8d: Add harness scope configuration (`.harness-score.json`, `--scope`, `--gate`) with dual maturity/effective scores and global user-level overlay scanning.

## 1.2.0

### Minor Changes

- aa4b498: Add Hindi (`hi-IN`) documentation locale with full guide translation and VitePress i18n wiring. Includes previously unreleased zh-CN docs locale from the same release train.

## 1.1.0

### Minor Changes

- Fix `HKS-05` (hook scripts exist in the repository) to resolve both Claude Code interpolation forms for hook command paths:
  - **Unbraced `$VAR/...` form:** `hookCommandPathsResolve` only stripped the braced `${VAR}/...` prefix before checking whether a hook command references a committed file. The unbraced form (`$CLAUDE_PROJECT_DIR/.claude/hooks/setup.sh`) is equally valid Claude Code syntax and was reported as a missing script even when the file exists and is committed — a false negative costing 2 points.
  - **`node_modules/.bin/` binaries:** a hook command referencing a package-manager-installed binary (e.g. `${CLAUDE_PROJECT_DIR}/node_modules/.bin/block-no-verify`) is now treated as resolved. These are populated by `npm install`, not scripts a repository is expected to commit — the previous "commit the script" remediation didn't apply to them.
- Add full VitePress guide translations in English (default), Portuguese (Brazil), and Latin American Spanish, with translated landing pages and language switcher on home and guide.

## 1.0.0

### Major Changes

- **Harness Score 1.0.0** — first stable major release.

  Harness Score is now a general-purpose harness-maturity platform, not a
  Cursor-specific tool: one scan scores the harness a repository builds for
  Cursor, Claude Code, Windsurf, Cline, Continue, Codex, and other AI coding
  tools, with OR semantics across equivalent artifacts.

  With 1.0, the public surface is stable under semantic versioning:

  - Check IDs (`CTX-01` … `HYG-08`) are stable identifiers.
  - The `Report` JSON shape (`--json` and the typed programmatic API) only
    gains fields in minors; removals/renames are major.
  - CLI flags and exit codes (`0` pass, `1` gate failure, `2` usage error)
    are stable.
  - Maturity-model evolution (new checks, point totals, thresholds) ships in
    minor versions and is flagged by `--diff`'s `maturityModelChanged`.
  - The determinism invariants — zero LLM calls, zero network access, zero
    runtime dependencies, same input ⇒ same output — are permanent.

  No breaking changes relative to v0.6.0: scores, output shapes, and flags are
  identical. The major bump marks API stability, not disruption.

## 0.6.0

### Minor Changes

- 0e35129: Surface detected harnesses in the human-readable reports. The terminal report
  gains a `Detected: Cursor, Claude Code` line under the maturity header and the
  markdown report gains a `**Detected harnesses:**` line — the same list `--json`
  has exposed as `detectedHarnesses` since v0.4.0, now visible without parsing
  JSON. New public exports: `TOOL_DISPLAY_NAMES` and `toolDisplayName()` from the
  harness registry. Reports with an empty list (no tool configured) render
  exactly as before.

## 0.5.0

### Minor Changes

- 5f55685: Fix three multi-harness equivalence gaps found by field-testing v0.4.0 against a corpus of differently-shaped repositories:

  - **Hooks (regression fix):** a hook-less `.claude/settings.json` (e.g. permissions only) no longer shadows a fully-configured `.cursor/hooks.json` — of all parseable hooks configs, the one with the most registered events now wins, so adopting a second tool can never lower HKS-02…05.
  - **CTX-04:** `.continue/rules/*.md` without frontmatter now pass at the repository root too (the path check previously only matched in subdirectories).
  - **CTX-03/04/05 (scoring change, minor):** nested context files (`AGENTS.md`/`CLAUDE.md`/`GEMINI.md` in subdirectories) now count as scoped rules — they are the directory-scoped rules mechanism of Claude Code, Codex, and Gemini. A fully-harnessed Claude Code repository can now progress past L1 without any `.cursor/` paths.

## 0.4.0

### Minor Changes

- 6c7a64b: Migrate the build to tsup (smaller, bundled `dist/`, an explicit `"types"` field and `"types"` export condition), memoize `ctx.matching()` for a measurable scan-time win on large repositories, and add packaging-level type/exports verification (`attw`, a consumer-facing type smoke test) to CI. No public API or output changes — verified against a golden-output regression snapshot and an external-consumer `npm pack` smoke test.
- f3ad4b6: Rename public terminology from "rubric" to **maturity model** (aligned with DORA/SAMM/CMMI framing). Breaking API rename: `ReportDiff.rubricChanged` → `maturityModelChanged`. Issue template `rubric_change.yml` → `check_change.yml`; test `rubric-sync.test.ts` → `maturity-sync.test.ts`.
- b879862: Recognize equivalent AI harness artifacts across Cursor, Windsurf, Claude Code, Codex/Antigravity, OpenCode, Cline, Continue, Copilot instructions, and Zed using OR semantics — a single configured tool is enough to satisfy existing checks without requiring `.cursor/` paths.

### Patch Changes

- f3ad4b6: Reconcile the two plugin generators that collided when #18 and #13 merged: registry-derived path hints now live in the generated `plugins/shared/tool-paths.mjs`, the hand-maintained `plugins/shared/tools.mjs` imports its paths from it, and `npm run plugins:sync-check` (previously shadowed by a duplicate script key) runs both sync gates.
