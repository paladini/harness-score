# Measure & Improve

Everything in this guide condenses into one command:

```bash
npx harness-score
```

The scanner walks your repository (filesystem only — no LLM, no network, no
telemetry), runs 36 deterministic checks across any AI tool, and reports a
maturity level with the exact gaps to the next one:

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

> **Multi-tool:** The scanner recognizes harness artifacts from Cursor, Claude Code,
> Windsurf, Cline, Continue, and other tools via OR semantics — if you configure
> any one tool, Harness Score counts it. Learn more in [Multi-Harness Support](./multi-harness).

## Installing

```bash
npx harness-score                                       # no install
npm install -g harness-score                            # global binary
npm install --save-dev harness-score                    # pinned devDependency
```

Also mirrored on [GitHub Packages](https://github.com/paladini/harness-score/pkgs/npm/harness-score)
(`@paladini/harness-score`) and [JSR](https://jsr.io/@paladini/harness-score)
for Deno/Bun projects.

## Using it as a library

The CLI is a thin wrapper around a fully-typed programmatic API — useful
for a custom dashboard, a bot, or any tool that wants the raw `Report`
instead of parsing terminal output:

```ts
import { score } from 'harness-score';

const report = score('/path/to/repo');
console.log(report.level.name, report.score.percent, report.dimensions);
// With global scopes: score(path, { scopeFlags: ['user'] })
console.log(report.effective.level.index);
```

`Report`, `Check`, `CheckResult`, `DimensionScore`, `LevelInfo`, `ScoreSnapshot`, and every
other shape ship as TypeScript declarations — resolved via an explicit
`"types"` field, so editors and `tsc` pick them up with no extra
configuration. Lower-level building blocks are exported too, for anything
`score()` doesn't cover directly:

```ts
import { score, computeDiff, renderMarkdown } from 'harness-score';

const report = score('/path/to/repo');
const markdown = renderMarkdown(report);          // same renderer the CLI's --md uses
```

## Scan configuration {#scan-configuration}

By default the scanner measures **repository maturity only** — the harness
that travels with the code and reproduces in CI. Optionally include
user-level or shared harness trees for an **effective** score (what the agent
likely sees on a developer laptop).

```json
{
  "scopes": { "user": false, "system": false },
  "extraRoots": [{ "id": "team-shared", "path": "../shared-harness" }],
  "gate": "maturity"
}
```

Save as `.harness-score.json` at the scan root, or pass `--config <file>`.
Full key reference: [Metrics & Codes — configuration](./metrics-and-codes#configuration-file-harness-scorejson).

```bash
harness-score --scope user              # repo + ~/.cursor, ~/.claude, …
harness-score --scope user,system
harness-score --gate effective --min-level 2   # gate on effective score
```

The terminal report shows **Maturity** (repo) and **Effective** (when they
differ). CI should keep `gate: maturity` unless you intentionally run on
self-hosted runners with a populated user harness.

## CLI reference

```bash
harness-score [path]              # human report (default: current directory)
harness-score --json              # full report as JSON
harness-score --md report.md      # markdown report (use "-" for stdout)
harness-score --sarif harness.sarif   # SARIF 2.1.0 for Code Scanning; findings sit on AGENTS.md (or CLAUDE.md, README.md…) line 1
harness-score --html report.html  # one self-contained HTML page: opens offline, no scripts, easy to share. Available from 1.19.0 for one repository (team mode: 1.17.0)
harness-score --junit junit.xml       # JUnit XML for the CI test-report tab (available from 1.18.0)
harness-score --codequality gl-code-quality-report.json   # GitLab Code Quality widget (available from 1.18.0)
harness-score --badge badge.svg   # SVG pill: harness + detected level (L0–L4)
harness-score --min-level 3       # exit 1 if below L3 — the CI gate (uses gate mode)
harness-score --diff base.json    # compare maturity against a previous --json report
harness-score --config .harness-score.json
harness-score --scope user        # include user-level harness in effective score
harness-score --gate maturity     # or effective — which score --min-level uses
harness-score --repos ~/work      # team mode: every Git repository inside ~/work
```

### Scanning many repositories {#team-mode}

Pass several paths, or `--repos <dir>` to scan every Git repository directly
inside a folder. Each repository is scanned exactly as a single run would scan
it; the output adds one summary for the whole team: the level spread, the
average score, which tools are configured where, and the failing checks that
recur across the most repositories (the fixes with the widest reach).

```bash
harness-score --repos ~/work                  # every Git repo in ~/work
harness-score ./api ./web ./mobile            # explicit list
harness-score --repos ~/work --md team.md     # markdown team report
harness-score --repos ~/work --json           # aggregate JSON
harness-score --repos ~/work --min-level 2    # exit 1 if any repo is below L2
harness-score --repos ~/work --diff last-month.json   # what moved since a saved run
```

Each repository keeps its own `.harness-score.json`, where it can also declare
itself [report-only](#report-only). `--badge` describes one repository and is
not available in team mode. An incomplete scan is listed but left out of the
summary, and the run exits 2.

To see how the team moved, save a run with `--json > last-month.json`, then
later pass it to `--diff`. The report lists which repositories improved or
regressed (with the checks that now fail or were fixed), how the level spread
shifted, and which fixes now reach more or fewer repositories. Repositories are
matched by folder name; ones added or removed are listed. If the two runs used
different `harness-score` versions, the report warns that part of the movement
may come from the scoring model, not from your repositories.


**Keep a history.** Add `--history <dir>` and each run saves `<dir>/YYYY-MM-DD.json`
(plain files you own; a second run on the same day replaces that day's file). The
next run compares itself with the latest earlier snapshot, so a weekly CI job
gives you "what moved since last week" with no extra flag. Commit the folder, or
keep it as a CI artifact. Snapshots contain repository paths, so think before committing them to a public repository. A snapshot that cannot be read or compared (corrupt, from an old version, or measured with another gate) is skipped with a warning and the run still saves today's snapshot.

**Group repositories by team.** `--teams teams.json` reads
`{"teams": {"Payments": ["api", "ledger"], "Web": ["site", "app"]}}` (folder names)
and adds a per-team average, lowest level and level spread. Repositories listed
nowhere appear under "Unassigned"; a name that was not scanned is flagged. A team list can also be written as `[{"name": "Payments", "repos": ["api"]}]` when the exact order of teams matters (a JSON object always lists numeric names such as `2024` first).

**One page to share.** `--html report.html` writes a single self-contained page:
level spread, teams, what moved since the baseline, the fixes that help the most
repositories and, with `--history`, the average score over time. It has no scripts
and loads nothing from the internet, so you can email it, attach it to a ticket or
open it offline.

```bash
harness-score --repos ~/work --teams teams.json --history ./harness-history --html report.html
```

### Scanning a whole GitHub organization {#org-mode}

::: warning Available from 2.0.0
`--org`, `--include-archived`, `--include-forks`, `--org-cache` and `--org-concurrency` first ship in 2.0.0.
:::

`harness-score --org acme` scores every repository of a GitHub organization (or
user) without cloning anything, then prints the same team report as `--repos`:
the level spread, the average score and the fixes with the widest reach.
`--json`, `--md`, `--html`, `--teams`, `--history`, `--diff` and `--min-level`
all work, and the scores match a local scan of the same commit.

```bash
export GITHUB_TOKEN=...                       # or: gh auth login
harness-score --org acme                      # public and private repositories the token can see
harness-score --org acme --html report.html --history ./harness-history
harness-score --org acme --org-cache ./.org-cache   # resumable: a stopped run continues where it stopped
```

**This is the one place the scanner uses the network**, and only when you pass
`--org`; every other run stays offline, and the network code is not even loaded.
It sends the token to `api.github.com` and `raw.githubusercontent.com` only, and
reads the repository list, each file tree and just the files the checks need.
The token comes from `GITHUB_TOKEN`, `GH_TOKEN` or an existing `gh auth login`;
it is never accepted as an argument, printed or saved. Without a token only
public repositories are reachable, at GitHub's 60 requests per hour.

- **Which repositories.** Archived repositories and forks are skipped; add
  `--include-archived` or `--include-forks` to score them. Empty repositories
  are skipped too.
- **Rate limits.** Short waits are taken automatically. When GitHub asks for a
  long wait, the run stops, prints what was not scanned and exits 2; with
  `--org-cache <dir>` (one JSON file per repository, keyed by commit) running the
  same command again continues from there. Unchanged commits are answered from
  the cache.
- **Large organizations.** `--org-concurrency <n>` (default 4, at most 16) sets
  how many repositories are scored in parallel. A repository too large for
  GitHub to list in one request, or needing more than 1,500 files read, is
  reported as not scanned (score it locally) and the run exits 2.
- **Limits.** `--config`, `--scope`, `--references`, `--conflicts`, `--policy`, `--as-of`, `--sarif`, `--junit` and `--codequality` read local
  files and are not available with `--org`; a repository's own
  `.harness-score.json` is honored, and user-level harness files are never read.
- **A partial run says so.** `--org --json` prints an `org-report` document with
  `scanComplete` and a `coverage` block (`selected`, `scanned`, `failed`,
  `notScanned` and the skipped repositories with reasons), the team report under
  `team`. The terminal, Markdown and HTML reports start with "INCOMPLETE: N of M
  repositories", so a partial report cannot pass for a full one.
- **The cache holds private data.** `--org-cache` stores each scanned repository's
  report on disk, including evidence lines quoted from its files, even for private
  repositories, in owner-only files; never the token. Delete the folder
  (`rm -r <dir>`) when you no longer need it. Keep it out of any repository you commit. An entry is
  reused only for the same commit, the same scanner build and the same settings.
  It also saves one API request per repository only on re-runs; without a cache
  each repository costs two to three requests (60 per hour unauthenticated).
- **Per-repository configuration.** Each repository's own `.harness-score.json`
  (including `reportOnly`) is honored, as in a local scan.
- **Reports over time.** `--html`, `--history` and `--diff` work as in team mode. A run that left repositories out does not save a history snapshot (the next comparison would report them as removed), and a diff made from it carries `scanComplete: false` and `coverage`. `--org-group-by topics` groups repositories by their GitHub topics; use `--teams <file>` instead for your own grouping (not both).

### Tracking score over time {#diff-mode}

`--diff <file>` compares the current scan against a baseline report saved
from an earlier `--json` run — the level and score deltas, per-dimension
movement, and exactly which checks flipped:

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

`--diff` works with `--json` (adds `current`/`baseline`/`diff` to the
payload) and `--md` (adds a "Compared to baseline" section) too — this is
what the GitHub Action uses to post "harness score moved from L2 to L3"
comments on pull requests.

## Generate the missing files {#init}

```bash
npx harness-score init            # preview: files, evidence, level before and after
npx harness-score init --write    # create the files that do not exist yet
npx harness-score init --force    # also overwrite existing files (explicit, never the default)
```

`init` goes from the score to the fix. It reads facts from the repository (`package.json` scripts and lockfile, `pyproject.toml`, `go.mod`, `Cargo.toml`, `Makefile` targets, linter configs, top-level directories, CI workflow names) and writes an `AGENTS.md` with the real commands, and a `.claude/settings.json` with a deny rule for force pushes (when `.git` exists), a deny rule for `.env` reads (when such files exist) and a feedback hook that runs the detected formatter or linter after each edit.

If the repository already has a `CLAUDE.md`, `.claude/CLAUDE.md` or `GEMINI.md`, `init` does not write a second set of instructions: it writes an `AGENTS.md` that only points to that file, so tools that read `AGENTS.md` find the same text and the instructions have one source. The score judges a pointer by the file it points to.

For the tools a repository already uses, `init` writes that tool's file instead: `.cursor/hooks.json` with a lint feedback hook when `.cursor/` or `.cursorrules` exists, and `.codex/rules/default.rules` with a `forbidden` force-push rule when `.codex/` exists. Claude Code is the default when no tool is visible. Cursor gates need a script, so none is invented.

Gemini CLI (`GEMINI.md` or `.gemini/`) gets `.gemini/settings.json` with an `AfterTool` lint hook, and GitHub Copilot (`.github/copilot-instructions.md` or `.github/hooks/`) gets `.github/hooks/lint-after-edit.json` with a `postToolUse` lint hook. Only a fast linter (eslint, ruff, rubocop, composer lint) is wired to run after every edit; compile-bound ones such as clippy or golangci-lint stay in the `AGENTS.md` checklist. Kiro is not written yet because its hook format is not confirmed.

It is deterministic (no LLM, no network) and conservative: a file with nothing real to say is not generated, sections without detected facts are left out instead of padded, and the preview shows the score before and after, computed on the files it would write. Anything it cannot read from the repository (architecture, non-negotiables, scoped rules, skills) is listed as still needing a human. An existing file is never overwritten without `--force`, and symbolic links are never written through. To scan a directory literally named `init`, pass `./init`.

## The Cursor plugin {#the-cursor-plugin}

Install **Harness Score** from [its plugin directory in this repo](https://github.com/paladini/harness-score/tree/main/plugins/cursor)
(the Cursor Marketplace listing is submitted and pending review — this link
will move there once it's live) and you get:

- **`/harness-audit`** — runs the scanner on the open workspace and has the
  agent present the report with its top remediations.
- **The `harness-engineering` skill** — when you then say "fix it" or
  "improve my harness", the agent knows how to write the missing artifacts
  following this guide's recipes.

The analysis itself is always the deterministic CLI; the model only presents
results and applies fixes you ask for.

## The CI gate {#ci-gate}

Harnesses regress silently — someone deletes `hooks.json` in a cleanup, a
rules file rots. Ratchet your level in CI:

```yaml
- name: Harness gate
  run: npx -y harness-score --min-level 3
```

Or use the packaged action, which also emits the badge:

```yaml
- uses: paladini/harness-score@v1
  with:
    min-level: '3'
    badge: 'harness-badge.svg'
    # include-user-harness: 'true'   # optional: effective score overlay
    # gate: 'maturity'               # default — official repo maturity
```

### Report-only repositories {#report-only}

A legacy repository may sit below the minimum you require of new services. To
keep it in the report without failing CI, declare it in that repository's own
`.harness-score.json`:

```json
{ "reportOnly": true }
```

The repository is still scanned, scored, listed and counted in the team averages.
Only one thing changes: a level below `--min-level` no longer fails the run for
it. The terminal, Markdown and JSON reports and the Action's job summary say that
the minimum was not enforced and why.

With a minimum of L2, a report-only legacy repository at L0 and one new service:

| Scan | New service at L1 | New service at L2 |
|---|---|---|
| Team scan | exit 1, only the service is named as failing | exit 0 |
| Team scan with `--enforce-min-level` | exit 1, both are named | exit 1, the legacy repository is named |
| Legacy repository alone | exit 0 | exit 0 |
| New service alone | exit 1 | exit 0 |

An invalid configuration, a usage error or an incomplete gated scan still exits 2.

```yaml
# Team scan: legacy repositories are listed, new services are held to L2
- run: npx -y harness-score@1.17.0 --repos ./checkouts --min-level 2 --md team.md

# Or in each repository, with the Action
- uses: paladini/harness-score@v1
  with:
    min-level: '2'
    # enforce-min-level: 'true'   # ignore reportOnly
```

**Who decides.** `--enforce-min-level` (Action input `enforce-min-level`) comes
first, then the file passed with `--config`, then the repository's own file. An
explicit `--config` replaces the repository's file completely: without
`reportOnly` in it, every scanned repository is enforced; with it, none is.

**Governance.** Anyone who can change `.harness-score.json` can exempt the
repository, including in the pull request being checked. Require review of that
file (for example with `CODEOWNERS`), or set `--enforce-min-level` in a workflow
that the pull request cannot edit.

**Rollout order.** `reportOnly` needs harness-score 1.17.0 or later. Older
versions reject unknown keys and exit 2, so first upgrade every CLI and Action
pin that scans the repository, and only then commit the key. An older pinned
Action running a newer CLI through `version` ignores the declaration and keeps
enforcing the minimum. `enforce-min-level: 'true'` also needs 1.17.0 or later.

### Company policy and waivers {#policies-and-waivers}

_Available from 1.20.0._ Older versions reject `policy`, `waivers` and `--policy` as unknown.

A company can set its own bar and record justified exceptions, without touching
the score. There are two pieces.

**A shared policy** is a local JSON file that many repositories reuse:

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

Apply it with `--policy ../policies/acme.json`. A repository can also name one in
its `.harness-score.json` with `"policy": "policies/acme.json"`, but that path must stay
inside the repository (symlinks that leave it are refused), because the file is
controlled by whoever edits the repository. The file is read from disk only:
harness-score never fetches it, never runs code from a scanned repository (unless you pass `--verify`) and
never prints a policy file's content in an error.

**Waivers** live in the repository's `.harness-score.json`. Each one needs a
check, a reason, an owner and an expiry date:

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

What each one does:

- `require` lists checks that must pass in every repository. A required check
  that fails is a policy violation and the run exits 1.
- A waiver excuses one failing required check until its `expires` date,
  inclusive. After that day the violation returns, so exceptions cannot linger.
- `maxWaiverDays` rejects waivers that expire too far ahead. `noWaiver` lists
  checks nobody may waive. `HYG-03`, `HYG-04` and `HYG-06` (leaked credentials)
  can never be waived.
- Turning a required check `off` in `rules` is a violation, not an exemption.
- `minLevel` is the level the repository must really reach.
- `allowRepoWaivers: false` makes the policy ignore waivers written in a
  repository's own config (they are shown as `rejected`). Only the policy's own
  `approvedWaivers` (same fields as a waiver, applied to every repository that uses
  the policy) count. Use it when waivers must be approved by the company, not by
  the team being checked.
- `noExclude: true` makes any repository that sets `scan.exclude` violate the policy. Without it, a required check that fails and only passes because `scan.exclude` hides the evidence is a `required-excluded` violation (available from 1.21.0).

**The score never moves.** A waiver changes only the policy verdict. Points,
percent, level, dimensions and every check result stay exactly as measured, so
two repositories stay comparable. Every terminal, Markdown and JSON report lists
each waiver with its owner, expiry date, reason and status (`active`, `expired`,
`unused` or `rejected`) in a `policy` block. Waivers that no longer excuse
anything are flagged `unused` so they get removed.

**The result depends on the day.** Expiry is judged against today's date (UTC),
and the report records it as `policy.asOf`. To get the same answer on any day,
for tests or to see what breaks next month, pass `--as-of 2027-04-01`. Nothing
else in harness-score reads the clock.

```bash
harness-score --policy ../policies/acme.json --min-level 2
harness-score --policy ../policies/acme.json --as-of 2027-04-01   # what expires by April
```

In team mode (`--repos`), each repository is judged against its own waivers and
every violation is listed on stderr with the repository path.

**Governance.** Whoever can edit `.harness-score.json` can add a waiver, in the
pull request being checked too. Every active repo-local waiver is printed on
stderr as "waiver granted by repo config", but that is not approval: reviewers
must approve edits to this file, ideally with `CODEOWNERS` on
`.harness-score.json`. To take the decision away from the repository, pass
`--policy` from a workflow the pull request cannot edit, with
`"allowRepoWaivers": false`. `reportOnly` relaxes `--min-level` only; policy violations
still fail the run.

In `--json`, the `policy` block (documented in the [JSON contract](/reference/json-contract)) lists each waiver and each violation as a finding with a stable `id` (such as `required-failing:HKS-01`), `severity`, `message`, a paste-ready `fix` and a `docsUrl`. It is the one optional section that changes the exit code, and `policy.asOf` is the one date in a report: the day expiry was judged, not a timestamp.

## Show your maturity {#show-your-maturity}

Harness Score ships **two branded SVG formats** in the same visual language
as the scanner's progress bars — no shields.io, no paid service, no network at
render time:

| Format | Files | Shows | Best for |
|---|---|---|---|
| **Badge** | `harness-badge.svg` or `badge-l0.svg` … `badge-l4.svg` | `harness` · `L4` | README row (112×20 pill) |
| **Share card** | `card-l0.svg` … `card-l4.svg` | Full banner with level name | Social posts, repo hero (860×240) |

The badge always shows **only the level** (`L0`–`L4`). Level names
(Unharnessed, Guided, …) live on the share cards and in the scanner output.

The pill looks identical whether CI regenerates it or you pin a static file —
only the wiring differs.

### Badge — auto-updating (recommended)

`harness-score --badge` writes an SVG for whatever level the scanner detects.
Wire it into CI once; the README image updates itself as your harness improves.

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

Reference the published file from your README — full copy-paste recipes in
[Embed snippets](#embed-snippets):

```md
<img alt="Harness Score" src="https://raw.githubusercontent.com/<you>/<repo>/badges/harness-badge.svg" height="20">
```

Set `height="20"` on the `<img>` so the pill lines up with npm/CI shields in
the same row (112×20 SVG; level only — score percent stays in the CLI report).

Dogfood example (this guide's live badge on GitHub Pages):

<div class="hs-visual">
  <p class="hs-visual-label">Badge (this repo)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" src="/harness-badge.svg" alt="Harness Score" height="20">
  </div>
</div>

The matching share card for the detected level is published as
`harness-card.svg` (currently L4 for this repository):

<img class="hs-share-card" src="/harness-card.svg" alt="Harness Score L4 · Self-correcting">

### Badge — pin a level

Same pill, static file — pick `badge-l0.svg` … `badge-l4.svg` if you do not
want CI to regenerate the image. See [Embed snippets](#embed-snippets) for
Markdown, HTML, iframe, JSX, and more.

### Share card

For a hero image or social post, use the banner card — it includes the level
name (`Unharnessed`, `Guided`, …):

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
  <p class="hs-visual-detail">Download any level from the table above — cards include the level name.</p>
</div>

## Embed snippets {#embed-snippets}

Copy-paste recipes for sharing. Replace placeholders:

| Placeholder | Auto-updating badge | Pinned badge (level `{N}`) | Share card |
|---|---|---|---|
| `{BADGE_URL}` | `https://raw.githubusercontent.com/{owner}/{repo}/badges/harness-badge.svg` | `https://paladini.github.io/harness-score/maturity/badge-l{N}.svg` | — |
| `{CARD_URL}` | — | — | `https://paladini.github.io/harness-score/maturity/card-l{N}.svg` |
| `{LINK}` | Your repo or `https://paladini.github.io/harness-score/` | Same | Same |

`{N}` is `0`–`4`. This repository's live badge (no CI on your fork needed):
`https://raw.githubusercontent.com/paladini/harness-score/main/docs/public/harness-badge.svg`

**Badge size:** 112×20 — always set `height="20"` (or `height={20}`) so the pill
lines up with shields.io badges in the same row.

### Badge — Markdown

Image only (GitHub, GitLab, dev.to — use HTML if plain `![]()` stretches):

```md
<img alt="Harness Score L4" src="{BADGE_URL}" height="20">
```

Linked (clickable):

```md
[![Harness Score L4]({BADGE_URL})]({LINK})
```

Reference-style:

```md
[![Harness Score][hs-badge]][hs-link]

[hs-badge]: {BADGE_URL}
[hs-link]: {LINK}
```

### Badge — HTML

```html
<img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
```

Linked:

```html
<a href="{LINK}">
  <img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
</a>
```

### Badge — iframe

For CMS or wikis that only allow iframes (not `<img>`):

```html
<iframe
  src="{BADGE_URL}"
  title="Harness Score L4"
  width="112"
  height="20"
  style="border:0;overflow:hidden"
></iframe>
```

### Badge — SVG object / embed

```html
<object data="{BADGE_URL}" type="image/svg+xml" width="112" height="20">
  <a href="{BADGE_URL}">Harness Score L4</a>
</object>
```

```html
<embed src="{BADGE_URL}" type="image/svg+xml" width="112" height="20" />
```

### Badge — JSX / React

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

### Badge — AsciiDoc

```asciidoc
image:{BADGE_URL}[Harness Score L4,link={LINK},height=20]
```

### Badge — BBCode (forums)

```text
[url={LINK}][img]{BADGE_URL}[/img][/url]
```

### Badge — direct URL

Paste in chat, Notion image block, Slack, Discord, or any tool that accepts a
raw image URL:

```text
{BADGE_URL}
```

### Share card — Markdown / HTML

Banner for README hero, blog posts, or social previews (`{N}` = `0`–`4`):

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

### Share card — iframe

```html
<iframe
  src="{CARD_URL}"
  title="Harness Score L4 · Self-correcting"
  width="560"
  height="157"
  style="border:0;max-width:100%"
></iframe>
```

### Share card — direct URL

```text
{CARD_URL}
```

### Worked example (pinned L3 badge)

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

> **shields.io fan?** Your Action can also write a small JSON file and point a
> [shields endpoint](https://shields.io/badges/endpoint-badge) at it
> (`{ "schemaVersion": 1, "label": "harness", "message": "L3", "color": "brightgreen" }`).
> The brand SVGs above are self-contained and need no third party.

## The check catalog {#the-check-catalog}

Every check the scanner runs, with its remediation recipe. Check IDs are
stable; the CLI links each failure to its entry here.

### Context & Guides (20 pts)

#### CTX-01 · Agent context file present — 4 pts {#ctx-01}
A project guide exists: root `AGENTS.md`, `AGENT.md`, `AGENTS.local.md`, `CLAUDE.md`, or `GEMINI.md`, or Claude
Code instructions at `.claude/CLAUDE.md` or `.claude/AGENTS.md`, or Command Code project memory at
`.commandcode/AGENTS.md` (session-start
memory — not scoped rules), or JetBrains Junie's legacy `.junie/guidelines.md`. Junie's `.junie/AGENTS.md` counts as a nested
`AGENTS.md` rule (CTX-03..06), as it did before Junie was a supported tool.
**Fix:** create `AGENTS.md` answering: what is this project, how do I build
and test it, what conventions hold, what must I never touch. Recipe in
[chapter 3](/guide/guides-feedforward#writing-an-agents-md-that-works).

#### CTX-02 · Context file is substantive — 3 pts {#ctx-02}
≥20 meaningful lines and ≥2 headings — a stub scores nothing.
Only real Markdown headings count: `#` headings and setext headings (a line
underlined with `===` or `---`). A `#` line inside a code block, an HTML
comment or frontmatter does not.
**Fix:** cover layout, build & test commands, conventions, and no-go zones.
Commands over descriptions; point to rules instead of pasting them.

#### CTX-03 · Scoped rules in use — 4 pts {#ctx-03}
At least one rule file for any supported tool (e.g. `.cursor/rules/*.mdc`,
`.windsurf/rules/*.md`, `.clinerules/*.md`, `.cline/rules/*.md`,
`.devin/rules/*.md`, `.continue/rules/*.md`, `.github/copilot-instructions.md`,
`.github/instructions/*.instructions.md`, `.rules`, `.agents/rules/*`, `.claude/rules/**/*.md`, `.junie/rules/*.md`, `.kilo/rules/*.md`, `.kiro/steering/*.md`, `.grok/rules/*.md`).
Nested context files in code subdirectories (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`
below the root, but not `.claude/CLAUDE.md` or `.claude/AGENTS.md`) also count —
they are directory-scoped rules in tools like Claude Code and Codex.
**Fix:** start with one short always-on rule holding your non-negotiables,
then add path-scoped rules per area (or nested context files per subtree).

#### CTX-04 · Rules have valid frontmatter — 3 pts {#ctx-04}
Every rule declares activation metadata (`description`, `globs`/`trigger`/`paths`/`applyTo`, or `alwaysApply`).
Rules a tool auto-loads without metadata — `.continue/rules/*`, `.cline/rules/*`,
`.clinerules/*`, `.rules`, `.github/copilot-instructions.md`, `.junie/rules/*`, `.kilo/rules/*`, `.kiro/steering/*`, `.grok/rules/*`, `.claude/rules/*`
(optional `paths` only), and nested context files — pass by construction.
**Fix:** add the frontmatter block; without it the agent can't decide when the
rule applies.

#### CTX-05 · Rules are scoped — 2 pts {#ctx-05}
Not every rule is blanket always-on. Nested context files count as scoped —
they apply only to their subtree. Claude Code `.claude/rules/*.md` without
`paths` frontmatter is always-on; omit `paths` on only one rule, or scope
with `paths:`.
**Fix:** scope rules to paths (`globs:`, `trigger:` glob, `paths:`, `applyTo:`, Kiro `inclusion: fileMatch`)
so they load only when relevant — every always-on rule taxes every request's context.

#### CTX-06 · No bloated rules — 2 pts {#ctx-06}
No single rule exceeds 500 lines.
**Fix:** split by concern, or move procedural content into a skill.

#### CTX-07 · README present — 1 pt {#ctx-07}
**Fix:** add a README.md; it's the first orientation document for humans and
a fallback for agents.

#### CTX-08 · No legacy .cursorrules — 1 pt {#ctx-08}
The deprecated single-file format is absent (or modern scoped rules also exist).
**Fix:** migrate `.cursorrules` content into scoped rules for your tool.

### Skills & Commands (17 pts)

#### SKL-01 · At least one skill — 4 pts {#skl-01}
A `SKILL.md` under `.cursor/skills/<name>/`, `.claude/skills/<name>/`, `.commandcode/skills/**/`, `.agents/skills/<name>/`, `.cline/skills/<name>/`, `.clinerules/skills/<name>/`, `.devin/skills/<name>/`, `.junie/skills/<name>/`, `.kilo/skills/<name>/`, `.kiro/skills/<name>/`, `.grok/skills/<name>/`, `.gemini/skills/<name>/`, `.github/skills/<name>/`, `.opencode/skills/<name>/`, or — when the scan root is a Claude Code or Cursor plugin repository — under default plugin `skills/<name>/` (manifest at `.claude-plugin/plugin.json` or `.cursor-plugin/plugin.json` at the scan root).
**Fix:** package your most repeated procedure (deploy, release, migration)
as a skill — [chapter 3](/guide/guides-feedforward#skills-the-procedural-layer).

#### SKL-02 · Skills declare name and description — 3 pts {#skl-02}
Frontmatter with `name:` and `description:` on every skill.
**Fix:** the agent decides whether to load a skill from these two fields
alone; without them the skill is invisible.

#### SKL-03 · Explicit workflows/commands defined — 3 pts {#skl-03}
Command or workflow files (`.cursor/commands/`, `.windsurf/workflows/`,
`.claude/commands/`, `.commandcode/commands/**/*.md`, `.continue/prompts/`, `.zed/commands/`, `.agents/workflows/`, `.github/prompts/`, `.opencode/commands/`, `.devin/workflows/`, `.cline/workflows/`, `.clinerules/workflows/`, `.gemini/commands/`, `.junie/commands/`, `.kilo/commands/`, `.kiro/workflows/`, or plugin `commands/` at the scan root).
**Fix:** encode workflows you trigger deliberately (`/review`, `/release`)
as command/workflow files.

#### SKL-04 · Skill descriptions are trigger-worthy — 2 pts {#skl-04}
Descriptions ≥40 characters.
**Fix:** write descriptions as trigger conditions — "Use when the user asks
to deploy or release; covers tagging, pipeline, rollback, smoke tests."

#### AGT-01 · Custom subagent defined — 3 pts {#agt-01}
A delegable subagent file under `.cursor/agents/`, `.claude/agents/`, `.opencode/agents/`, `.devin/agents/`, `.codex/agents/*.toml`, `.gemini/agents/`, `.junie/agents/`, `.kilo/agents/`, `.kiro/agents/`, or plugin `agents/` at the scan root. Copilot custom agents identify the tool but are not counted as subagents.
**Fix:** package a purpose-built subagent for a job the primary agent should
delegate (planning, review, release) — see
[Subagents](/guide/cursor-harness-surface#subagents-purpose-built-delegates)
in chapter 2.

#### AGT-02 · Subagents declare name and description — 2 pts {#agt-02}
`name` and `description` on every subagent definition: frontmatter in Markdown agents, top-level keys in Codex `.codex/agents/*.toml` agents.
**Fix:** the parent agent decides whether to delegate from these two fields
alone; without them the subagent is never invoked.

### Hooks & Guardrails (14 pts)

Harness artifacts are recognized both from a repository root by their canonical path and when
the tool directory itself is the scan root. For example, scanning `.claude` recognizes the
physical `settings.json`, `hooks/`, `skills/`, and `agents/` paths as their `.claude/...`
equivalents; scanning `.devin` similarly recognizes `hooks.v1.json`, `config.json` (`hooks` key),
`hooks/`, and `skills/`. Scanning a plugin repository root (`.claude-plugin/plugin.json` or
`.cursor-plugin/plugin.json` at the scan root) recognizes default `skills/`, `commands/`, `agents/`,
and `hooks/hooks.json` as their tool-canonical equivalents. Nested plugin manifests elsewhere in the
tree do not enable this aliasing. Generic roots named something else do not receive this treatment.
Evidence always uses the physical path that was read.

**Antigravity, Cline and OpenCode.** Antigravity's `.agents/hooks.json` is a map of named hooks;
each enabled hook's events are merged, `PreToolUse` counts as a gate (HKS-03), and `PostToolUse` or
`Stop` as feedback (HKS-04). Hooks with `"enabled": false` register nothing. Cline hooks are one
script per event in `.cline/hooks/` or `.clinerules/hooks/`, named after the event (`PreToolUse`,
or `PreToolUse.ps1` on Windows); `PreToolUse` is a gate, `PostToolUse` or `TaskComplete` feedback,
and other files in the folder are ignored. The executable bit is not checked. OpenCode plugins in
`.opencode/plugins/*.{ts,js}` are code, so they identify OpenCode but do not count toward this dimension.

#### HKS-01 · Hooks configuration present and valid JSON — 4 pts {#hks-01}
`.cursor/hooks.json`, `.claude/settings.json` (`hooks` key), `.commandcode/settings.json` (`hooks` key), `.github/hooks/*.json`, `.gemini/settings.json` (`hooks` key), `.agents/hooks.json` (Antigravity), `.kiro/hooks/*.json`, `.cline/hooks/<Event>` / `.clinerules/hooks/<Event>`,
`.codex/hooks.json` or inline `[[hooks.*]]` in `.codex/config.toml`, plugin `hooks/hooks.json` at the scan root, `.devin/hooks.v1.json` (standalone
event map), or `.devin/config.json` (`hooks` key) exists and parses as JSON. When several configs
exist, a valid non-empty config wins; native-root depth, gate and feedback coverage (a gate counts more than feedback), hook scripts
that exist, event count, and lexical path provide deterministic tie-breakers. Gitignored `.devin/config.local.json` is not scanned.
**Fix:** create hooks config and grow from the recipes in
[chapter 5](/guide/guardrails-and-safety#gate-hooks).

#### HKS-02 · Hook events and handlers are structurally valid — 2 pts {#hks-02}
The event map is non-empty, every event contains valid handlers, and required vendor metadata
such as Cursor's `version` is present. Claude Code handlers may use `command`, `http`, `mcp_tool`,
`prompt`, or `agent`; each type must provide its required fields. The catalog includes all 31
documented Claude Code events: `SessionStart`, `Setup`, `InstructionsLoaded`, `UserPromptSubmit`,
`UserPromptExpansion`, `MessageDisplay`, `PreToolUse`, `PermissionRequest`, `PostToolUse`,
`PostToolUseFailure`, `PostToolBatch`, `PermissionDenied`, `Notification`, `SubagentStart`,
`SubagentStop`, `TaskCreated`, `TaskCompleted`, `Stop`, `StopFailure`, `TeammateIdle`,
`ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`,
`PreCompact`, `PostCompact`, `SessionEnd`, `Elicitation`, and `ElicitationResult`. Devin's
standalone map documents `PreToolUse`, `PostToolUse`, `PermissionRequest`, `UserPromptSubmit`,
`Stop`, `PostCompaction`, `SessionStart`, and `SessionEnd` (no `version` field required).
**Forward compatibility:** an unknown but structurally valid event keeps its points and emits an
`unknown-hook-event` warning. Empty or malformed events still fail.

#### HKS-03 · Risky operations are gated — 4 pts {#hks-03}
A gate hook registered (Cursor: `beforeShellExecution`, `beforeMCPExecution`,
`preToolUse`, or `beforeReadFile`; Claude Code, Command Code, Codex, or Devin: `PreToolUse` or
`PermissionRequest`; Copilot: `preToolUse` or `permissionRequest`; Antigravity, Cline: `PreToolUse`; Gemini CLI: `BeforeTool`; Kiro: `PreToolUse` or `PermissionRequest`).
Or a committed declarative guardrail, which the tool enforces without running repository code: `.claude/settings.json` (`permissions.deny`, `permissions.ask` or `sandbox.enabled: true`), `.codex/rules/*.rules` (`prefix_rule` with `decision = "forbidden"` or `"prompt"`), `opencode.json(c)` (`ask`/`deny` permission rules, global or per agent), `.kiro/settings/sandbox.json` (`"enabled": true`). Rules kept outside the repository (Kiro `permissions.yaml`, user-level Grok Build rules) are not read.
**Fix:** add the destructive-command deny gate from chapter 5 — prose rules
are requests; gates are facts.

#### HKS-04 · Feedback hook observes output — 2 pts {#hks-04}
A feedback hook registered (Cursor: `afterFileEdit`, `postToolUse`, …;
Claude Code/Codex: `PostToolUse`; Command Code: `PostToolUse` or `Stop`; Devin: `PostToolUse` or `Stop`; Copilot:
`postToolUse`, `postToolUseFailure`, or `agentStop`; Antigravity: `PostToolUse` or `Stop`; Cline: `PostToolUse` or `TaskComplete`; Gemini CLI: `AfterTool` or `AfterAgent`; Kiro: `PostToolUse`, `PostFileSave`, `Stop` or `SubagentStop`).
**Fix:** format-and-lint on edit gives the agent instant feedback inside the
session.

#### HKS-05 · Hook scripts present — 2 pts {#hks-05}
The scanner checks discovered repository-local paths in command executables, shell commands, and
`args` entries. It does not verify Git tracking; untracked files can pass. Paths under
`node_modules/.bin` are exempt from existence checks. Project-prefixed canonical paths such as
`${CLAUDE_PROJECT_DIR}/.claude/hooks/check.js` and `${DEVIN_PROJECT_DIR}/.devin/hooks/check.py`
also resolve to physical hook paths under native scan roots. Devin commands using the narrow
`os.path.join(os.environ['DEVIN_PROJECT_DIR'], …)` form are resolved without executing Python.
Valid non-command handlers pass with no applicable local scripts.
Leading shell `NAME=value` assignments and recognized output options such as
`--output` are not treated as input scripts.
**Fix:** commit every referenced local script; one missing path fails HKS-05.

### Sensors & Feedback (20 pts)

#### SNS-01 · Test runner configured — 6 pts {#sns-01}
A real test script/config (vitest, jest, pytest, go test, cargo test, rspec/minitest, dotnet test,
`node --test` when a file loads `node:test`, phpunit.xml, pest.php, …) or a declared Composer test package
(`phpunit/phpunit`, `pestphp/pest`, …).
For Cargo projects with a root `Cargo.toml`, Rust functions marked with `#[test]` in
`src/**/*.rs` count as static test evidence. They may be inside a `#[cfg(test)]`
module, but `#[cfg(test)]` alone is not sufficient; attributes in comments or string
literals do not count. This does not prove Cargo discovers or runs a test.
For Gradle Kotlin DSL, the scanner recognizes explicit JUnit or Kotlin test declarations in `build.gradle.kts`.
**Fix:** wire up the runner with one obvious entry point and document it in
AGENTS.md — tests are how the agent verifies its own work.

#### SNS-02 · Linter configured — 5 pts {#sns-02}
eslint/biome, ruff, golangci-lint, rubocop, phpcs/rector, or equivalent.
An applied Checkstyle, ktlint, or detekt plugin in `build.gradle.kts` also counts.
**Fix:** every convention expressible as a lint rule stops needing prose.

#### SNS-03 · Type checking in place — 4 pts {#sns-03}
tsconfig (ideally `strict: true`), mypy/pyright/ty, phpstan/psalm, or a
statically typed language.
An applied JVM or Android plugin in a Gradle Kotlin subproject also counts when the root `settings.gradle.kts` lists that subproject in a literal `include(...)`.
**Fix:** the type checker is the only sensor that reviews every agent edit
for free — [chapter 4](/guide/sensors-feedback#type-checking-the-free-sensor).

#### SNS-04 · Formatter configured — 3 pts {#sns-04}
prettier/biome/oxfmt, black/ruff-format, gofmt/rustfmt/dotnet format, rubocop, pint, or php-cs-fixer
(including `laravel/pint` in `composer.json` when no config file exists).
An applied Spotless plugin in `build.gradle.kts` also counts. Gradle sensor checks read the root build and subprojects declared with literal `include(...)` entries, including directories mapped with `projectDir = file("...")`. The checks resolve `libs.plugins` aliases and JUnit or Kotlin Test aliases used in `testImplementation(...)` from `gradle/libs.versions.toml`.
**Fix:** formatting noise in diffs hides real mistakes from review.

#### SNS-05 · Test files exist — 2 pts {#sns-05}
At least one actual test file in the tree.
**Fix:** a configured runner with zero tests is a green light nobody earned.

### CI Feedback (14 pts)

#### CI-01 · CI pipeline configured — 4 pts {#ci-01}
Buildkite pipelines are also detected at any depth using `buildkite.yml`, `.buildkite/pipeline.yml`, or `buildkite/pipeline.yml` (including `.yaml` variants).

Also detected at any depth: GitLab CI (`.gitlab-ci.yml` plus `include:` files under `.gitlab-ci/`), Azure Pipelines (`azure-pipelines.yml`), CircleCI (`.circleci/config.yml`), Jenkins (`Jenkinsfile`), Bitbucket Pipelines, Semaphore (`.semaphore/*.yml`), AppVeyor (`appveyor.yml`, `.appveyor.yml`), Cirrus CI (`.cirrus.yml`), Codefresh (`codefresh.yml`), Travis, Woodpecker/Drone and Cloud Build. CI-02 and CI-03 read only each provider's command keys, so a repo on any of them earns the same CI points as one on GitHub Actions. Only layouts confirmed in vendor documentation are matched.
GitHub Actions or Forgejo Actions workflow (or GitLab/CircleCI/Jenkins
equivalent), including a Google Cloud Build configuration under `cloudbuild/`
or a root `cloudbuild.yaml`. Gitea Actions (`.gitea/workflows/`), Travis CI, Woodpecker
and Drone files (`.travis.yml`, `.woodpecker/*.yaml`, `.woodpecker.yaml`, `.drone.yml`) count too.
Detection is filesystem-based at any depth below the scan root, so CI files in
nested workspace projects count. It does not verify that the provider actually
executes the file.
**Fix:** add `.github/workflows/ci.yml` running your sensors on every push.

#### CI-02 · CI runs the tests — 4 pts {#ci-02}
A test command in the CI file, or one reached from it: a package script, a make target or a shell script (two
levels), a Maven or Gradle build that does not skip tests, or the Julia and R test actions.
**Fix:** no agent-authored change should be mergeable without the suite
firing.

#### CI-03 · CI runs lint/typecheck — 3 pts {#ci-03}
**Fix:** cheap computational sensors belong on every push — keep quality
left.

#### CI-04 · Pre-commit checks installed — 3 pts {#ci-04}
husky/lint-staged, `pre-commit`, `.githooks/pre-commit`, or lefthook. Pre-commit configuration files are also detected within discovered paths.
**Fix:** the earliest feedback a commit can get; catches what on-edit hooks
missed before it enters history.
For a root Node.js package with a `test` script, the report recommends wiring
that script into the hook when it is fast enough and names the package manager
when it can identify one. Other stacks keep the general recommendation.

### Hygiene & Safety (23 pts)

#### HYG-01 · .gitignore present — 2 pts {#hyg-01}
**Fix:** agents commit what they see; make build output and local state
invisible.

#### HYG-02 · .gitignore covers env files — 3 pts {#hyg-02}
A `.env` pattern in .gitignore.
**Fix:** add `.env` and `.env.*` (allow `!.env.example`) — the cheapest
guardrail in existence.

#### HYG-03 · No unprotected .env files — 4 pts {#hyg-03}
No real env files in the tree unless gitignored and not tracked by git
(templates are fine). A committed env file fails even when `.gitignore`
matches it, because ignore rules don't untrack files, and so does any env
file when the git index can't be read.
**Fix:** move secrets out (`git rm --cached` committed env files); keep
`.env.example` documenting required variables.

#### HYG-04 · MCP config free of credentials — 4 pts {#hyg-04}
No credential signatures in MCP config (`.cursor/mcp.json`, `.mcp.json`,
`.agents/mcp_config.json`, `.continue/mcpServers/`, `.vscode/mcp.json`,
`opencode.json[c]`, `.codex/config.toml`, `.gemini/settings.json`, `.junie/mcp/mcp.json`, `kilo.jsonc`, `.kiro/settings/mcp.json`, `.grok/config.toml`, or Devin MCP config).
**Fix:** use `${ENV_VAR}` interpolation — an inlined key in MCP config is a
secret published to every clone.

#### HYG-05 · License present — 2 pts {#hyg-05}
A root `LICENSE`, `LICENSE.md`, `LICENSE.txt`, or `COPYING` file. Variants such as
`LICENSE-MIT`, `LICENCE`, and `UNLICENSE` count too.
**Not applicable** when that file is absent and the root `composer.json` or
`package.json` `license` is `proprietary` or `UNLICENSED` (a closed-source
declaration). The check drops out of the score numerator and denominator.
`"private": true` and Cargo `publish = false` do not do this. A missing file
next to an SPDX id such as `MIT` still fails.
**Fix:** add a LICENSE; required for open-source use and plugin marketplaces.

#### HYG-06 · No secrets in harness files — 2 pts {#hyg-06}
AGENTS.md, rules, and hooks config are clean of token signatures.
**Fix:** these files are loaded into model context every session — a key
there is exfiltrated by design.

#### HYG-07 · Lockfile committed — 3 pts {#hyg-07}
package-lock.json, uv.lock, Cargo.lock, go.sum, pdm.lock, pylock.toml, or
equivalent. npm-shrinkwrap.json also counts, but npm v12 no longer reads it,
so it only locks installs on npm 11 and earlier.
**Fix:** reproducible installs mean your sensors test the same dependency
tree everywhere.

#### HYG-08 · MCP config uses env interpolation for credentials — 3 pts {#hyg-08}
When an MCP config exists, any credential-shaped field (token, key, secret,
password…) identified in JSON, Continue YAML, OpenCode JSONC, or Codex TOML
references an environment variable or secret rather than holding a literal.
Each client's documented syntax counts: `${VAR}`, `${VAR:-}`, `${env:VAR}`, `${input:id}`, `{env:VAR}`, <code v-pre>${{ secrets.NAME }}</code>,
and Codex `*_env_var` keys and `env_http_headers` tables, which name a variable. The positive complement
to HYG-04. A non-empty fallback such as `${VAR:-value}` fails, because the
fallback is a literal committed to the repository.
**Not applicable** when the repository has no MCP config. Not using MCP is
not a missing interpolation setup, so the check drops out of the score
numerator and denominator. Adding a config later makes it applicable again.
**Fix:** reference secrets as `"${VAR_NAME}"` and document required
variables in `.env.example`.

## A worked improvement plan

Starting from a typical L0 product repo, one focused session per level:

1. **→ L1 (an afternoon).** Write `AGENTS.md` (CTX-01/02). Include build/test
   commands even if the sensors are weak — the agent will use them.
2. **→ L2 (a day).** Three scoped rules + one skill for your most repeated
   procedure (CTX-03…06, SKL-01/02). Fix hygiene: gitignore, env files,
   license (HYG-01…05).
3. **→ L3 (the real work, if sensors are missing).** Test runner + linter +
   strict types + `ci.yml` running all three (SNS-*, CI-01…03). If you
   already have them, this level is free.
4. **→ L4 (a morning).** The two hooks from chapter 5 — one gate, one
   formatter — committed with their scripts (HKS-*), pre-commit (CI-04),
   then `--min-level 4` in CI so it never regresses.
