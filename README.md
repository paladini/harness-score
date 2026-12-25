<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/harness-score-logo-dark.svg">
    <img alt="Harness Score" src="brand/harness-score-logo-dark.svg" width="440">
  </picture>
</p>

<h1 align="center">Harness Score</h1>

<p align="center">
  <b>Free, open-source CLI that scores how ready your code is for AI coding agents,<br>
  from one repo to your whole team, and tells you what to fix first.</b><br>
  Runs locally in seconds: no AI, no network, no sign-up.
</p>

<p align="center">
  <a href="https://github.com/paladini/harness-score/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/paladini/harness-score/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://paladini.github.io/harness-score/"><img alt="Harness Score" src="https://raw.githubusercontent.com/paladini/harness-score/main/docs/public/harness-badge.svg" height="20"></a>
  <a href="https://www.npmjs.com/package/harness-score"><img alt="npm" src="https://img.shields.io/npm/v/harness-score"></a>
  <a href="https://jsr.io/@paladini/harness-score"><img alt="JSR" src="https://jsr.io/badges/@paladini/harness-score"></a>
  <a href="https://paladini.github.io/harness-score/"><img alt="docs" src="https://img.shields.io/badge/guide-github%20pages-blue"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-green"></a>
</p>

```bash
npx harness-score                 # one repository
npx harness-score --repos ~/work  # every repository in a folder
npx harness-score --org acme      # every repository of a GitHub organization, no cloning (opt-in network use)
npx harness-score init            # preview the AGENTS.md and settings it would write for you
```

