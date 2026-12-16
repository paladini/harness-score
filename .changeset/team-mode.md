---
"harness-score": minor
---

Add team mode: pass several paths, or `--repos <dir>` to scan every Git repository directly inside a folder, and get one summary with the level spread, the average score, the tools configured in each repository, and the failing checks that recur across the most repositories. `--json` and `--md` print the team report, and `--min-level` fails when any repository is below the level. Each repository is scanned exactly as a single run scans it; when repositories configure different gates, pass `--gate` so all are measured the same way.
