---
'harness-score': minor
---

**`--verify` tests Codex hooks declared in `config.toml`.** `--verify` now also reads `[[hooks.<Event>]]` and `[[hooks.<Event>.hooks]]` tables in `.codex/config.toml`, which Codex documents as equivalent to `hooks.json` (same events, matcher, `type`, `command`, `timeout`, same stdin payload and deny rules). Nothing else changes: the same plan, confirmation and safety rules apply. Kiro, Devin, Cline and Antigravity stay in issue 310 because their vendor docs do not confirm the stdin payload or the block signal. Available from 2.0.0.
