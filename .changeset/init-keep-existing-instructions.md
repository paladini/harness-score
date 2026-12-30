---
'harness-score': patch
---

`init` no longer writes an `AGENTS.md` next to an existing `CLAUDE.md`, `GEMINI.md` or other instruction file. The generated file is a few lines thick; Claude Code reads only `CLAUDE.md` when both exist, and the scanner prefers `AGENTS.md`, so in 10 of 366 sampled repositories `init` replaced a real 30-line `CLAUDE.md` in the "agent context file is substantive" check (CTX-02) and lowered the maturity level (L1 to L0). The preview now says why the file was not generated.
