---
name: pr-release-audit
description: Audit a harness-score pull request or release for correctness, vendor-documentation accuracy, docs and site parity, changesets, release notes, and contributor credit. Use when reviewing a PR, deciding whether it is merge-ready, adding support for a tool, or preparing a release.
---

# PR and release audit

Review the change against its actual base, then check the surfaces below that
are specific to this repo. Review is read-only unless the user asks for fixes.
Never merge, tag, publish, create a release, close issues or post publicly
without the user's explicit go-ahead.

## Tool support claims

When a PR adds or changes support for a tool, file path or config format:

- Verify each path and contract against the tool's current official docs or
  upstream source, not memory or blog posts. Build a short map of
  `upstream contract -> scanner behavior -> consequence`, and flag paths that
  are only conventional, deprecated or undocumented.
- Separate user-authored config (which the scanner should read) from
  generated runtime state (which it should ignore), and say where the
  boundary is.
- "Supported" must be stated precisely: detection, scoring, and runtime
  behavior are different claims.
- New or changed path specs need `doc` metadata (label, example, vendor URL,
  verified-on date); then run `npm run docs:matrix` to regenerate the guide's
  support matrix in all locales. Drop the matching `PENDING` entry in
  `scripts/tool-matrix.mjs` when a "not scanned yet" path gets a spec.
- Update every surface in the same PR: README support matrix, the guide page
  and sidebar in all five locales, examples, and plugin prose via
  `plugins/shared/`.

## Changesets, release notes and credit (blocking)

- Every user-facing change has a changeset with an English summary.
- Credit is explicit text, not commit trailers: name the PR author and every
  real contributor, and the **issue author** when the PR fixes a reported
  issue, e.g. `Thanks to [@handle](https://github.com/handle) for reporting
  this in [#46](https://github.com/paladini/harness-score/issues/46).` Each
  credit says what the person did and links the PR or issue. Use exact public
  handles; never invent one; ask when unsure. Do not credit reviewers or the
  merger unless they contributed.
- If a merged PR's pending changeset lacks credit, report it and fix it only
  with the user's go-ahead.
- Before a release: `npm run release:notes` to preview notes, and
  `node scripts/validate-release.mjs --version X.Y.Z` to check every version
  surface.

## Validation

Run what the diff calls for: `npm test`, `npm run lint`, `npm run scan` (L4),
`npm run docs:build`, `npm run plugins:sync-check` for plugin changes, and
`npm run bench` before and after changes to `packages/cli/src/scan.ts`.
Report pre-existing warnings separately from new failures.

## Public state

Keep these states distinct and verify each before claiming it: merged,
released on npm / GitHub Packages / JSR, GitHub Release published, `v1` tag
moved, Marketplace listing updated (a manual checkbox in the release UI), and
Pages deployed. Green CI is not "released".

## Report

1. Verdict: approve, approve with follow-up, request changes, or blocked.
2. Findings by severity, with file and line.
3. Upstream documentation evidence for tool claims.
4. Docs and site surfaces changed or missing.
5. Checks run and their exact results.
6. Changeset and credit status.
7. Merge, release and deployment state, then the smallest next step.
