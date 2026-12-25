# Harness Score GitHub Action

Runs the deterministic [harness-score](https://paladini.github.io/harness-score/)
scanner in CI: reports the repository's AI-harness maturity level, writes a
branded SVG pill (`harness` · `L4`), and (optionally) fails the build below a minimum level so your harness only ratchets up. Because
the badge is re-rendered for the detected level on every run, publishing it
once gives you a self-updating README badge for free.

## Usage

```yaml
jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: paladini/harness-score@v1
        with:
          min-level: '3'          # fail below L3 (0 = report only)
          badge: 'harness-badge.svg'
```

A per-run summary (level + dimension table) appears in the job summary. To
publish the badge, upload it as an artifact or commit it to a `badges`
branch, then reference it from your README:

The Action fails closed when the snapshot selected by `gate` is incomplete
(file-count limit, depth limit, or unreadable relevant path such as an
`unreadable-path` or `unreadable-directory`, plus out-of-root symlinks).
Complete maturity
outputs, badges, and reports remain authoritative when only an additional
effective scope is incomplete. In that case, `gate: maturity` can pass with a
warning, while `gate: effective` exits 2. Effective outputs remain empty until
the effective snapshot is complete.

Pin a full commit SHA instead of `v1` for maximum supply-chain stability. The legacy
`paladini/harness-score/action@<ref>` entrypoint remains compatible, but the
root entrypoint is the canonical path. GitHub's [Action metadata
format](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax)
does not define a `license` field. Dependency Review relies on GitHub's
Dependency Graph license data, which may be missing even when the Action's
repository has a valid license file. A hosted comparison using Harness Score
v1.8.3 confirmed that the canonical root path pinned to a full SHA is recognized
without an unknown-license warning, while the legacy `/action` subdirectory
path remains unknown. This result was reproduced with Dependency Review v4.9.0
and v5.0.0 ([v4.9.0 run](https://github.com/paladini/specgov/actions/runs/40555970849),
[v5.0.0 run](https://github.com/paladini/specgov/actions/runs/40555970835)).
Use `paladini/harness-score@<HARNESS_SCORE_SHA>` for the root entrypoint.

If your Dependency Review license policy blocks an unknown Harness Score
Action, add an exact package URL exception to the consumer repository's
Dependency Review configuration. Replace `<HARNESS_SCORE_SHA>` with the same
full commit SHA used by the `uses:` line:

```yaml
- uses: actions/dependency-review-action@<DEPENDENCY_REVIEW_SHA>
  with:
    allow-dependencies-licenses: >-
      pkg:githubactions/paladini/harness-score@<HARNESS_SCORE_SHA>
```

For the legacy subdirectory entrypoint, use
`pkg:githubactions/paladini/harness-score/action@<HARNESS_SCORE_SHA>` instead.
This exception permits that pinned Action despite missing license metadata; it
does not make Dependency Review report MIT. Update the package URL whenever the
Action SHA changes. See the [Dependency Review configuration
reference](https://github.com/actions/dependency-review-action#configuration-options)
for details.

```markdown
<img alt="Harness Score" src="https://raw.githubusercontent.com/<you>/<repo>/badges/harness-badge.svg" height="20">
```

## Pull-request comments

Set `comment: 'true'` on a `pull_request` workflow to get a sticky comment
showing the score delta against the PR's base branch — "harness score moved
from L2 to L3 in this PR" instead of just a snapshot. It updates the same
comment on every push (matched via a hidden marker), rather than posting a
new one each time.

Opt in to sticky comments by granting the calling workflow `pull-requests: write`
and enabling `comment: 'true'`.

For sticky comments on self-hosted runners, use GitHub Actions Runner v2.327.1
or later. [GitHub Script runtime requirements](https://github.com/actions/github-script/tree/v9#v8)

When `config` is set, the main scan, base-branch baseline, and current diff all
use that same explicit configuration. Leave `config` empty to preserve config
autodiscovery in each scanned tree.

```yaml
on:
  pull_request:

permissions:
  pull-requests: write

jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: paladini/harness-score@v1
        with:
          comment: 'true'
```

The comment shows the level and score before and after, the dimensions that
moved, and, for every check that newly fails, the title, its points and how to
fix it. It is posted even when the run fails the `min-level` gate, which is when
a pull request needs it most, with a line saying the gate failed. The comment
steps never fail the job themselves: if the base branch cannot be scanned or
compared (for example it has no harness yet), or the comment cannot be posted
(pull requests from forks have a read-only token), the step prints a warning and
a line in the job summary, and the gate result stands.

Under the hood this scans the PR head (the normal step above), then scans
the base branch's tip commit into a temporary `git worktree` and diffs the
two with `harness-score --diff` — no extra checkout step needed, and no
history is written back to your repository.

Two pushes in quick succession can race and post two comments instead of
updating one. If that matters for your repo, add a concurrency group scoped
to the PR:

```yaml
concurrency:
  group: harness-score-${{ github.event.pull_request.number }}
```

## Inputs

| Input | Default | Description |
|---|---|---|
| `min-level` | `0` | Fail when the complete gated score is below this level (0–4); any other value, including an empty one, or an incomplete gated snapshot exits 2 |
| `enforce-min-level` | `false` | Set to `true` to apply `min-level` even when the scan configuration sets `reportOnly`. Needs harness-score 1.17.0 or later |
| `badge` | `harness-badge.svg` | SVG pill (`harness` + level); empty to skip |
| `report` | _(empty)_ | Markdown report output path |
| `sarif` | _(empty)_ | SARIF 2.1.0 output path for GitHub Code Scanning (upload it with `github/codeql-action/upload-sarif`). Available from harness-score 1.18.0 |
| `working-directory` | `.` | Directory to scan |
| `version` | `1.21.0` | harness-score npm version or package spec |
| `verify` | `false` | Run `harness-score --verify`: executes the repository's test, lint and type commands and hooks and reports whether they work. Skipped (with a warning) on fork pull requests and untrusted events. Needs `version` 1.20.0 or later. See [Verify hooks and tests](#verify-hooks-and-tests-opt-in) |
| `verify-strict` | `false` | With `verify`: fail the step when verification finds an error. Needs harness-score 1.21.0 or later |
| `verify-timeout` | `120` | With `verify`: seconds each command or hook may run before it is stopped |
| `comment` | `false` | Post/update a sticky PR comment with the score delta (`pull_request` events only; requires `pull-requests: write`) |
| `include-user-harness` | `false` | Include the user-level harness in the effective snapshot |
| `include-system-harness` | `false` | Include the system-level harness in the effective snapshot |
| `gate` | `maturity` | Select which snapshot `min-level` and incomplete-scan failures use |
| `config` | _(empty)_ | Pass a specific scanner configuration file |

## Verify hooks and tests (opt-in)

`verify: 'true'` runs `harness-score --verify`, which **executes code from the
checked-out repository** (its test, lint and type commands, and its hooks) and
reports whether they work. It is off by default, results are shown as
annotations and in the job summary, and they never change the score or the
level. Add `verify-strict: 'true'` (harness-score 1.21.0 or later) to fail the
step on a verification error.

Because it runs repository code, the step refuses to run where that code is not
trusted, prints a warning and continues without failing:

- on `pull_request` events from a fork,
- on `pull_request_target`, `issue_comment`, `workflow_run` and any other event
  that is not `push`, `pull_request`, `workflow_dispatch`, `schedule` or
  `merge_group`,
- when the checkout left credentials in `.git/config`.

Use it like this:

```yaml
permissions:
  contents: read
jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false
      - uses: paladini/harness-score@v1
        with:
          version: '1.21.0'
          verify: 'true'
          verify-strict: 'true'
```

Give the job `contents: read` and no secrets: the code it runs is the
repository's own and is not sandboxed. A skipped verification is not a passing
one, so do not treat `verify-strict` as a gate for pull requests from forks.

## Outputs

`level` (0–4), `level-name`, and `percent` describe maturity and are published
only when maturity is complete. `effective-level` and `effective-percent` are
published only when the effective snapshot is complete. `enforced` is published
with the maturity outputs: `false` when `reportOnly` applies, otherwise `true`.
`verify-errors` is the number of verification findings with severity `error`; it is empty when verification did not run.

## Report-only repositories

When the repository's `.harness-score.json` (or the file in `config`) sets
`"reportOnly": true`, a level below `min-level` produces a notice instead of a
failure, and the job summary and pull-request comment say so. Incomplete scans
and invalid configuration still fail. A pull request can edit that file, so set
`enforce-min-level: 'true'` in a workflow it cannot edit when the minimum must
always apply. That input cancels only `reportOnly`: `rules` and `extends` in the
same file still change the score, so require review of the file as well. Upgrade
the Action before committing the key: versions before 1.17.0 reject it. See the
[guide](https://paladini.github.io/harness-score/guide/measure-and-improve#report-only).
