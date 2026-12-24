# Agent Guide — harness-score

## What this is

A monorepo that ships AI coding harness engineering as a product: the
deterministic `harness-score` CLI, a VitePress guide (GitHub Pages), thin
per-tool plugins under `plugins/`, and a GitHub Action. The repo dogfoods its
own scanner and must stay at **L4** (`npm run scan`; CI gates it).

## Layout

- `packages/cli/` — the scanner (TypeScript, ESM). One file per dimension in
  `src/checks/`; the maturity model in `src/score.ts`.
- `packages/cli/web/` — esbuild bundle of the same scanner for the browser page `docs/public/try/` (in-memory `fs`/`path` shims, GitHub fetcher). `npm run web:build`; `test/web.test.ts` keeps its reports identical to the CLI's. Do not fork scoring logic there.
- `docs/` — the guide, in five locales (en, pt-BR, es, zh-CN, hi-IN).
  `docs/guide/measure-and-improve.md` is the check catalog.
- `plugins/` — one directory per tool plus `shared/`, the single prose source
  templated into each (`npm run plugins:generate`).
- `action/` — composite GitHub Action wrapping the CLI.
- `fixtures/` — sample repos pinned to each maturity level by tests. They are
  test assertions: change them only when you mean to change what a level means.

Skills in `.agents/skills/`: `release` (versioning and publishing) and
`pr-release-audit` (PR review and release readiness). Use them for that work.

## Build & test

- `npm test` — build, typecheck, vitest. Must pass before a commit.
- `npm run lint` — Biome.
- `npm run scan` — self-audit, must report L4.
- `npm run docs:build` — fails on dead links.
- `npm run docs:matrix` — regenerates the guide's support matrix from
  `harness/registry.ts`; never edit that table by hand.
- `npm run bench` — before and after touching `packages/cli/src/scan.ts`.

The tests enforce most cross-file rules (check IDs, points and thresholds
synced across `score.ts`, `maturity-model.md` and `measure-and-improve.md`;
locale file and anchor parity). When one fails, fix the source of the drift
rather than the test.

## Conventions

- The CLI is deterministic: no LLM calls, no network, no telemetry, no
  time-dependent output. A check that needs judgment belongs in the guide as
  advice, not in the CLI.
- `packages/cli` has zero runtime dependencies. Dev dependencies are fine.
- Check IDs (`CTX-01`, …) are public API: never renumber, reuse or delete one.
  Deprecate by making the check always pass.
- `Check.run(ctx)` and `ScanContext.read()`/`.matching()` are synchronous by
  contract; making them async is a major-version change.
- Guide changes land in all five locales in the same PR
  (see `.cursor/rules/docs-i18n-parity.mdc`).
- User-facing changes get a changeset (`npm run changeset`); see `RELEASING.md`.
  Version numbers are bumped by the release skill only.
- Credit issue reporters and external contributors by GitHub handle in the PR
  body, the changeset and the release notes, even when they did not open the PR.
- Public GitHub text on this repo (comments, reviews, changesets, release
  notes) is in English.
- To finish someone else's open PR, push to that PR's head branch, not to
  local `main`.
