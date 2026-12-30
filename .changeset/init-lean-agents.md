---
'harness-score': patch
---

**`init` writes a leaner `AGENTS.md`: only what the code does not already say.** The generated file no longer opens with the project description and no longer lists top-level directories (`## Layout`) or the CI workflow names. Studies and the Claude Code documentation agree that a project overview and a directory tour do not help agents (they find them in the tree and the README) and cost tokens in every session. What stays are the commands found in the repository, the done-gate, and rules that forbid a shortcut (strict TypeScript, Husky, workspaces). The section that held those rules is now called `## Rules`. Because the file is shorter, `init` output more often stays under the 20-line CTX-02 threshold; that threshold is under review and is not changed here.
