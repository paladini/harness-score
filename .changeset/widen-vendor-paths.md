---
"harness-score": patch
---

**Scanner: widen vendor path specs and attributions.** Rules in Cursor / Grok Build rule subfolders (`.cursor/rules/frontend/x.mdc`) and OpenCode agents in subfolders (`.opencode/agents/team/reviewer.md`) now count. Cline workflows in `.cline/workflows/*.md` and `.clinerules/workflows/*.md` count as commands, and shared `.agents/skills/` now also identifies Cline. Devin Local's legacy `.windsurf/skills/*/SKILL.md` counts as skills. Continue PR checks in `.continue/checks/*.md` and `.agents/checks/*.md` identify Continue but are not scored yet (scoring declarative PR sensors is tracked in [#181](https://github.com/paladini/harness-score/issues/181)). Repos using these paths can only gain points. Fixes [#179](https://github.com/paladini/harness-score/issues/179).
