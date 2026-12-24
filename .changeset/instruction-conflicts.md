---
'harness-score': minor
---

Add `--conflicts`: an opt-in, informational check that compares `AGENTS.md`, `CLAUDE.md`, Copilot instructions and always-on rules and reports contradictions with file and line (package manager, indentation, runtime version, labelled test/lint/build commands). Requested by a Product Hunt commenter. It never changes the score, the level or the exit code; the JSON report gains an optional `conflicts` field. Programmatic API: `score(root, { conflicts: true })`.
