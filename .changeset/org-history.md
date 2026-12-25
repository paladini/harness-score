---
'harness-score': minor
---

`--org` now works with the rest of team mode over time: `--history` and `--diff` compare organization runs, and a run that left repositories out saves no snapshot and marks its diff with `scanComplete: false` and `coverage`, so a rate-limited run never reads as a regression. `--org-group-by topics` groups repositories by their GitHub topics (or use `--teams <file>`).
