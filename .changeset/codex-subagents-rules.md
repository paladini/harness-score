---
"harness-score": minor
---

Recognize Codex custom subagents and rules. Standalone TOML agents in `.codex/agents/*.toml` (and `~/.codex/agents/` for the effective score) now count toward AGT-01, and AGT-02 reads their top-level `name` and `description` keys. Starlark execpolicy files in `.codex/rules/*.rules` (and `~/.codex/rules/`) identify Codex in `detectedHarnesses` but are not scored yet; scoring command-permission rules is tracked in [#181](https://github.com/paladini/harness-score/issues/181). Fixes [#176](https://github.com/paladini/harness-score/issues/176).
