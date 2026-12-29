---
'harness-score': minor
---

`--conflicts` now also reports instruction text that has drifted from the repository: paths and npm scripts cited in `AGENTS.md`, `CLAUDE.md`, Copilot instructions and scoped rules that do not exist (the first 5 per file; skills, translations, templates, archives and absolute paths are skipped), and near copies of instruction files that differ in content rather than in title, tool name or front matter. New finding kinds `missing-reference`, `missing-script` and `diverged-copy`; the first two have one side. Still deterministic and informational: no change to the score, the level or the exit code.
