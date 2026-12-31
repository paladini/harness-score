# Metrics & Codes Reference

Dense cheat sheet for everything `harness-score` reports: scores, scopes,
levels, dimensions, check IDs, configuration keys, CLI flags, Action inputs,
and JSON fields. Remediation recipes live in
[chapter 8 — Measure & Improve](./measure-and-improve#the-check-catalog).

## Scores: maturity vs effective

| Code | What it includes | Used for |
|---|---|---|
| **maturity** | Repository files only (`scopes: repo`) | Default CI gate, badge, `--min-level`, official team maturity |
| **effective** | Repo ∪ configured global/extra scopes | Local “what the agent sees on this machine” when user/system harness is enabled |

When no extra scopes are configured, `effective` equals `maturity` (same level,
score, and checks). The report always includes both blocks for stable JSON.

Set which score gates CI with `gate` in config, `--gate`, or the Action `gate`
input (`maturity` default).

## Scopes

| Scope | Meaning | What is scanned |
|---|---|---|
| `repo` | Always on | The directory you pass to `harness-score` (default `.`). When the scan root is a Claude Code or Cursor **plugin repository** (`.claude-plugin/plugin.json` or `.cursor-plugin/plugin.json` at the root), default plugin `skills/`, `commands/`, `agents/`, and `hooks/hooks.json` count like `.claude/...` / `.cursor/...`. |
| `user` | Opt-in | Allowlisted user-level paths mapped to repo-relative shapes: `~/.cursor/*`, `~/.claude/*`, user-scoped Claude Code plugins from `~/.claude/plugins/installed_plugins.json`, `~/.codeium/windsurf/*` (Windsurf global rules alias), `~/Documents/Cline/Rules` → `.clinerules/`, `~/.continue/{rules,prompts}`, `~/.agents/*`, `~/.zed/commands`, `~/.config/opencode/agents`, global MCP/hooks configs, etc. See [multi-harness — user-scope by tool](./multi-harness#user-scope-by-tool). **Not included:** Copilot global (repo-only), Continue inline rules in `config.yaml`, IDE-only Cursor User Rules, Cursor user plugin cache (v1). |
| `system` | Opt-in | Reserved for validated system-wide installs (minimal in v1) |
| `extraRoots` | Opt-in | Additional directories (relative or absolute) whose tree mirrors harness layout — e.g. a shared team harness checkout |

Project files **win** over overlay paths on conflict (same relative path).

**Not scanned:** Cursor User Rules stored only in the IDE UI (not on disk),
arbitrary home-directory walks, or secrets content in evidence strings.

## Levels (L0–L4)

Official level names apply to **maturity** unless you set `gate: effective`.

| Level | Name | Requirements (all previous levels +) |
|---|---|---|
| L0 | Unharnessed | — |
| L1 | Documented | context ≥ 40% |
| L2 | Guided | context ≥ 60%; skills ≥ 30% **or** hooks ≥ 30%; hygiene ≥ 50% |
| L3 | Sensing | sensors ≥ 60%; ci ≥ 50% |
| L4 | Self-correcting | hooks ≥ 70%; total ≥ 80% |

Full narrative: [The Maturity Model](./maturity-model).

## Dimensions

| ID | Title | Max pts | Measures |
|---|---|---|---|
| `context` | Context & Guides | 20 | AGENTS.md, scoped rules, README |
| `skills` | Skills & Commands | 17 | Skills, commands/workflows, subagents |
| `hooks` | Hooks & Guardrails | 14 | Hook configurations of Cursor, Claude Code, Copilot, Codex, Devin, Antigravity, Cline, Gemini CLI, and Kiro |
| `sensors` | Sensors & Feedback | 20 | Tests, linter, types, formatter |
| `ci` | CI Feedback | 14 | Pipeline, pre-commit |
| `hygiene` | Hygiene & Safety | 23 | .gitignore, secrets, lockfile, license, MCP hygiene |

**Total:** 108 points when every check applies. A scan's `score.max` is lower when a check is not applicable (`checks[].applicable` is `false`) or set to `"off"`.

## Check catalog

Stable IDs — linked to remediation in [Measure & Improve](./measure-and-improve#the-check-catalog).

### Context & Guides

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| CTX-01 | 4 | Root `AGENTS.md`, `CLAUDE.md`, or `GEMINI.md`, or `.claude/CLAUDE.md` / `.claude/AGENTS.md`, or Junie's legacy `.junie/guidelines.md` | [ctx-01](./measure-and-improve#ctx-01) |
| CTX-02 | 3 | Context file has ≥20 meaningful lines and ≥2 headings | [ctx-02](./measure-and-improve#ctx-02) |
| CTX-03 | 4 | At least one scoped rule file (any supported tool), `.claude/rules/**/*.md`, or nested context file in a code subdirectory | [ctx-03](./measure-and-improve#ctx-03) |
| CTX-04 | 3 | Every rule declares activation metadata in frontmatter | [ctx-04](./measure-and-improve#ctx-04) |
| CTX-05 | 2 | Not every rule is blanket always-on | [ctx-05](./measure-and-improve#ctx-05) |
| CTX-06 | 2 | No single rule file exceeds 500 lines | [ctx-06](./measure-and-improve#ctx-06) |
| CTX-07 | 1 | `README.md` at repository root | [ctx-07](./measure-and-improve#ctx-07) |
| CTX-08 | 1 | No legacy `.cursorrules` without modern scoped rules | [ctx-08](./measure-and-improve#ctx-08) |

### Skills & Commands

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| SKL-01 | 4 | At least one `SKILL.md` under a recognized skills directory | [skl-01](./measure-and-improve#skl-01) |
| SKL-02 | 3 | Every skill has `name:` and `description:` in frontmatter | [skl-02](./measure-and-improve#skl-02) |
| SKL-03 | 3 | Command/workflow files exist for any supported tool | [skl-03](./measure-and-improve#skl-03) |
| SKL-04 | 2 | Skill descriptions are ≥40 characters | [skl-04](./measure-and-improve#skl-04) |
| AGT-01 | 3 | At least one subagent markdown file | [agt-01](./measure-and-improve#agt-01) |
| AGT-02 | 2 | Every subagent has `name:` and `description:` frontmatter | [agt-02](./measure-and-improve#agt-02) |

### Hooks & Guardrails

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| HKS-01 | 4 | A hooks config from any supported tool (e.g. Cursor, Claude Code, Copilot, Codex, Gemini CLI, Kiro) exists and parses | [hks-01](./measure-and-improve#hks-01) |
| HKS-02 | 2 | Hook events and typed handlers are structurally valid; unknown valid events warn | [hks-02](./measure-and-improve#hks-02) |
| HKS-03 | 4 | A gate-class hook or a declarative deny/ask/sandbox rule | [hks-03](./measure-and-improve#hks-03) |
| HKS-04 | 2 | A feedback-class hook is registered (post-edit/tool) | [hks-04](./measure-and-improve#hks-04) |
| HKS-05 | 2 | Script/input paths in executables and args exist; leading environment assignments and recognized output options are excluded | [hks-05](./measure-and-improve#hks-05) |

### Sensors & Feedback

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| SNS-01 | 6 | Test runner configured (`package.json` script, pytest, phpunit.xml, pest, go test, Rust `#[test]` functions, node --test, …) | [sns-01](./measure-and-improve#sns-01) |
| SNS-02 | 5 | Linter configured (eslint, biome, ruff, phpcs, rector, golangci-lint, …) | [sns-02](./measure-and-improve#sns-02) |
| SNS-03 | 4 | Type checking configured (tsconfig, mypy, pyright, ty, phpstan, psalm, …) | [sns-03](./measure-and-improve#sns-03) |
| SNS-04 | 3 | Formatter configured (prettier, oxfmt, black, pint, php-cs-fixer, gofmt, …) | [sns-04](./measure-and-improve#sns-04) |
| SNS-05 | 2 | At least one test file exists in the tree | [sns-05](./measure-and-improve#sns-05) |

### CI Feedback

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| CI-01 | 4 | CI pipeline file present (GitHub Actions, GitLab CI, …) | [ci-01](./measure-and-improve#ci-01) |
| CI-02 | 4 | CI executes test commands (phpunit, pest, …; resolves referenced Composer script bodies; ignores step labels) | [ci-02](./measure-and-improve#ci-02) |
| CI-03 | 3 | CI executes lint or typecheck commands (phpstan, pint, phpcs, …; resolves referenced Composer script bodies; ignores step labels) | [ci-03](./measure-and-improve#ci-03) |
| CI-04 | 3 | Pre-commit or git hook tooling installed | [ci-04](./measure-and-improve#ci-04) |

### Hygiene & Safety

| ID | Pts | Analyzes exactly | Remediation |
|---|---|---|---|
| HYG-01 | 2 | `.gitignore` present | [hyg-01](./measure-and-improve#hyg-01) |
| HYG-02 | 3 | `.gitignore` covers environment files | [hyg-02](./measure-and-improve#hyg-02) |
| HYG-03 | 4 | No unprotected `.env` files (without `.env.example` pattern) | [hyg-03](./measure-and-improve#hyg-03) |
| HYG-04 | 4 | MCP JSON configs contain no inline credential patterns | [hyg-04](./measure-and-improve#hyg-04) |
| HYG-05 | 2 | `LICENSE` file present | [hyg-05](./measure-and-improve#hyg-05) |
| HYG-06 | 2 | No credential-like signatures in harness markdown/JSON | [hyg-06](./measure-and-improve#hyg-06) |
| HYG-07 | 3 | Dependency lockfile committed | [hyg-07](./measure-and-improve#hyg-07) |
| HYG-08 | 3 | MCP configs use env interpolation for secrets | [hyg-08](./measure-and-improve#hyg-08) |

## Configuration file (`.harness-score.json`)

Optional JSON at the scan root (strict schema — unknown keys error):

```json
{
  "scan": {
    "includePaths": ["build/ci"],
    "exclude": ["test/fixtures"]
  },
  "scopes": {
    "user": false,
    "system": false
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

| Key | Type | Default | Meaning |
|---|---|---|---|
| `scopes.user` | boolean | `false` | Include user-level harness overlay |
| `scopes.system` | boolean | `false` | Include system-level overlay |
| `extraRoots` | `{ id, path }[]` | `[]` | Extra harness trees merged into effective |
| `scan.includePaths` | `string[]` | `[]` | Exact repo-relative files/directories to scan inside normally skipped directories; no globs |
| `scan.exclude` | `string[]` | `[]` | Exact repo-relative files/directories hidden from every check (for example test fixtures); no globs. Available from 1.21.0 |
| `gate` | `"maturity"` \| `"effective"` | `"maturity"` | Which score `--min-level` uses |
| `extends` | `string[]` | `[]` | Named presets to apply (see below) |
| `rules` | `Record<checkId, severity>` | `{}` | Per-check severity override, applied after every preset in `extends` |
| `reportOnly` | boolean | `false` | When `true`, a level below `--min-level` is reported but does not fail the run. See [report-only repositories](./measure-and-improve#report-only) |

Precedence: **CLI flags → Action inputs → config file → defaults**. `scan.includePaths`, `extends`, and `rules` are configured in the config file; use `--config <path>` to point at a `.harness-score.json` that sets them. The GitHub Action reads the same config file.

`scan.includePaths` accepts exact paths relative to the repository root, using `/` separators. A path can name a file or directory; selected directories include descendants recursively. Paths cannot be absolute, contain `..`, or use globs. Missing paths are ignored. The default exclusions still apply everywhere outside the selected paths, and the effective list is shown in reports and compared with baselines.

`scan.exclude` hides exact paths (a file or a whole directory) from every check, using the same path rules as `scan.includePaths`; a path cannot be in both lists. Use it for fixtures and vendored samples that contain harness files which are not yours. _Available from 1.21.0._ Excluding is visible, never silent: when it is set, every report lists the excluded paths and the checks whose result they changed (`scan.exclude.changedChecks` in JSON, for example `CTX-07 (pass → fail)`), or says that no result changed. Excluded paths also count as a scan setting that differs from a baseline. The credential checks (`HYG-03`, `HYG-04`, `HYG-06`, `HYG-08`) always look at every path, so an exclusion can never hide a leaked secret.

### Team customization: `extends` and `rules` {#team-customization}

Borrowed straight from ESLint's own vocabulary, because it's a vocabulary most teams already know:

- **`rules`** overrides a single check's severity by ID: `"HYG-05": "off"`. Severity is `"off"`, `"warn"` or `"error"`. `"error"` is the implicit default for every check. `"off"` removes the check from **both** the numerator and the denominator of its dimension's score (it's structurally excluded, never scored as a failure). `"warn"` scores the check exactly like `"error"`, so scores and levels stay comparable between repositories, and only marks it advisory: reports, SARIF and Code Quality label it a warning. A required policy check at `warn` still counts. _`"warn"` is available from 1.21.0; older versions reject it._
- **`extends`** applies a named, maintainer-curated preset — a versioned, PR-reviewed bundle of `rules` overrides, not a free-form per-repo waiver. This preserves the same governance that already protects the check catalog: proposing a new preset goes through review (see [CONTRIBUTING.md](https://github.com/paladini/harness-score/blob/main/CONTRIBUTING.md#proposing-a-preset)), not a silent local opt-out. Presets in `extends` are applied in array order, and any explicit `rules` entry always wins over a preset.

Every check excluded by `extends`/`rules` is always disclosed — in the terminal output (`Preset: ...` line), in the Markdown report (`**Preset:**` line and a `➖` status in the checks table), and in `--json`'s `preset` field — never silently hidden behind a flag.

One exception, on purpose: `HYG-03`, `HYG-04`, and `HYG-06` — the checks that detect actively leaked or exposed credentials — can never be set to `"off"`, from either `rules` or a preset. Everything else in this config format leans on disclosure and PR review for integrity; these three are the one place that isn't negotiable.

#### Built-in presets

| Preset | Effect | Why |
|---|---|---|
| `no-hooks` {#preset-no-hooks} | Sets `HKS-01`–`HKS-05` (the whole Hooks & Guardrails dimension, 14 of 108 points) to `"off"` | For environments where local hook script execution is disallowed by policy — locked-down dev containers, regulated orgs, shared runners without permission to install hooks. Guardrails there are enforced in CI only. |

Excluding an entire dimension has one honest consequence worth knowing up front: because **L4 · Self-correcting** is *defined* by runtime guardrail hooks (see the [Maturity Model](./maturity-model)), a repository under `no-hooks` can never reach L4 — the level becomes **capped**, not "failed." `report.level.capped` is `true` and `report.level.capReason` explains why; every other dimension's score is completely unaffected. This is the scanner staying honest about what "self-correcting" means, not a penalty for excluding hooks.

## CLI flags (scan configuration)

Repository maturity discovery has no production depth cap. It includes tracked,
untracked, and ignored files after skipping known dependency and generated
directories. `file-count-limit` represents an emergency 1,000,000-file fuse for
the repository scan; bounded user and extra-root overlays can still report
`depth-limit`. A discovered path that cannot be inspected when a check requests
it reports `unreadable-path`; intentionally skipped bodies above 512 KiB do not.
Internal symlinks are followed and deduplicated, while a target outside the scan
root reports `outside-root-symlink` and is not traversed or read.

| Flag | Meaning |
|---|---|
| `--config <file>` | Load config from a specific path |
| `--scope user` | Enable user scope (comma-separated: `user`, `system`) |
| `--gate maturity\|effective` | Score used for `--min-level` |
| `--min-level <0-4>` | Exit 1 when a complete gated score is below level; an incomplete gated snapshot exits 2 |
| `--enforce-min-level` | Apply `--min-level` even when the configuration sets `reportOnly` |
| `--json` | Full report including `scopes`, `gate`, `effective`, and `verdicts` |
| `--references` | Also check the file, directory, glob and anchor references written in `AGENTS.md`, rules, skills and specs. Informational: never changes the score, the level or the exit code. Rules: [`REFERENCE-CHECK.md`](https://github.com/paladini/harness-score/blob/main/packages/cli/REFERENCE-CHECK.md) |
| `--conflicts` | Also compare `AGENTS.md`, `CLAUDE.md`, Copilot instructions and always-on rules with each other and with what the repository declares (lockfile, `packageManager`, `.nvmrc`, `.tool-versions`, `go.mod`, `engines`, `requires-python`, `.editorconfig`), and report contradictions: package manager, indentation, runtime version and labelled test/lint/build commands, each with file and line. Sub-directory `AGENTS.md`/`CLAUDE.md` files are compared on package manager only. It also lists paths and npm scripts that these files cite but the repository does not have (first 5 per file), and near copies of instruction files that differ in content. Informational: never changes the score, the level or the exit code A file that says never to use a package manager contradicts one that uses it; conditional or directory-scoped statements ("on Windows", "in the web/ package") are not compared with unconditional ones; Claude `@path` imports count as part of the importing file. A labelled job command (`Test: yarn test`) is also compared with the package manager the repository's own CI workflows use for that job. |
| `--verify` | Opt-in: actually RUN the detected test, lint and type commands and send sample events to the repository's hooks, then report whether they work. It executes code from the repository, so use it only on repositories you trust. Lists every command first and needs a confirmation (`--yes` outside an interactive terminal). Single repository only; never part of team mode, `/try/` or a normal scan. Informational: never changes the score, the level or the exit code. Available from 1.20.0. |
| `--yes` | Confirm `--verify` without asking. Available from 1.20.0. |
| `--verify-timeout <s>` | Seconds each `--verify` process may run before it is stopped (default 120). Available from 1.20.0. |
| `--verify-strict` | With `--verify`: exit 1 when verification finds a failing or timed-out command or hook, or a gate hook that blocks everything or lets a risky call through (findings with severity `error`). Missing tools only warn. Without it, verification never changes the exit code. Available from 1.21.0. |
| `--packages` | Also score each workspace package declared by the repository (npm/yarn/pnpm workspaces, Lerna, Rush, Nx, Cargo, Go, Gradle, Maven, Bazel, uv, .NET solutions, Dart, Elixir umbrellas). Additional to the repository score, which never changes. See [Per-package scores](#per-package-scores) |

### Verifying hooks and tests (`--verify`) {#verify}

A normal scan only checks that test commands and hooks are *configured*. `--verify` (available from 1.20.0) runs them and reports whether they work: the detected test, lint and type commands, and each command hook in `.claude/settings.json`, `.codex/hooks.json` (`.codex/config.toml` from 2.0.0) and `.cursor/hooks.json` (and `.gemini/settings.json` and `.github/hooks/*.json`, both available from 1.22.0, and `.kiro/hooks/*.json`, available from 2.0.0) with a harmless sample event. For a gate hook it also sends the risky calls the hook itself mentions (`rm -rf`, `git push --force`, `.env`…) as plain text in the event and checks that the hook blocks them. harness-score never runs those commands.

It **executes code from the repository**: use it only on repositories you trust. It is never part of a normal scan, team mode or `/try/`, it lists everything first and asks for confirmation, and each process is stopped (with its children) after `--verify-timeout` seconds. Environment variables that hold tokens or credentials are withheld, but there is no sandbox: files in your home directory stay readable by that code.

Results depend on the machine. They appear in the `verify` section as findings with stable ids (`verify-command-failed`, `verify-gate-misses-risky-call`…), a `severity` and a paste-ready `fix`, and never change the score, the level or the exit code. Add `--verify-strict` to make a verification error fail the command (exit 1), for example in CI. Missing tools only warn.

## GitHub Action inputs

| Input | Default | Meaning |
|---|---|---|
| `include-user-harness` | `false` | Pass `--scope user` |
| `include-system-harness` | `false` | Pass `--scope system` |
| `gate` | `maturity` | Pass `--gate` |
| `config` | `''` | Pass `--config` when set |
| `min-level` | `0` | Fail when gated score is below level |
| `enforce-min-level` | `false` | Pass `--enforce-min-level` when `true` |
| `verify` | `false` | Run `--verify` (executes repository code; skipped on forks and untrusted events). Available from 1.21.0 |
| `verify-strict` | `false` | With `verify`: fail the step when verification finds an error (`--verify-strict`) |
| `verify-timeout` | `120` | With `verify`: seconds each command or hook may run |

Outputs: `level`, `level-name`, `percent` (maturity); `effective-level`, `effective-percent`. `enforced` is `false` when `reportOnly` applies and `true` otherwise.
The Action publishes maturity outputs, badges, and reports only when maturity is complete, and effective outputs only when effective is complete. If only effective is incomplete, `gate: maturity` can pass with a warning; `gate: effective` exits 2. An incomplete maturity snapshot publishes no maturity outputs, badge, report, or PR comment.

## Report JSON fields (stable)

| Field | Description |
|---|---|
| `root` | Absolute scan root |
| `scopes.maturity` | Always `["repo"]` |
| `scopes.effective` | e.g. `["repo"]`, `["repo","user"]` |
| `gate` | `"maturity"` or `"effective"` |
| `enforcement` | Optional; present only when the configuration sets `reportOnly: true`. `{ enforced, reason }`, where `reason` is `"report-only"` or `"report-only-overridden"`. Absent means enforced. Team reports carry it in each `repos[]` item |
| `resolvedRoots` | Optional list of `{ scope, absPath }` for overlays |
| `level`, `score`, `dimensions`, `checks` | **Maturity** snapshot |
| `effective` | Same shape: `{ level, score, dimensions, checks, detectedHarnesses }` |
| `detectedHarnesses` | Tools seen in **repo** (informational) |
| `verdicts.maturity`, `verdicts.effective` | Completeness status and deterministic reasons for each snapshot: `complete` or `incomplete` |
| `verdicts.*.reasons[]` | `file-count-limit`, `depth-limit`, `unreadable-directory`, `unreadable-path`, or `outside-root-symlink`, with optional `path` and `limit` |
| `truncated` | Compatibility alias; `true` when the maturity or effective snapshot is incomplete for any reason |
| `preset` | `{ extends, rules, resolved }` — team customization actually applied; `resolved` lists only checks whose severity differs from the default |
| `level.capped`, `level.capReason` | `capped` is `true` when a blocking requirement for the next level can never be met under the current config (e.g. its dimension was excluded by a preset); `capReason` explains why |
| `dimensions[].applicable` | `false` when no check in that dimension is scored: every check is `"off"` and/or `checks[].applicable` is `false` |
| `checks[].applicable` | `false` when the check does not apply to this repository (HYG-05 with a closed-source `license`, HYG-08 with no MCP config). Excluded from the numerator and denominator. Defaults to `true`. Omitted on older reports, which means applicable |
| `checks[].severity` | `"off"` \| `"warn"` \| `"error"` — the resolved severity this scan used for that check |
| `checks[].warnings` | Optional non-fatal diagnostics `{ code, message, source? }`; terminal and Markdown render them without changing points |
| `references` | Optional; present only with `--references`, as the last key. Each item of `references.occurrences[]` has one of five states (`consistent`, `inconsistent`, `not-evaluable`, `not-supported`, `ambiguous`) with its rule and evidence. Never affects `level`, `score` or `checks` |
| `conflicts` | Optional; present only with `--conflicts`. `conflicts.findings[]` lists each contradiction with its `kind` and two `sides` (`file`, `line`, `column`, `text`, `value`). Never affects `level`, `score` or `checks` |
| `verify` | Optional; present only with `--verify`. `verify.results[]` has one entry per command or hook (`status`: `pass`, `fail`, `unavailable`, `timeout`), `verify.plan` lists what ran, `verify.changedByRun` lists files the run created or changed. Depends on the machine; never affects `level`, `score` or `checks` |
| `packages` | Optional; present only with `--packages`. `packages.packages[]` has one entry per workspace package (`path`, `name`, `source`, `level`, `score`, `dimensions`, `checks[]` with `origin` `package` or `inherited` on passing checks, `failedChecks`). Never affects the top-level `level`, `score` or `checks` |

`references.npmScripts` separately compares literal `npm run <script>` mentions in root instruction code with the root `package.json`. Clearly labeled examples and commands in code blocks without a direct instruction to run them are not evaluable. Dynamic targets, flags, arguments and shell operators are also reported as not evaluable. The report does not determine whether a command runs or which directory is intended. See the reference specification for details.

`level`, `score`, dimensions, and checks remain present for diagnosis, but are provisional when their verdict is `incomplete`. Terminal and Markdown identify the unavailable snapshot. The badge always represents maturity and uses `incomplete`, never L0-L4, when maturity is incomplete. Old reports without `verdicts` are treated as complete when `truncated` is `false`, and incomplete when it is `true`.

`--diff` compares **maturity** fields by default (top-level `level` / `score` / `checks`) and rejects an incomplete maturity baseline or current result. An incomplete effective snapshot does not block a maturity diff. A check moving between applicable and not applicable is its own delta (`became-applicable` / `became-not-applicable`), separate from newly passing or newly failing.

## Per-package scores

::: warning Available from 1.19.0
`--packages` and the `packages` JSON section first ship in 1.19.0.
:::

In a monorepo the repository score hides which app lacks tests, context or guardrails. `--packages` adds a score for each package next to it, in the terminal, `--json`, `--md` and team reports (`--repos` shows the lowest packages of each repository).

**Which packages.** Only those declared by a real workspace definition at the root: `package.json` workspaces (npm, Yarn, Turborepo), `pnpm-workspace.yaml`, `lerna.json`, `rush.json`, Nx `project.json` files, `Cargo.toml` `[workspace]` members, `go.work`, `settings.gradle(.kts)`, Maven `<modules>`, Bazel `BUILD` files in the first two levels, `[tool.uv.workspace]`, `.sln` projects, `melos.yaml` or `pubspec.yaml` workspaces and Elixir umbrella apps. Folder names alone are not enough. Each file belongs to the deepest package that contains it.

**What a package inherits.** A package is scored on its own files plus what it inherits from the repository root: files directly at the root (`AGENTS.md`, `CLAUDE.md`, linter and test configuration, the root manifest) and everything under hidden root folders (`.github`, `.claude`, `.cursor`, `.husky`, ...). A package file wins over the root file with the same name. Other packages and root source folders are not inherited. Every passing check in `--json` says whether its evidence is in the `package` or `inherited` from the root, so you can see which guardrails a package relies on the root for.

**Inherited credit never reads as the package's own.** Every package shows its score on its own files alone next to the combined score (`ownScore`, `ownLevel` and `inheritedPoints` in `--json`). A package with no source file of its own is marked `noOwnCode`, printed as "inherits everything" and left out of the average and the level counts (`withoutOwnCode` counts them).

**What does not change.** The repository score, level, checks and exit code are the same with or without `--packages`; package scores never feed `--min-level`.
