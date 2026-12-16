---
"harness-score": minor
---

Recognize JetBrains Junie as a 13th tool (`junie`). `.junie/AGENTS.md` and the legacy `.junie/guidelines.md` count as context guides (CTX-01/02); `.junie/rules/*.md` and the legacy `.junie/guidelines/` folder count as always-on rules; `.junie/skills/*/SKILL.md`, `.junie/commands/*.md`, `.junie/agents/*.md` and `.junie/mcp/mcp.json` count as skills, commands, subagents and MCP config. Junie subagents take their name from the file name, so AGT-02 only needs a `description`. Junie's project hooks file (`.junie/config.json`) is ignored by Junie unless passed with `--config-location`, so it is not read. User-level `~/.junie/` folders map to the same paths for the effective score. Part of [#44](https://github.com/paladini/harness-score/issues/44).
