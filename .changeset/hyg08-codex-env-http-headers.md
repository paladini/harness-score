---
'harness-score': patch
---

HYG-08 no longer fails a Codex MCP server that reads its headers from the environment. Values in `[mcp_servers.<id>.env_http_headers]` name environment variables, so `X-Api-Key = "SVC_KEY"` there is not a literal credential. A value there that cannot be a variable name still fails, and so does a literal in an `http_headers` table.
