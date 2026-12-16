---
"harness-score": patch
---

**Docs: current tool names and a precise support claim.** The README, npm README, landing page and multi-harness guide (all five locales) now say "Cursor / Grok Build" (Cursor was renamed Grok Build on 2026-11-30 and still reads `.cursor/`) and fold Windsurf/Cascade into "Devin Local (including legacy Windsurf files)" (Windsurf became Devin Desktop on 2026-06-02). The "works across any tool" wording is replaced by what is actually true: native config from 10 tools, tool-agnostic checks for any tool that reads `AGENTS.md`, and a link to the dated support matrix for per-tool coverage. No scanner behavior changes. Fixes [#174](https://github.com/paladini/harness-score/issues/174).
