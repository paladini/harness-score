---
'harness-score': patch
---

**`init` writes a leaner `AGENTS.md`: only what the code does not already say.** The generated file no longer opens with the project description and no longer lists top-level directories (`## Layout`) or the CI workflow names. One study found that repository overviews in these files do not help agents (arXiv 2602.11988), and the text is read again in every session. What stays are the commands found in the repository, the done-gate, and rules that forbid a shortcut (strict TypeScript, Husky, workspaces). The section that held those rules is now called `## Rules`. Because the file is shorter, `init` output more often stays under the 20-line CTX-02 threshold; that threshold is under review and is not changed here.
