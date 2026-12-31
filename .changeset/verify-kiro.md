---
'harness-score': minor
---

**`--verify` tests Kiro hooks.** `--verify` now also reads command hooks from `.kiro/hooks/*.json`. A `PreToolUse` hook gets a harmless call plus the risky calls it mentions, using Kiro's tool IDs, matcher rules and stdin event. It counts as blocking on exit code 2, or on exit 0 with `hookSpecificOutput.permissionDecision: "deny"`; exit 1 does not count, because the Kiro CLI shows a warning and runs the call anyway. `PostToolUse`, `UserPromptSubmit`, `Stop` and `SubagentStop` hooks get a harmless event. Other triggers, and hooks Kiro confirms before running, are listed as not verified; disabled hooks and `agent` actions are ignored, and the plan, confirmation and safety rules are unchanged. Available from 2.0.0.
