---
'harness-score': patch
---

HYG-08 no longer flags an obvious documentation placeholder after a Bearer/Basic scheme in MCP config (`Bearer <YOUR_TOKEN>`, `Bearer your-token-here`, `Bearer changeme`, `Bearer xxxxxxxx`) as a committed credential. Real-looking literal tokens still fail. Reported by @paladini in #339 from the State of Harness rescore.

- **Scores:** a repository whose MCP config held only such a placeholder now passes HYG-08; no score goes down.
