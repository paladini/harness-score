---
'harness-score': minor
---

**`--verify` tests GitHub Copilot hooks.** `--verify` now also reads `.github/hooks/*.json` (`version: 1`, camelCase events). `preToolUse` hooks are treated as gates and receive Copilot's documented payload (`toolName` plus `toolArgs` as a JSON string, with tools such as `bash`, `view`, `edit`, `create`); a gate counts as blocking when it prints `permissionDecision: "deny"` or exits non-zero. The risky calls are only text in the event, as before. The `bash` (or `powershell` on Windows) command is run, falling back to `command`; `type: "http"` and `prompt` hooks and PascalCase (VS Code format) events are listed as skipped. The remaining formats are tracked in issue 310. Available from 1.22.0.
