---
'harness-score': patch
---

`init` no longer copies README lines that are not descriptions into the generated `AGENTS.md`: list items (vite's "💡 Instant Server Start"), lines that start with an emoji or markup, lines with leftover `**` emphasis, all-caps taglines and framework template text such as "A new Flutter project". When the first prose line is not a description, `init` writes none. Descriptions from `package.json`, `pyproject.toml`, `Cargo.toml` and `composer.json` are unchanged.
