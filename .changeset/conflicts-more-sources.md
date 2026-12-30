---
"harness-score": minor
---

`--conflicts` now catches more: it compares the instruction files with the repository's own declarations (root lockfile, `.nvmrc`/`.node-version`/`.tool-versions`/`.python-version`/`.ruby-version`, `go.mod`, `engines.node`, `requires-python`, and the `[*]` indentation in `.editorconfig`), compares package managers in sub-directory `AGENTS.md`/`CLAUDE.md` files (skipped when the sub-directory has its own `package.json` or lockfile, and for files under docs, documentation, website, wiki, examples, templates, configs, fixtures and dot-directories, which often describe the product rather than the repository), and reads more wordings (`two spaces`, `Python 3.10+` and `Go 1.23+` in requirement lists). It also stops treating `npm install -g pnpm`, `npm install @scope/pkg` and version ranges such as `Python 3.10-3.13` as statements. Still deterministic, informational, and no change to the score, level or exit code.
