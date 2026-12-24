---
'harness-score': minor
---

**`harness-score init` writes files for the tools a repository already uses.** A repository with `.cursor/` or `.cursorrules` gets `.cursor/hooks.json` with a lint feedback hook; one with `.codex/` gets `.codex/rules/default.rules` with a `forbidden` force-push rule (HKS-03 reads it). Claude Code stays the default when no tool is visible, and `AGENTS.md` is written either way. Cursor gate hooks need a script, so none is generated.
