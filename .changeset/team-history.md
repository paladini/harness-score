---
'harness-score': minor
---

Team mode can keep a history. `--history <dir>` saves each run as `<dir>/YYYY-MM-DD.json` (plain files you own; a second run on the same day replaces that day's file) and, when no `--diff` is given, compares the run with the latest earlier snapshot. A weekly CI job therefore shows what moved since last week with no extra flag. `saveSnapshot`, `latestBefore` and `loadSnapshots` are exported for programmatic use.