No terminal handy? **[Score any public GitHub repository in your browser](https://paladini.github.io/harness-score/try/)**. It runs the same scanner client-side and reads the repo straight from GitHub (so, unlike the CLI, that mode uses the network; there is no server, account or tracking).

That's the whole setup. One command, and you get:

- a **maturity level** from L0 to L4 and a 108-point breakdown across six dimensions,
- the **exact gap** blocking the next level,
- a **ranked list of fixes**, each naming the file and linking a recipe to fix it.

```
  harness-score v1.14.0  ~/my-app

  Maturity: L2 · Guided   Score: 70/108 (65%)
  Detected: Cursor / Grok Build, Claude Code

  Context & Guides     ████████████████░░░░  80%  16/20 pts
  Skills & Commands    █████████████░░░░░░░  65%  11/17 pts
  Hooks & Guardrails   ░░░░░░░░░░░░░░░░░░░░   0%   0/14 pts
  Sensors & Feedback   ████████████████░░░░  80%  16/20 pts
  CI Feedback          ██████████████░░░░░░  71%  10/14 pts
  Hygiene & Safety     ███████████████░░░░░  74%  17/23 pts

  To reach L3: sensors ≥ 60%; ci ≥ 50%
```

---

## Why this exists

An AI coding agent is a model plus a **harness**: the context files, rules,
skills, hooks, tests, CI, and guardrails wrapped around it. You rent the model;
you own the harness. Two repositories can run the exact same model and get
wildly different results, because one has **guides** that steer the agent,
**sensors** that verify its work, and **guardrails** that stop damage, and the
other has none.

Without a harness, the agent rediscovers your conventions every session,
`rm -rf`s something it shouldn't, or ships code nothing checked. The fix isn't
"prompt better". It's building the harness, and Harness Score tells you where
yours stands and which piece to add next.

The scan reads files only. Every check is a filesystem fact (a file exists,
parses, matches a pattern), never a judgment call and never an AI call. So the
result is reproducible: your laptop and CI agree, and you can gate merges on it.

## Who it's for

| You are | What you get |
|---|---|
| **Developer or AI engineer** | Stop fighting the same agent mistakes. See why the agent keeps tripping over your repo and fix the biggest gap in minutes: every failed check names the file and links a recipe. |
| **Tech lead, senior or staff engineer** | Set a bar every repo has to meet. Agree on a target level, gate pull requests on it with `--min-level`, and post the score on every PR so it only goes up. |
| **Engineering manager or IT leader** | See your whole team at a glance. Scan every repository at once: the level spread, which AI tools are set up where, and the fixes that help the most repos. |

## Team mode: every repository at once

Point it at a folder of repositories (or list them) and get one report: the
level of each repo, the average, which tools are configured where, and the
failing checks that recur across the most repos (the fixes with the widest
reach). Free and local like the rest: no account, no upload.

```
  $ npx harness-score --repos ~/work

  harness-score team · 4 repositories · gate: maturity

  Repository   Level  Score            Tools
  api          L3     88/105 (84%)     Claude Code, Cursor
  web          L2     61/108 (56%)     Cursor
  mobile       L1     22/105 (21%)     -
  infra        L4     108/108 (100%)   Codex

  Levels: L0 0 · L1 1 · L2 1 · L3 1 · L4 1 · average 65%

  Fixes with the widest reach
  HKS-03  fails in 3/4 · Risky operations are gated
  CI-04   fails in 3/4 · Pre-commit checks installed
```

```bash
harness-score ./api ./web ./mobile            # explicit list
harness-score --repos ~/work --md team.md     # markdown team report
harness-score --repos ~/work --json           # aggregate JSON
harness-score --repos ~/work --min-level 2    # exit 1 if any repo is below L2
harness-score --repos ~/work --teams teams.json --html report.html   # per-team averages + one shareable HTML file
harness-score --repos ~/work --history ~/.harness-history            # save a snapshot, compare with the last one
```

Each repository keeps its own `.harness-score.json`. A legacy repository can set
`"reportOnly": true` there to stay in the report and the averages without failing
`--min-level`; `--enforce-min-level` ignores that setting
([details](https://paladini.github.io/harness-score/guide/measure-and-improve#report-only)). Full details:
**[Team mode guide](https://paladini.github.io/harness-score/guide/measure-and-improve#team-mode)**.

## Beyond one repository

The same command scales up. Features marked 2.0.0 ship with that release; 2.0 changes no existing score, flag, exit code or JSON field.

| You want | Run | From |
|---|---|---|
| A monorepo, package by package | `harness-score --packages` | 1.19.0 |
| A company rule with expiring waivers | `harness-score --policy policy.json --min-level 2` | 1.20.0 |
| Reports for CI (SARIF, JUnit, GitLab Code Quality) | `harness-score --sarif out.sarif` | 1.18.0 |
| Proof that tests and hooks really run (opt-in, runs repo code) | `harness-score --verify` | 1.20.0 |
| A whole GitHub organization, no cloning | `harness-score --org acme --html report.html` | 2.0.0 |
| Your coding agent checking its own work | `npx -y harness-score mcp` (MCP server) | 2.0.0 |

The story in one page: **[From one repository to a company](https://paladini.github.io/harness-score/guide/from-one-repo-to-a-company)**.

## Works with your AI coding tool

One harness, one maturity model, many tools. Harness Score recognizes
configuration from **15 AI coding tools**: Claude Code, Cursor / Grok Build,
GitHub Copilot, Codex, Devin Local (including legacy Windsurf files), Cline,
Continue, OpenCode, Antigravity, Gemini CLI, JetBrains Junie, Kilo Code, Kiro, Zed, and Command Code. Any other tool that reads shared
files like `AGENTS.md` benefits from the tool-agnostic checks too. A check
passes if any tool's version of it is in place, so you're never penalized for
picking one tool over another. Coverage differs per tool (some don't have
hooks or subagents scored yet), so see the
**[support matrix](https://paladini.github.io/harness-score/guide/multi-harness#supported-tools)**
(as of 2026-12-16) for exactly what each one gets.

## Tested on thousands of real repositories

| | |
|---|---|
| **5,900+** | public repositories scored |
| **15** | AI coding tools recognized |
| **36** | checks across 6 dimensions |
| **0** | LLM calls, network requests or sign-ups |

Every release runs on a public corpus of open-source projects pinned to exact
commits. All reports are public, so you can see how projects like yours score.
Independent human validation of the maturity levels is still open (see the
[methodology](https://github.com/paladini/harness-maturity-analysis/blob/main/METHODOLOGY.md#limitations)):
**[browse the showcase](https://paladini.io/harness-maturity-showcase/)** ·
**[read the analysis](https://github.com/paladini/harness-maturity-analysis)**.

## Install

No install needed — just run it:

```bash
npx harness-score
```

Or install it, for repeated / offline / CI use:

```bash
npm install -g harness-score        # global binary
npm install --save-dev harness-score # pinned in a repo's devDependencies
```

Mirrored on other registries, in case npm is unreachable or you prefer a
different ecosystem:

| Registry | Package | Install |
|---|---|---|
| **npm** | [`harness-score`](https://www.npmjs.com/package/harness-score) | `npm install -g harness-score` |
| **GitHub Packages** | [`@paladini/harness-score`](https://github.com/paladini/harness-score/pkgs/npm/harness-score) | `npm install -g @paladini/harness-score --registry=https://npm.pkg.github.com` |
| **JSR** (Deno/Bun) | [`@paladini/harness-score`](https://jsr.io/@paladini/harness-score) | `deno run npm:harness-score` or `npx jsr add @paladini/harness-score` |

## Quick start

```bash
# score a repository
harness-score            # or: npx harness-score

# machine-readable / markdown / badge
harness-score --json
harness-score --md report.md
harness-score --badge harness-badge.svg
harness-score --card share-card.svg   # 1200x630 share card for your own repo, light + dark
harness-score --badge-snippet         # README line + workflow that keeps the badge current

# gate CI: fail below L3
harness-score --min-level 3

# team mode: one summary for every repository in a folder
harness-score --repos ~/work
harness-score --repos ~/work --teams teams.json --html report.html --history ~/.harness-history

# generate the missing files (preview first; --write applies)
harness-score init
```

Or in CI:

```yaml
- uses: paladini/harness-score@v1
  with:
    min-level: '3'
```

## The maturity ladder

Levels don't just add up points — they gate on the **shape** of your harness.
80 points of beautifully written docs with zero tests is not maturity; it's
L1. Climbing the ladder means covering a new dimension at each step.

| | Level | What it means | Priority to climb |
|---|---|---|---|
| 🌱 | **L0 · Unharnessed** | Agents rediscover the project every session. Mistakes ship unless a human happens to catch them. Most repositories start — and stay — here. | Write an `AGENTS.md` |
| 📖 | **L1 · Documented** | A substantive `AGENTS.md` orients every session: what the project is, how to build and test it, what not to touch. The single highest-leverage step from zero. | Add scoped rules + a skill |
| 🧭 | **L2 · Guided** | Guidance has real structure: scoped rules (`.cursor/rules/` or your tool's equivalent), at least one skill or command, basic hygiene (env files ignored, no leaked secrets). The harness ships with the code and is reviewed like code. | Add a test runner, linter, types, CI |
| 🔬 | **L3 · Sensing** | The feedback loop exists. Tests, a linter, type checking, and a CI pipeline re-verify every push. The agent can check its own work with deterministic tools — this is where AI-assisted development stops feeling risky. | Add gate + feedback hooks, pre-commit |
| 🛡️ | **L4 · Self-correcting** | The loop closes at runtime. Gate hooks make destructive actions *impossible*, not just discouraged; feedback hooks lint and format inline. A mistake has to get past rules, hooks, tests, types, CI, *and* the gates — mostly without a human in the loop. | Keep it there — gate CI on `--min-level 4` |

The scanner always tells you exactly which requirement blocks the *next*
level (`To reach L3: sensors ≥ 60%; ci ≥ 50%`) — the path up is never a
guess. Full maturity model, thresholds, and rationale:
**[the Maturity Model](https://paladini.github.io/harness-score/guide/maturity-model)**.

## The six dimensions

108 points, six dimensions, 36 checks — each one naming a concrete artifact,
never "write better rules."

| Dimension | Points | What it measures |
|---|---|---|
| 📖 Context & Guides | 20 | `AGENTS.md` substance, scoped rules and their frontmatter |
| 🧩 Skills & Commands | 17 | Packaged procedures — skills, slash commands, subagents, trigger-worthy descriptions |
| 🪝 Hooks & Guardrails | 14 | Gate hooks (block risky actions) and feedback hooks (lint/format on edit) |
| ✅ Sensors & Feedback | 20 | Test runner, linter, type checker, formatter, actual test files |
| ⚙️ CI Feedback | 14 | Pipeline runs tests/lint/types on every push, pre-commit installed |
| 🔒 Hygiene & Safety | 23 | `.gitignore`, no leaked `.env`/secrets, license, lockfile, safe MCP config |

Full check catalog, with every remediation recipe:
**[Measure & Improve](https://paladini.github.io/harness-score/guide/measure-and-improve#the-check-catalog)**.

## What it deliberately does not measure

Honesty about the limits of a deterministic scanner:

- **Whether your tests are good** — only that they exist, run, and gate.
- **Whether your rules are true** — a stale rule scores like a fresh one.
- **Functional correctness** — no static scan can verify behavior.
- **Team practice** — branch protection and review culture live outside the tree.

A high score means the *infrastructure* for reliable agent work exists. It's
necessary, not sufficient — and that's the honest ceiling of what any
deterministic scanner can claim.

The repository scan walks the complete relevant filesystem tree, including
tracked, untracked, and ignored files. It skips known dependency and generated
directories, keeps followed symlink targets inside the scan root, and never
reads file bodies larger than 512 KiB. An emergency fuse stops pathological
trees above 1,000,000 files; hitting that fuse, finding an out-of-root symlink,
or encountering an unreadable relevant path marks the affected snapshot as
incomplete instead of publishing its score as authoritative.

Repositories using [Devbox](https://www.jetify.com/docs/devbox) are supported:
the scanner skips Devbox's generated `.devbox/` directory, including its
`.devbox/bin/devbox` symlink and generated virtual-environment state. Project
configuration such as `devbox.json`, `devbox.lock`, and `devbox.d/` remains
visible to the scan. Devbox is an environment manager, not a detected AI
harness, so it does not add maturity points or appear in `detectedHarnesses`.

## Stability & versioning

As of **v1.0.0**, Harness Score follows [semantic versioning](https://semver.org/)
with a concrete definition of what counts as public API:

- **Check IDs** (`CTX-01` … `HYG-08`) are stable identifiers. A check's ID
  never changes meaning; removing or repurposing one is a **major** change.
- **The `Report` JSON shape** — everything `--json` emits and the typed
  programmatic API exports — only gains fields in **minor** versions;
  removing or renaming a field is **major**.
- **CLI flags and exit codes** (`0` pass, `1` gate failure, `2` usage error or incomplete scan)
  are stable; removals are **major**.
- **Maturity model evolution** (new checks, point totals, level thresholds)
  ships in **minor** versions — it changes what a repository *scores*, not
  how you *consume* the tool. `--diff` flags it explicitly via
  `maturityModelChanged`, so baselines are never silently misread.
- **The determinism invariants** — zero LLM calls, zero network access, zero
  runtime dependencies, same input ⇒ same output — are permanent commitments,
  not version-scoped promises.

## The pieces

| Piece | What | Where |
|---|---|---|
| 📖 **The Guide** | Harness engineering for AI coding agents: guides (feedforward), sensors (feedback), guardrails, and the 5-level maturity model. Consolidates Birgitta Böckeler's harness engineering articles (on martinfowler.com), LangChain's harness lessons, and Cursor's own docs. | [paladini.github.io/harness-score](https://paladini.github.io/harness-score/) |
| 🔍 **The CLI** | `npx harness-score` — 36 checks across 6 dimensions, maturity level L0–L4, JSON/markdown/badge output, `--diff` mode, `--min-level` CI gate, team mode (`--repos`) for many repositories at once, opt-in `--references` check and `--conflicts` check for contradicting instruction files. Recognizes configuration from Claude Code, Cursor / Grok Build, Devin Local (including legacy Windsurf files), Cline, Continue, GitHub Copilot, Codex, OpenCode, Antigravity, Gemini CLI, JetBrains Junie, Kilo Code, Kiro, Zed, Command Code, and shared harness files via OR semantics. Zero runtime dependencies, fully-typed programmatic API. | [packages/cli](packages/cli) |
| ⚙️ **The GitHub Action** | Run the scan on every push, gate on a minimum level, comment the score on PRs, emit the badge. Multi-harness aware. | [Marketplace](https://github.com/marketplace/actions/harness-score) · [action](action) |

## Show your maturity in your README

Harness Score ships **two branded SVG formats** — free, self-contained, no
shields.io subscription:

| Format | Shows | Best for |
|---|---|---|
| **Badge** (`harness-badge.svg` or `badge-l0`–`l4`) | `harness` · `L4` | README row (112×20) |
| **Share card** (`card-l0`–`l4`) | Full banner with level name | Social posts, repo hero |

The pill looks the same whether CI regenerates it or you pin a static file.

**One command:** `npx harness-score --badge-snippet` prints the README line and a ready workflow for your repository (offline, nothing is sent anywhere). `npx harness-score --card share-card.svg` renders a card with *your* level and dimension scores; it follows the viewer's light or dark mode.

X and LinkedIn do not accept SVG uploads. Convert the card to PNG with any rasterizer you already have, for example `rsvg-convert -w 1200 share-card.svg -o share-card.png` (librsvg) or `inkscape share-card.svg -o share-card.png`; the CLI itself stays dependency-free.

**Auto-updating badge (recommended)** — CI writes `harness-badge.svg` on every run:

```yaml
# .github/workflows/harness.yml
- uses: paladini/harness-score@v1
  with: { badge: 'harness-badge.svg' }
# publish harness-badge.svg to a badges branch or GitHub Pages, then:
```

```md
<img alt="Harness Score" src="https://raw.githubusercontent.com/<you>/<repo>/badges/harness-badge.svg" height="20">
```

**Pinned badge** — same pill, static `badge-lN.svg`:

```md
<img alt="Harness Score L3" src="https://paladini.github.io/harness-score/maturity/badge-l3.svg" height="20">
```

All five badge levels:

<p align="center">
  <img alt="L0" src="https://paladini.github.io/harness-score/maturity/badge-l0.svg" height="20">
  <img alt="L1" src="https://paladini.github.io/harness-score/maturity/badge-l1.svg" height="20">
  <img alt="L2" src="https://paladini.github.io/harness-score/maturity/badge-l2.svg" height="20">
  <img alt="L3" src="https://paladini.github.io/harness-score/maturity/badge-l3.svg" height="20">
  <img alt="L4" src="https://paladini.github.io/harness-score/maturity/badge-l4.svg" height="20">
</p>

Shareable banner cards for posts and docs (`card-l0`–`card-l4`):

<p align="center">
  <a href="https://paladini.github.io/harness-score/guide/measure-and-improve#show-your-maturity">
    <img alt="L4 · Self-correcting" src="https://paladini.github.io/harness-score/maturity/card-l4.svg" width="480">
  </a>
</p>

Full gallery, CI recipes, and copy-paste embeds (Markdown, HTML, iframe, JSX):
**[Show your maturity →](https://paladini.github.io/harness-score/guide/measure-and-improve#show-your-maturity)** ·
**[Embed snippets →](https://paladini.github.io/harness-score/guide/measure-and-improve#embed-snippets)**

## Team customization

Some checks don't apply to every team for structural reasons — a policy
that forbids local hook scripts, for instance. `.harness-score.json`
(optional, at the repo root) supports two ESLint-style keys so a team can
say so without forking the model:

```json
{
  "extends": ["no-hooks"],
  "rules": { "HYG-05": "off" }
}
```

Excluded checks are removed from both sides of the score's fraction — never
penalized, never silently hidden. Every exclusion shows up in the terminal,
Markdown, and JSON output, and three checks that detect actively leaked
credentials can never be excluded, from either a rule or a preset. Full
story: **[Metrics & Codes → Team customization](https://paladini.github.io/harness-score/guide/metrics-and-codes#team-customization)**.

## A worked improvement plan

Starting from a typical L0 product repo, one focused session per level:

1. **→ L1 (an afternoon).** Write `AGENTS.md`: what the project is, how to
   build/test it, what conventions hold. Include commands even if your
   sensors are weak — the agent will use them.
2. **→ L2 (a day).** Three scoped rules (e.g. `.cursor/rules/*.mdc`) + one skill for your
   most repeated procedure. Fix hygiene: gitignore, env files, license.
3. **→ L3 (the real work, if sensors are missing).** Test runner + linter +
   strict types + a CI workflow that runs all three. If you already have
   them, this level is free.
4. **→ L4 (a morning).** One gate hook + one feedback hook, committed with
   their scripts, plus pre-commit — then `--min-level 4` in CI so it never
   regresses.

Full recipes for every step: **[the guide](https://paladini.github.io/harness-score/)**.

## This repo dogfoods itself

The repository you are reading maintains **L4 · Self-correcting** on its own
scanner (`npm run scan`), and CI fails if it ever regresses. Its `AGENTS.md`,
rules, skills, commands, and hooks are live examples of everything
the guide teaches.

## Development

```bash
npm install
npm test            # build + vitest (fixtures pin each maturity level)
npm run lint        # biome
npm run scan        # self-audit — must print L4
npm run docs:dev    # guide dev server
npm run bench -w harness-score   # scan-time benchmark against a synthetic large repo
```

Monorepo layout, conventions, and the maturity-sync rule live in
[AGENTS.md](AGENTS.md) — written for agents, useful for humans.

## Contributing

Issues and pull requests are welcome — new checks, new language/tool
recognition (a linter or test runner the scanner doesn't know about yet),
docs fixes, bug reports against real-world repositories. Proposing a new
check or a check change? Use the
**[Check change](https://github.com/paladini/harness-score/issues/new?template=check_change.yml)**
issue template — it's the highest-value contribution and the one most
likely to need agreement up front, since it changes what every existing
repository scores. See [CONTRIBUTING.md](CONTRIBUTING.md) for the full
workflow and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for how we expect
people to treat each other. Security issues: see [SECURITY.md](SECURITY.md)
instead of filing a public issue.

## License

[MIT](LICENSE) © 2026 Fernando Paladini
