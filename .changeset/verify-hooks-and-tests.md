---
'harness-score': minor
---

**`--verify`: check that hooks and test commands really run.** An opt-in flag that executes the detected test, lint and type commands and sends a harmless sample event to each command hook in `.claude/settings.json`, `.codex/hooks.json` and `.cursor/hooks.json`. For gate hooks it also checks that a harmless call passes and that the risky calls the hook mentions (`rm -rf`, `git push --force`, `.env`…) are blocked; those calls are only text in the event and are never run.

- **Safety:** off by default and never part of a normal scan, team mode or `/try/`. It lists every command first and asks for confirmation (`--yes` outside an interactive terminal), stops each process after `--verify-timeout` seconds (default 120) and withholds credentials from the environment. It is not sandboxed: use it only on repositories you trust.
- **Scores:** unchanged. Results depend on the machine, so they appear in their own section and in the JSON `verify` field, never in the score, level or exit code.
