---
'harness-score': patch
---

CTX-02 no longer counts `#` comment lines inside code blocks as headings. An AGENTS.md with no real headings but a fenced shell snippet such as `# install` used to pass the "≥2 headings" bar. Headings are now read with the same Markdown scanner the reference check uses, so code blocks, HTML comments and frontmatter are skipped, and setext headings (a line underlined with `===` or `---`) also count.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
