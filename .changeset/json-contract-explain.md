---
'harness-score': minor
---

Make the `--json` output a stable contract and explain every check from the command line.

- Every JSON document now starts with `schemaVersion` (1) and `kind` (`report`, `report-diff`, `team`, `team-diff`, `init`, `check-explanation`, `check-list`). Both are new fields: nothing was removed or renamed, so existing consumers keep working. `--json --diff` and team `--diff` now print `kind: "report-diff"` and `kind: "team-diff"` around the same `current`, `baseline` and `diff` keys.
- A JSON Schema (draft 2020-12) for each document ships in the package under `schemas/v1/` and is published at `https://paladini.github.io/harness-score/schemas/v1/`. Tests validate real output against strict copies of the schemas, so a field cannot ship without a schema entry.
- Each failed, applicable check now carries `fix`: a paste-ready instruction for an agent or a person, the same on every run. Team reports repeat it on `summary.topFailingChecks`.
- New `harness-score explain <check>` and `harness-score --list-checks` (both accept `--json`) say what a check looks for and which files count, why it matters to an agent, and how to pass it. The "what it looks for" text is generated from the check table in the English documentation, and a test fails when the two drift apart.
- New [JSON contract](https://paladini.github.io/harness-score/reference/json-contract) page with the compatibility promise, the conventions for new fields, and the changes that must wait for 2.0.
