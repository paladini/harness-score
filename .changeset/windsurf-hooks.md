---
"harness-score": minor
---

Read Windsurf (legacy Cascade) hooks from `.windsurf/hooks.json` and the user-level `~/.codeium/windsurf/hooks.json`. `pre_read_code`, `pre_write_code`, `pre_run_command` and `pre_mcp_tool_use` count as gate hooks (HKS-03); `post_write_code`, `post_run_command` and the `post_cascade_response` events count as feedback hooks (HKS-04). Part of [#44](https://github.com/paladini/harness-score/issues/44). Adding this file next to another tool's hooks never lowers the score: the config that covers gate and feedback still wins.
