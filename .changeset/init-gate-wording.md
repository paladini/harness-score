---
'harness-score': patch
---

The "Before you finish" section that `init` writes no longer says "fix what fails. Do not report work as done while they fail." On a repository whose lint already fails on a clean checkout (`ruff check .` exited with findings on 13 of 25 sampled Python projects with a ruff config, using the current ruff release), that sentence sends the agent to rewrite unrelated code. It now asks the agent to fix the failures its own change causes, and to say so when a check was already failing.
