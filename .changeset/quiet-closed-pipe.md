---
'harness-score': patch
---

A closed pipe no longer crashes the CLI. `harness-score | head`, `harness-score --json | jq -r .level.name | head -1` and similar used to print a Node `EPIPE` stack trace on stderr when the reader exited before the report was written; the command now ends quietly with its normal exit code. Output and scores are unchanged.
