---
'harness-score': minor
---

**Add an MCP server so coding agents can check their own harness.** `harness-score mcp [path]` serves three read-only tools over stdio (`harness_score`, `harness_recheck`, `harness_explain_check`): the agent sees its maturity level and the top fixes, makes a change, and re-checks the result against a small baseline token. Results are JSON documents of the JSON contract (`agent-score`, `agent-recheck`, and the existing `check-explanation`) with published schemas. The scan is limited to the folder the server is started for and ignores global scopes even when the repository's configuration asks for them, text from the repository is returned as bounded, flattened data, and there are no network calls and no new runtime dependencies. It speaks MCP revision 2026-07-28 and the earlier `initialize` handshake. Setup for Claude Code, Codex, Cursor, Copilot, Gemini CLI, Kiro, OpenCode and Zed is in the new guide page "MCP server".

- **Scores:** unchanged.
- **Compatibility:** `mcp` is now a subcommand, like `init` and `explain`: `harness-score mcp` starts the server instead of scanning a folder named `mcp`. Scan that folder with `harness-score ./mcp`.
