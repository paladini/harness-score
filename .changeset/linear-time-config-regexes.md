---
'harness-score': patch
---

Scans no longer slow down on a `phpstan.neon` or `.codex/config.toml` that contains thousands of consecutive blank lines. Matching took quadratic time, so a file of a few hundred kilobytes could stall a scan. Results are unchanged.
