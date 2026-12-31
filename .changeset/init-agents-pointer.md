---
'harness-score': patch
---

**`init` writes an `AGENTS.md` that only points to an existing `CLAUDE.md`.** When the repository already has `CLAUDE.md`, `.claude/CLAUDE.md` or `GEMINI.md`, `init` used to write no `AGENTS.md` at all, so tools that read `AGENTS.md` (Codex, Cursor, Copilot and others) saw nothing. It now writes a three-line `AGENTS.md` that links to the existing file, which keeps one source of instructions. It never writes a full second copy. It relies on CTX-02 judging a pointer by its target.
