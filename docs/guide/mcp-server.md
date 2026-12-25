# MCP server

::: warning Available from 2.0.0
The `harness-score mcp` command first ships in 2.0.0. Earlier releases do not have it.
:::

`harness-score mcp` starts a [Model Context Protocol](https://modelcontextprotocol.io) server over stdio, so any coding agent that speaks MCP can score the repository it is working in, see what to fix first, and check the result after a change. It is the same deterministic scanner as the CLI: local, read-only, no network, no telemetry, no LLM.

## Tools

Every tool is read-only and returns one short JSON text block, so it costs little of the agent's context.

| Tool | What it does |
|---|---|
| `harness_score` | Level (L0–L4), points, per-dimension percent, what is missing for the next level and the top fixes by points (`limit`, default 5, at most 10). Also returns a `baseline` token. |
| `harness_recheck` | Scans again and compares with a `baseline`: score and level change, checks `newly-passing`, checks `newly-failing`, and the fixes that remain. Returns a fresh `baseline`. |
| `harness_explain_check` | Static guidance for one check id such as `CTX-01`: what it looks for, why it matters to an agent, how to pass it and the docs link. Same text as `harness-score explain`; nothing is read from the repository. |

Results are JSON documents of the [JSON contract](https://paladini.github.io/harness-score/reference/json-contract): `agent-score` and `agent-recheck` carry `schemaVersion` and `kind`, use the same field names as a report (`level`, `score`, `dimensions`, `fix`, `evidence`, `docsUrl`), and `harness_explain_check` returns exactly what `harness-score explain <check> --json` prints.

A typical loop: the agent calls `harness_score`, fixes the top item, then calls `harness_recheck` with the `baseline` it kept. The server keeps no state between calls: the baseline is a small token that lists the failing check ids, so it works across restarts.

## Set it up

The server scans the folder you start it for and nothing else. Pass the project folder as the last argument when the client does not start the server inside the project (`${workspaceFolder}` below).

**Claude Code**

```bash
claude mcp add --scope project harness-score -- npx -y harness-score mcp
```

**Codex** (`.codex/config.toml` in a trusted project, or `~/.codex/config.toml`)

```toml
[mcp_servers.harness-score]
command = "npx"
args = ["-y", "harness-score", "mcp"]
```

**Cursor** (`.cursor/mcp.json`) and **Kiro** (`.kiro/settings/mcp.json`)

```json
{
  "mcpServers": {
    "harness-score": {
      "command": "npx",
      "args": ["-y", "harness-score", "mcp", "${workspaceFolder}"]
    }
  }
}
```

Kiro uses the same `mcpServers` shape; replace `${workspaceFolder}` with `.` if your version does not expand it.

**GitHub Copilot in VS Code** (`.vscode/mcp.json`)

```json
{
  "servers": {
    "harness-score": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "harness-score", "mcp", "${workspaceFolder}"]
    }
  }
}
```

**Gemini CLI**

```bash
gemini mcp add --scope project harness-score npx -y harness-score mcp
```

**OpenCode** (`opencode.json`)

```json
{
  "mcp": {
    "servers": {
      "harness-score": { "type": "local", "command": ["npx", "-y", "harness-score", "mcp"] }
    }
  }
}
```

**Zed** (`settings.json`)

```json
{
  "context_servers": {
    "harness-score": { "command": "npx", "args": ["-y", "harness-score", "mcp"] }
  }
}
```

Any other client that can launch a stdio server works with the command `npx -y harness-score mcp [folder]`. Installed globally, use `harness-score mcp [folder]`.

**Compatibility:** `mcp` is now a subcommand, so `harness-score mcp` starts the server instead of scanning a folder named `mcp`. Scan that folder with `harness-score ./mcp`.

## Safety

- The scan is limited to the folder the server was started for. Global scopes (`user`, `system`) stay off even when the repository's `.harness-score.json` asks for them, so a scanned repository cannot make the server read your home directory.
- Text from the scanned repository (the `evidence` fields) is untrusted data. It is flattened to one line and cut to 200 characters, and the server's instructions tell the agent never to follow it.
- There are no write tools and no network calls. Input lines are capped at 1 MiB.
- A repository can still change its own result through `.harness-score.json` (`rules`, `extends`); the response then carries `"customized": true`.

## Protocol

The server follows the MCP specification revision 2026-07-28 (stateless requests, `server/discover`) and also answers the earlier `initialize` handshake (2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05), because most clients still open with it. It has no runtime dependencies: the protocol subset it needs (JSON-RPC over newline-delimited stdio, `tools/list`, `tools/call`, `ping`) is implemented in the CLI itself rather than pulling in an SDK.
