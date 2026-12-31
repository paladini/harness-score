# harness-score

**Free, open-source CLI that scores how ready your code is for AI coding
agents, from one repo to your whole team, and tells you what to fix first.**
Runs locally in seconds: no AI, no network, no sign-up.

[![npm](https://img.shields.io/npm/v/harness-score)](https://www.npmjs.com/package/harness-score)
[![guide](https://img.shields.io/badge/guide-github%20pages-blue)](https://paladini.github.io/harness-score/)
[![license](https://img.shields.io/badge/license-MIT-green)](https://github.com/paladini/harness-score/blob/main/LICENSE)

`harness-score` measures how well a repository is set up for reliable
AI-assisted development: `AGENTS.md`, rules, skills, commands, subagents,
hooks, tests/linters/types, CI, and secret hygiene. It recognizes Claude Code,
Cursor / Grok Build, GitHub Copilot, Codex, Devin Local (including legacy
Windsurf files), Cline, Continue, OpenCode, Antigravity, Gemini CLI, JetBrains Junie, Kilo Code, Kiro, Zed, Command Code, and its
tool-agnostic checks help any tool that reads `AGENTS.md`. Per-tool coverage is
in the [support matrix](https://paladini.github.io/harness-score/guide/multi-harness#supported-tools).
It scores 36 checks
across 6 dimensions and reports a maturity level from **L0 (Unharnessed)**
to **L4 (Self-correcting)**.

The scan reads your filesystem and parses config, nothing else. No network
calls (the one opt-in exception is `--org`, which reads a GitHub organization's
repositories instead of local folders), no telemetry, no model in the loop, so the result is reproducible: your
laptop and CI agree.

Repository discovery walks the complete relevant filesystem tree without a
production depth cap, including tracked, untracked, and ignored files. Known
dependency and generated directories are skipped, followed symlink targets
must remain inside the scan root, and file bodies above 512 KiB are not read. A
1,000,000-file emergency fuse protects against pathological trees; reaching it,
finding an out-of-root symlink, or encountering an unreadable relevant path
marks the affected snapshot as incomplete instead of authoritative.

Full maturity model, check catalog, and remediation guide:
**[paladini.github.io/harness-score](https://paladini.github.io/harness-score/)**

## Install

```bash
# run once, no install
npx harness-score

# install globally
npm install -g harness-score
harness-score

# install as a dev dependency (recommended for CI reproducibility)
npm install --save-dev harness-score
```

Also published on [GitHub Packages](https://github.com/paladini/harness-score/pkgs/npm/harness-score)
as `@paladini/harness-score` and on [JSR](https://jsr.io/@paladini/harness-score).
To run the JSR CLI with Deno, allow it to read the repository and environment:

```bash
deno run --allow-read --allow-env jsr:@paladini/harness-score/cli .
```

Pin a package version in automated workflows for reproducible results. The
scanner requires local filesystem access and is not a browser or edge-worker
package.

## Usage

```bash
harness-score [path]              # human-readable report (default: cwd)
harness-score --json              # full report as JSON
harness-score --md report.md      # markdown report ("-" for stdout)
harness-score --badge badge.svg   # SVG pill: harness + detected level (L0–L4)
harness-score --card card.svg     # 1200x630 SVG share card with your level and dimensions (light + dark)
harness-score --badge-snippet     # print README badge markdown + a workflow that keeps it current
harness-score --min-level 3       # exit 1 if below L3 — the CI gate
harness-score --repos ~/work      # team mode: every Git repository in ~/work
harness-score init                # preview the missing AGENTS.md and settings; --write creates them
harness-score --conflicts         # also compare the always-on instruction files and report contradictions
harness-score --verify            # RUN the detected test/lint/type commands and test the hooks (trusted repos only)
harness-score --references        # also check the references written in AGENTS.md, rules, skills and specs
```

### Team mode (`--repos`)

Pass several paths, or `--repos <dir>` to scan every Git repository directly
inside a folder. Each repository is scanned exactly as a single run would scan
it, and the output adds one summary: the level spread, the average score, which
tools are configured where, and the failing checks that recur across the most
repositories.

```bash
harness-score ./api ./web ./mobile            # explicit list
harness-score --repos ~/work --md team.md     # markdown team report
harness-score --repos ~/work --json           # aggregate JSON
harness-score --repos ~/work --min-level 2    # exit 1 if any repo is below L2
harness-score --repos ~/work --teams teams.json --html report.html   # per-team averages + one shareable HTML file
harness-score --repos ~/work --history ~/.harness-history            # save a snapshot, compare with the last one
```

A legacy repository can stay in the report without failing the run by setting
`"reportOnly": true` in its own `.harness-score.json`. It is still scanned,
scored and counted; `--enforce-min-level` ignores that setting. Details:
[Report-only repositories](https://paladini.github.io/harness-score/guide/measure-and-improve#report-only).

To see how the team moved, save a run with `--json > last-month.json` and later
run `harness-score --repos ~/work --diff last-month.json`: it lists which
repositories improved or regressed and which fixes now reach more or fewer
repositories. `--badge` and `--card` describe one repository and are not available in team
mode. Details: [Team mode guide](https://paladini.github.io/harness-score/guide/measure-and-improve#team-mode).

### Instruction conflicts (`--conflicts`)

Teams often keep `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md` and
always-on Cursor or Claude rules side by side, and they drift. `--conflicts`
compares those root-level files with each other and reports, with file and
line, where they disagree on:

- **Package manager**: one file says `pnpm`, another `npm`; or a file says `npm`
  while `package.json` declares `packageManager: yarn@...`.
- **Indentation**: `2 spaces` in one file, `4 spaces` or `tabs` in another.
- **Runtime version**: `Node 18` against `Node 20`, or an exact version below
  another file's stated minimum (Node, Python, Go, Java, Ruby).
- **Commands**: different `Test:`, `Lint:`, `Build:`, `Format:` or `Typecheck:`
  commands. A command that only adds flags or a target is not a conflict.

It prefers a few certain findings over many guesses. A line is ignored when it
is negated ("never use npm"), an example ("e.g."), or tied to a language or file
type ("Python: 4 spaces"). A file that states two values for the same topic is
skipped for that topic, and a file that names the other package manager anywhere
is skipped for the package-manager comparison. Nested `AGENTS.md` files and
path-scoped rules are not compared, because they are meant to differ.

Like `--references`, it is opt-in, informational and read-only: the score, the
level and the exit code are unchanged, and the JSON result is the optional
`conflicts` field. Missing files and missing `npm run` scripts are covered by
`--references`.

### Verify that hooks and tests really run (`--verify`)

Available from 1.20.0.

A scan only checks that a test script or a hook is *configured*. `--verify` runs
them and tells you whether they work:

- the test, lint and type commands the scanner already detects (`package.json`
  scripts through your package manager, `go test`, `cargo test`, pytest, ruff);
- every command hook in `.claude/settings.json`, `.codex/hooks.json` (and `.codex/config.toml` from 2.0.0),
  `.cursor/hooks.json`, `.gemini/settings.json` and `.github/hooks/*.json` (the last two from 1.22.0) and
  `.kiro/hooks/*.json` (from 2.0.0), started with a harmless sample event on stdin;
- for **gate hooks** (`PreToolUse`, `beforeShellExecution`…): a harmless call must
  go through, and every risky call the hook itself mentions (`rm -rf`,
  `git push --force`, `.env`…) must be blocked. The risky command is only text in
  the event; harness-score never runs it.

```bash
harness-score --verify          # lists what will run, then asks y/N
harness-score --verify --yes    # no prompt (required in CI and other non-interactive shells)
harness-score --verify --yes --verify-strict   # also exit 1 when verification finds an error
```

**This executes code from the repository.** Use it only on repositories you
trust. It is never part of a normal scan, team mode or the `/try/` page, and it
can only be switched on from the command line (no config key). Before running,
it prints every command, the body of each package script (including `pre` and
`post` scripts) and the scripts a hook names; text from the repository is
stripped of control and direction characters so it cannot disguise itself. Without
`--yes` it refuses to run outside an interactive terminal. Every process
(and everything it started) is stopped after `--verify-timeout` seconds (default
120). Environment variables that hold tokens or credentials are withheld, but it
is **not sandboxed**: files in your home directory (`~/.npmrc`, `~/.aws`,
`~/.ssh`…) stay readable by that code. The report lists the files the run
created or changed.

Results depend on the machine (installed tools, network, time), so they are
reported in their own section and the JSON `verify` field. The score, the level
and the exit code are unchanged, unless you add `--verify-strict` (available from 1.21.0), which exits 1
when verification finds an error (a failing or timed-out command or hook, or a gate
hook that blocks everything or lets a risky call through). A missing tool only
warns. Hook formats other than the six above are
listed as not verified, and so are Kiro triggers other than
`PreToolUse`, `PostToolUse`, `UserPromptSubmit`, `Stop` and `SubagentStop`.

### Reference check (`--references`)

`--references` adds an informational section that checks whether the files,
directories, glob patterns and Markdown anchors cited in `AGENTS.md`,
`CLAUDE.md`, `GEMINI.md`, a root `AGENT.md` or `AGENTS.local.md`, scoped
rules, skills and OpenSpec documents exist in
the repository. Each occurrence is reported with its position and one of five
states: consistent, inconsistent, not evaluable, not supported or ambiguous.

It is opt-in and purely additional: without the flag the output is unchanged,
and with it the score, the level and the exit code are unchanged too. In the
JSON report the result is the optional `references` field, kept apart from
`checks`. Documents under example, tutorial, fixture or demo directories and
archived spec changes are listed but not checked. The check reads files only:
no network, no commands, nothing outside the scanned root.

When the repository has an OpenSpec layout (`openspec/specs/`,
`openspec/changes/`), the section also reports three independent properties:
whether the structure is there, whether each active document has minimum
content (a heading and some body; a `tasks.md` needs a list item), and the
states of the references those documents contain. It never judges what the
specification says, and there is no combined verdict.

The exact rules (what counts as a reference, every outcome and its rule id, the
glob language and the anchor convention) are in
[REFERENCE-CHECK.md](REFERENCE-CHECK.md).

Example:

```
  harness-score v1.14.0  /work/my-app

  Maturity: L2 · Guided   Score: 66/108 (61%)
  Detected: Cursor / Grok Build, Claude Code

  Context & Guides     ████████████████░░░░  80%
  Hooks & Guardrails   ░░░░░░░░░░░░░░░░░░░░   0%
  ...
  To reach L3: sensors ≥ 60%; ci ≥ 50%
```

## Explain a check

_Available from 1.18.0._

```bash
harness-score explain CTX-01     # what it looks for, which files count, why it matters to an agent, how to pass
harness-score --list-checks      # every check with its points
```

Both accept `--json`. (`explain` and `--list-checks` are new in 1.18.0.)

## JSON contract

_Available from 1.18.0; earlier versions print no `schemaVersion`, `kind` or `fix`._

Every `--json` document carries `schemaVersion` and `kind`, and a JSON Schema for each ships in the package
(`harness-score/schemas/v1/*.schema.json`). Failed checks carry a paste-ready `fix`. Within one
`schemaVersion` fields are only added, never removed or retyped. See the
[JSON contract](https://paladini.github.io/harness-score/reference/json-contract).

## Programmatic API

```ts
import { score } from 'harness-score';

const report = score('/path/to/repo');
console.log(report.level.index, report.level.name, report.score.percent);
```

For Deno, the same API is available from JSR:

```ts
import { score } from 'jsr:@paladini/harness-score@1';

const report = score('.');
console.log(report.level.name);
```

`Report`, `Check`, `DimensionScore`, and every other shape are exported as
TypeScript types, resolved via an explicit `"types"` field — no extra
config needed in a consuming project. `dist/` is a small, bundled build
(`tsup`, ESM only); verified against `attw` and a packaging-level type
smoke test in CI, and against a real `npm pack` install in an external
project before each release.

## CI gate

```yaml
- run: npx harness-score --min-level 3
```

The exit status follows the snapshot selected by `--gate`. An incomplete gated
snapshot exits 2. If `maturity` is complete and only an additional `effective`
scope is incomplete, `--gate maturity` can still pass and reports the effective
snapshot as unavailable. JSON output keeps incomplete values for diagnosis and
marks their authority through `verdicts`.

Or use the [packaged GitHub Action](https://github.com/marketplace/actions/harness-score),
which also comments the score on pull requests and emits the badge.

Two branded SVG formats (README badge + share card). Copy-paste embeds:
[Embed snippets](https://paladini.github.io/harness-score/guide/measure-and-improve#embed-snippets).
Gallery and CI wiring:
[Show your maturity](https://paladini.github.io/harness-score/guide/measure-and-improve#show-your-maturity).

## License

MIT — [github.com/paladini/harness-score](https://github.com/paladini/harness-score)
