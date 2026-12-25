---
'harness-score': minor
---

**`"warn"` check severity.** `.harness-score.json` `rules` and presets now accept `"warn"`. A warn check is scored exactly like `"error"`, so scores and levels stay comparable between repositories; it is only labelled advisory in the terminal and Markdown reports and as a warning in SARIF and Code Quality. Available from 1.21.0; older versions reject it.

- **Scores:** unchanged for every repository.
