---
'harness-score': minor
---

`--html report.html` now works for a single repository too, not only in team mode (available from 1.19.0 for one repository). It writes one self-contained page with the level and score, the dimensions, what to fix first (each failing check with its fix, biggest first), every check with its evidence and, with `--diff`, the comparison with a baseline. The page has no scripts and loads nothing from the internet, so it can be emailed, attached to a ticket or opened offline; every value from the report is escaped. `renderHtml` is exported.
