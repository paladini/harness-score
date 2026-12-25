---
'harness-score': minor
---

**`--verify` (available from 1.20.0): check that hooks and test commands really run.** An opt-in flag that executes the detected test, lint and type commands and sends a harmless sample event to each command hook in `.claude/settings.json`, `.codex/hooks.json` and `.cursor/hooks.json`. For gate hooks it also checks that a harmless call passes and that the risky calls the hook mentions (`rm -rf`, `git push --force`, `.env`…) are blocked; those calls are only text in the event and are never run.

- **Safety:** off by default and never part of a normal scan, team mode or `/try/`. It lists every command first and asks for confirmation (`--yes` outside an interactive terminal), stops each process after `--verify-timeout` seconds (default 120) and withholds environment variables that hold tokens or credentials. It is not sandboxed (files in your home directory stay readable): use it only on repositories you trust. The confirmation screen shows script bodies and strips control characters from repository text.
- **Scores:** unchanged. Results depend on the machine, so they appear in their own section and in the JSON `verify` field, never in the score, level or exit code.
- **JSON:** the optional `verify` section follows the JSON contract: `findings` with stable ids (`verify-command-failed`, `verify-gate-misses-risky-call`…), `severity`, `message` and `fix`; durations and raw output are under `experimental`.
