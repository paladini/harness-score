# Codex reference layout

This directory is a **reference fixture** for harness-score's Codex detection,
not a maturity-level sample like `fixtures/level-0` … `level-4`.

It mirrors the official Codex project layout documented at
[Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) and
[Rules](https://learn.chatgpt.com/docs/agent-configuration/rules).

| Path | Purpose |
| --- | --- |
| `.codex/agents/reviewer.toml` | Custom subagent with basic strings and a `"""` multi-line `developer_instructions` (AGT-01/02) |
| `.codex/agents/explorer.toml` | Custom subagent written with literal strings (`'…'`, `'''…'''`) |
| `.codex/rules/default.rules` | Starlark execpolicy rules: identify Codex, not scored yet |

The Vitest case `codex fixture` in `packages/cli/test/codex-fixture.test.ts`
pins this behavior.
