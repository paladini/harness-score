---
'harness-score': patch
---

The browser scorer at `/try/` now handles large repositories such as Next.js and VS Code. Bodies are fetched in small batches in the order the scanner asks for them, so checks that stop at their first match no longer pull every candidate file. Next.js dropped from over 5,000 file reads to about 1,400, VS Code from over 1,500 to about 300, and both match the CLI's level and score.
