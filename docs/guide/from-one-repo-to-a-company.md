# From one repository to a company

::: warning 2.0.0 is not released yet
The parts below marked **Available from 2.0.0** (`--org`, the MCP server) ship with 2.0.0. Everything else is already on npm. 2.0.0 is a product milestone: it changes no existing score, flag, exit code or JSON field.
:::

harness-score started as one command that scores one repository. Between 1.17 and 2.0 that command learned to cover a team, a monorepo, a whole GitHub organization and the coding agent itself, without changing how a score is computed. This page is the map.

The scanner stays what it was: local, read-only, no LLM and no telemetry. The only network use is the opt-in `--org`.

## One repository

```bash
npx -y harness-score
```

You get a level (L0 to L4), points per dimension and the fixes worth the most points first. Add `--html report.html` for one self-contained page you can share (1.19.0), `harness-score explain CTX-01` to read what any check wants (1.18.0), and `--json` for a [stable contract](/reference/json-contract) with a JSON Schema per document (1.18.0).

## A team

```bash
npx -y harness-score --repos ../api ../web ../mobile --html team.html
```

Team mode (1.14) scores many local repositories at once and shows the level spread and the fixes with the widest reach. From 1.19.0 it also writes SARIF, JUnit and Code Quality for the whole team. See [Scanning many repositories](./measure-and-improve#team-mode).

## A monorepo

```bash
npx -y harness-score --packages
```

Available from 1.19.0. Each workspace package gets its own score next to the repository score, and a package inherits the root files it shares. See [Measure & Improve](./measure-and-improve).

## A company

```bash
npx -y harness-score --policy ../policies/acme.json --min-level 2
```

Available from 1.20.0. One shared policy file can require checks and a minimum level in every repository, and a repository records justified exceptions as waivers with an owner and an expiry date. A waiver never changes a score, only the policy verdict. See [Company policy and waivers](./measure-and-improve#policies-and-waivers).

```bash
npx -y harness-score --org acme --html report.html --history ./harness-history
```

**Available from 2.0.0.** `--org` scores every repository of a GitHub organization without cloning anything, with a resumable cache, and says plainly when a run was partial. `--history` keeps snapshots so the next run can show who improved. See [Scanning a whole GitHub organization](./measure-and-improve#org-mode).

## In your pipeline

Available from 1.18.0. SARIF for GitHub Code Scanning, JUnit for Jenkins, GitLab, Azure Pipelines and CircleCI, GitLab Code Quality, pre-commit hooks and a GitHub Action input. See [CI recipes](./ci-recipes).

## Does it really run?

```bash
npx -y harness-score --verify
```

Available from 1.20.0, off by default. A normal scan only checks that files exist. `--verify` also runs the detected test, lint and type commands and sends sample events to your hooks, then reports what failed. It executes repository code, so use it only on repositories you trust. It never changes the score.

## Inside the agent

**Available from 2.0.0.** `harness-score mcp` starts a read-only [MCP server](./mcp-server), so Claude Code, Cursor, Codex, Copilot, Gemini CLI, Kiro and other MCP clients can score the repository they are working in, fix the top item and recheck the result. The scan is the same one the CLI runs.

## What did not change

- Scores. 2.0.0 itself changes no score. The few score changes since 1.17 (1.21.0: literal credentials in MCP configs; 1.22.0: CI checks that no longer count commands that cannot fail) are marked **Scores:** in each release's notes.
- Flags, exit codes and JSON fields. Nothing was removed or renamed; new fields are optional.
- The rule that a normal scan runs no code from the repository, uses no network and calls no LLM.

## What is still open

Whether a higher score predicts better agent results is not yet measured against people. A human validation study is planned and will be reported when it exists. Until then, treat the level as a structural checklist, not a promise.
