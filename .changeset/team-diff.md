---
'harness-score': minor
---

Team mode can now compare against an earlier run. Save a team report with `harness-score --repos ~/work --json > last-month.json`, then run `harness-score --repos ~/work --diff last-month.json` to see which repositories improved or regressed, which checks now fail or were fixed in each, how the level spread shifted, and which fixes now reach more or fewer repositories. `--json` and `--md` include the comparison too. If the two runs used different versions of `harness-score`, the report warns that part of the movement may come from the scoring model. `computeTeamDiff` is exported for programmatic use.
