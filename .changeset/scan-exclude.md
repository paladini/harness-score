---
'harness-score': minor
---

**`scan.exclude` hides paths from every check.** List exact repo-relative files or directories (for example test fixtures or vendored samples) in `.harness-score.json` under `scan.exclude`. Available from 1.21.0.

- **Scores:** unchanged unless you set it. When set, every report lists the excluded paths and the checks whose result they changed (`scan.exclude.changedChecks`), or says that none changed.
- **Safety:** the credential checks (`HYG-03`, `HYG-04`, `HYG-06`) always look at every path, so an exclusion cannot hide a leaked secret. A baseline measured with different excluded paths is flagged in diffs.
