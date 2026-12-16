---
'harness-score': patch
---

Harness Score now recognizes Command Code project memory, nested skills, slash commands, custom agents, and hook settings as a distinct harness while keeping existing check IDs and score weights unchanged. Hook validation covers Command Code's documented events and command handlers, including project directory environment variables. `.commandcode/AGENTS.md` is treated as project context rather than a Codex rule.

Thanks to [@arianebrandao](https://github.com/arianebrandao) for reporting this feature gap.
