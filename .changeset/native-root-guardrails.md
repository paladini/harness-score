---
'harness-score': patch
---

HKS-03 now recognizes declarative guardrails when the tool-native directory itself is the scan root (`.claude/settings.json` permissions/sandbox, `.codex/rules/*.rules`, `.kiro/settings/sandbox.json`), matching how hook configs are already read from native roots (#46). Thanks to @marcelo-lima-clickbus for the original native-root report.
