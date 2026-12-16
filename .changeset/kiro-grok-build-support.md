---
"harness-score": minor
---

**Kiro and Grok Build (`.grok/`) support.** Two new tool ids, `kiro` and `grok-build`, read each tool's documented project files through the existing checks (no new check IDs, points or thresholds):

- **Kiro:** steering in `.kiro/steering/*.md` (no front matter means always-on; `inclusion: fileMatch` counts as scoped), skills in `.kiro/skills/*/SKILL.md`, workflows in `.kiro/workflows/*.{json,yaml,yml}`, custom agents in `.kiro/agents/*.{md,json}` (the path is the agent's name, so only a description is required), hooks in `.kiro/hooks/*.json` (`PreToolUse` and `PermissionRequest` count as gates, `PostToolUse`, `PostFileSave`, `Stop` and `SubagentStop` as feedback), and MCP in `.kiro/settings/mcp.json`. `.kiro/specs/`, `.kiro/settings/sandbox.json` and the shared `.agents/skills/` identify Kiro without scoring. User-level `~/.kiro/` steering, skills, agents, workflows and MCP count toward the effective score.
- **Grok Build terminal UI:** rules in `.grok/rules/*.md` (always-on, since Grok strips rule front matter), skills in `.grok/skills/*/SKILL.md`, and `[mcp_servers.*]` in `.grok/config.toml`. `.grok/hooks/`, `.grok/plugins/` and `.grok/sandbox.toml` identify Grok Build but are not scored until its hooks format is documented. `.cursor/` keeps counting as before.

Reports now print the current tool names: `Cursor / Grok Build`, `Devin Local`, `Windsurf (legacy)`, `Kiro` and `Grok Build (.grok/)`. JSON tool ids are unchanged. Repositories with Kiro or `.grok/` files can score higher; nothing scores lower. Fixes [#180](https://github.com/paladini/harness-score/issues/180), part of [#44](https://github.com/paladini/harness-score/issues/44).
