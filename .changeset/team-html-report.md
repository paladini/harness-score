---
'harness-score': minor
---

Team mode can write one self-contained HTML report. `--html report.html` shows the level spread, teams, what moved since the baseline, the fixes that help the most repositories and, with `--history`, the average score over time. The page has no scripts and loads nothing from the internet, so it can be emailed, attached to a ticket or opened offline; every repository and team name is escaped. `renderTeamHtml` is exported.
