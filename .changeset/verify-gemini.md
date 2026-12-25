---
'harness-score': minor
---

**`--verify` tests Gemini CLI hooks.** `--verify` now also reads the `hooks` in `.gemini/settings.json`. `BeforeTool` hooks are treated as gates and receive Gemini's tool names (`run_shell_command`, `read_file`, `write_file`, `replace`) in sample events; the risky calls are only text in the event, as before. Other hook events get a harmless sample event. The remaining formats are tracked in issue 310. Available from 1.21.0.
