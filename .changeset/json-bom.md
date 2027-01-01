---
'harness-score': patch
---

JSON files saved with a UTF-8 BOM (common from Windows editors) are now read instead of being treated as invalid: the `.harness-score.json` config, policy files, and the harness JSON the scanner parses (such as MCP configs) all strip a leading BOM before parsing, matching how frontmatter and TOML files were already handled.
