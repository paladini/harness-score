---
"harness-score": patch
---

HYG-08 now fails on credentials embedded in MCP URLs — a userinfo password (`https://user:password@host/mcp`) or a credential-shaped query parameter (`?api_key=…`) — instead of only checking credential-shaped field names. Interpolated values such as `https://user:${PASSWORD}@host/mcp` still pass.
