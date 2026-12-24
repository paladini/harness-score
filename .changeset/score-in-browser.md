---
'harness-score': patch
---

New: score any public GitHub repository in your browser at `/try/` on the project site, with no install. The page bundles the same scanner the CLI runs, reads the repository's file list and the files the checks inspect from GitHub, and reports the level, score and top fixes. The result matches the CLI for the same commit (tests compare both on the fixtures and this repository). This mode uses the network; the CLI still runs fully local. Share a result with `/try/?repo=owner/repo`.
