---
'harness-score': major
---

Raise the minimum supported Node.js version to 22. `engines.node` is now `>=22` (it was `>=18`), so installing on Node 18 or 20 shows an npm engine warning, and an error with `engine-strict`. Node 18 reached end of life in April 2025 and Node 20 in April 2026. The build tooling moves to tsup 9, which needs Node 22.18 or newer. Scan results and scores are unchanged.
