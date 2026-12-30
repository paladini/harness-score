---
'harness-score': patch
---

**CTX-02 follows an instruction file that only points to another one.** A project with a good `CLAUDE.md` and an `AGENTS.md` that only links to it (or the reverse, a `CLAUDE.md` that only imports `AGENTS.md`) used to lose CTX-02, because the check judged the short pointer and not the file it points to. A pointer is now judged by its target: a file with at most five lines of text besides headings and comments, one of them naming another project guide that exists (`@CLAUDE.md`, a Markdown link or a plain file name). Pointers are followed up to the file that holds the instructions, and cycles stop. A thin file that points nowhere still fails, and the evidence says which file was judged. The 20-line rule itself is unchanged.
