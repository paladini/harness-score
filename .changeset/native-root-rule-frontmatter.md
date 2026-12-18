---
'harness-score': patch
---

CTX-04/CTX-05 now classify rules by their canonical path, so auto-loaded rules without frontmatter (`.claude/rules/*.md`, `.continue/rules/*`, `.cline/rules/*.md`, `.github/copilot-instructions.md`) no longer fail when the tool-native directory itself is the scan root, and path-scoped Claude rules still count as scoped there. Follow-up to the native-root report in #46 by @marcelo-lima-clickbus.
