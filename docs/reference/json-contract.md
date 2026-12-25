# JSON contract

::: warning Available from 1.18.0
`schemaVersion`, `kind`, the JSON Schemas, the per-check `fix`, `harness-score explain` and `--list-checks` first ship in 1.18.0. Version 1.17.0 and earlier print none of them, and the compatibility promise below starts at 1.18.0.
:::

Everything harness-score prints with `--json` follows a published contract that you can build on: a version number, a JSON Schema for each document, and a written promise about what will and will not change.

The contract is for tools that read the output: CI steps, dashboards, SARIF or JUnit converters, an MCP server, your own scripts. It is not a promise about scores. A new release can add a check or retune a weight, and then the same repository scores differently. The report tells you when that happened (`maturityModelChanged` in a diff).

## The documents

Every document starts with `schemaVersion` and `kind`. `kind` tells you which document you hold, so you never have to guess from its shape.

| Command | `kind` | Schema |
|---|---|---|
| `harness-score <path> --json` | `report` | [report](https://paladini.github.io/harness-score/schemas/v1/report.schema.json) |
| `harness-score <path> --json --diff <baseline>` | `report-diff` | [report-diff](https://paladini.github.io/harness-score/schemas/v1/report-diff.schema.json) |
| `harness-score --repos <dir> --json` (or several paths) | `team` | [team-report](https://paladini.github.io/harness-score/schemas/v1/team-report.schema.json) |
| `harness-score --org <name> --json` (2.0.0) | `org-report` | [org-report](https://paladini.github.io/harness-score/schemas/v1/org-report.schema.json) |
| team mode with `--diff <baseline>`, or `--history` when it finds an earlier snapshot | `team-diff` | [team-diff](https://paladini.github.io/harness-score/schemas/v1/team-diff.schema.json) |
| a file written by `--history <dir>` | `team` plus `recordedAt` | [team-snapshot](https://paladini.github.io/harness-score/schemas/v1/team-snapshot.schema.json) |
| `harness-score init --json` | `init` | [init-result](https://paladini.github.io/harness-score/schemas/v1/init-result.schema.json) |
| `harness-score explain <check> --json` | `check-explanation` | [check-explanation](https://paladini.github.io/harness-score/schemas/v1/check-explanation.schema.json) |
| the MCP tool `harness_score` (`harness-score mcp`) | `agent-score` | [agent-score](https://paladini.github.io/harness-score/schemas/v1/agent-score.schema.json) |
| the MCP tool `harness_recheck` | `agent-recheck` | [agent-recheck](https://paladini.github.io/harness-score/schemas/v1/agent-recheck.schema.json) |
| `harness-score --list-checks --json` | `check-list` | [check-list](https://paladini.github.io/harness-score/schemas/v1/check-list.schema.json) |

The schemas are JSON Schema draft 2020-12. They also ship in the npm package, so you can validate offline:

```js
import schema from 'harness-score/schemas/v1/report.schema.json' with { type: 'json' };
```

`--json --diff` prints a `report-diff` document instead of a `report`, and team mode prints a `team-diff` instead of a `team` when a baseline is found. Branch on `kind`, not on whether you passed `--diff`.

## Compatibility promise

The promise starts with the first release that prints `schemaVersion`. Earlier releases printed no version and made no promise, so a report written by one has no `schemaVersion` and no `kind`.

Within one `schemaVersion`:

- **We add, we do not change.** New documents, new fields and new values in open sets can appear in any release. A field is never removed, renamed, retyped or given a different meaning.
- **You ignore what you do not know.** Read the fields you need and skip the rest. The schemas are open on purpose (they allow extra properties), so output from a newer release still validates against an older schema.
- **Closed enums stay closed.** These fields are a fixed list and get a new value only with a new `schemaVersion`: `severity`, `gate`, `verdicts.*.status`, `enforcement.reason`, reference `state`, `change` in both diffs and in team repository deltas, init file `action`, and the specification statuses. A test compares each of them with the TypeScript union in the source, so the two cannot differ.
- **Open sets can grow.** Handle an unknown value in `dimensions[].id`, `checks[].dimension`, `detectedHarnesses`, `scopes.effective`, `preset.resolved[].source`, `warnings[].code`, `verdicts.*.reasons[].code`, the reference fields `sourceArtifactKind`, `syntax`, `form`, `reasonCode` and `rule`, and conflict `kind`. The schemas mark them "Open set".
- **Ids are stable.** A check id such as `CTX-01` keeps its meaning. A retired check disappears from reports; its id is not reused.
- **Wording is not stable.** `title`, `evidence`, `remediation`, `fix`, `message` and every other human text can be reworded. Show it, do not parse it.
- **Order is not promised.** Read objects by key. Arrays that carry a documented order keep it: `checks` follow the catalog order (a test pins this) and team repositories are listed as given or by name.
- **Bytes are deterministic.** The same repository, config and tool version print the same document. There are no timestamps or random ids in a document; the only dates are `recordedAt` in a history snapshot and `policy.asOf` (see below).

`schemaVersion` is an integer. It increases only for a change that breaks a consumer, and only in a major release of the tool. When it does, the new schemas appear under `/schemas/v2/` and `v1` stays published.

`--diff` keeps accepting reports from before `schemaVersion` as baselines, and the document prints the baseline exactly as it read it. A baseline with a newer `schemaVersion` than the tool understands is refused with a message that says so and exit code 2; `--history` skips such a snapshot with a warning.

## The `fix` field

Every check that failed, applies to the repository and is not switched off carries `fix`: one paragraph, in the imperative, that an agent or a person can follow without more context.

```json
{
  "id": "CTX-01",
  "passed": false,
  "evidence": "No AGENTS.md, AGENT.md, ... at repository root, and no ...",
  "remediation": "Create an AGENTS.md or AGENT.md at the repository root describing ...",
  "fix": "Create AGENTS.md at the repository root. Say what the project is, give the exact build, test and lint commands, list the code conventions, and name the paths the agent must never touch."
}
```

`fix` is a template. It is the same on every run, for every repository, and no model writes it. `remediation` is the one-sentence summary that older versions already printed; it can mention what was found in your repository. Team reports repeat `fix` on each entry of `summary.topFailingChecks`.

To read the same guidance without a scan, run `harness-score explain <check>` or `harness-score --list-checks`. Both read from the same catalog and the same English documentation table as this site, and a test fails when they drift apart.

## Conventions for new fields

New features add to these documents. They follow these rules so that a consumer learns the shape once.

1. **Envelope.** A new command or output mode is a new `kind` with its own schema file. It starts with `schemaVersion` and `kind`.
2. **Opt-in sections.** A section that costs time or is informational appears only when its flag is given, and is named after the flag (`references`, `conflicts`). It never changes `score`, `level` or the exit code unless its own documentation says so, and it carries `scanComplete` when it needs a complete scan.
3. **Absent means absent.** An optional field is left out, not set to `null` or an empty placeholder. `null` is used only where the schema says "known, but has no value" (for example `averagePercent` when no repository was complete). Lists and maps are always present and may be empty.
4. **Names.** Keys are camelCase. Enum values and ids are kebab-case, except check ids (`CTX-01`). Counts are integers named for what they count. Percentages are integers from 0 to 100 named `percent`. Differences are `delta`. Booleans read as a positive fact (`complete`, `applicable`, `enforced`).
5. **Paths and positions.** Paths are POSIX and relative to the scanned root. A position is `{ "line": 1, "column": 1 }`, one-based. Absolute paths appear only in `root` and `resolvedRoots`, and a consumer should not depend on them.
6. **Findings.** Anything that points at a problem is an object with a stable `id` (or `rule`), a `severity` from the same list as checks, human `message` or `evidence`, a paste-ready `fix`, a `docsUrl`, and a location (`file`, `line`, `column`) when one exists. That is what SARIF, JUnit and Code Quality need, and what an agent needs to act.
7. **Reuse definitions.** A section that embeds a report, a check result or a team summary refers to the existing schema definition instead of copying it.
8. **Enums.** Say in the schema description whether a list is closed or an open set. When in doubt, make it an open set.
9. **Experimental areas.** A feature that is still changing puts its fields under an `experimental` object. Nothing under `experimental` is covered by the promise. When the feature settles, the fields move out in a minor release and stay under `experimental` for one more release.
10. **Tests.** Every new field is added to its schema and to a real output in `packages/cli/test/json-contract.test.ts`. The test validates real output against a strict copy of the schemas that rejects undeclared properties, so a field cannot ship without a schema entry.

### Exceptions for policies

Two documented exceptions to the rules above belong to policies and waivers:

- **A policy violation exits 1.** Rule 2 says an opt-in section never changes the exit code. A policy is different on purpose: the user turned enforcement on, so a violation fails the run the same way `--min-level` does. Without a policy, nothing changes.
- **`policy.asOf` is allowed.** Documents contain no clock, with one exception: `policy.asOf` records the date that waivers were judged against, so a reader can see why a waiver counted. `--as-of <date>` pins it, which makes the output repeatable. Without the flag it is today's date in UTC.

## What cannot change before 2.0

These are known imperfections. Fixing any of them would break a consumer, so they wait for `schemaVersion` 2 (the 2.0 release).

- `--json` prints a different top-level shape with `--diff`. `kind` makes it safe to handle, but one envelope for both is cleaner.
- `root` and `resolvedRoots[].absPath` are absolute paths of the machine that scanned, so the same repository does not print the same report on two machines.
- `truncated` repeats what `verdicts` says. `verdicts` is optional in the library type but always present in output.
- `effective` repeats the whole maturity snapshot when no extra scope is configured.
- `remediation` and `fix` overlap. A 2.0 contract would keep `fix` and drop or redefine `remediation`.
- `severity` allows `warn`, but configuration only accepts `off` and `error` today.
- A history snapshot adds `recordedAt` beside the team report instead of wrapping it.
- A diff embeds the whole baseline. A 2.0 diff would refer to it.

## Where the schemas live

`packages/cli/schemas/v1/` in the repository, `schemas/v1/` in the npm package, and `https://paladini.github.io/harness-score/schemas/v1/` on this site. The site copy is built from the package copy.
