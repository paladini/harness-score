---
'harness-score': minor
---

`--conflicts` now reads the structure of instruction files instead of single lines: a file that says never to use a package manager contradicts another that tells agents to use it, statements made only under a condition or inside one directory ("on Windows", "if you use Docker", "in the web/ package") no longer contradict unconditional ones, and text pulled in with a Claude `@path` import counts as part of the importing file. Still rule-based, informational and never scored.
