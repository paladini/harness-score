---
"harness-score": minor
---

Recognize Kilo Code as a 14th tool (`kilo`), in place of Roo Code, whose extension shut down on 2026-05-15. `.kilo/rules/*.md` (and legacy `.kilocode/rules/`) count as always-on rules; `.kilo/skills/*/SKILL.md`, `.kilo/commands/*.md` (and legacy `.kilocode/workflows/`), `.kilo/agents/*.md` and the `mcp` key of `kilo.json[c]` or `.kilo/kilo.json[c]` count as skills, commands, subagents and MCP config. Kilo agents are named after their file, so AGT-02 only needs a `description`. Kilo plugins (`.kilo/plugin/`) are code and only identify the tool, like OpenCode's. Part of [#44](https://github.com/paladini/harness-score/issues/44).
