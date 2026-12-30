---
'harness-score': minor
---

`--conflicts` now also reports instruction text that has drifted from the repository. New finding kinds: `missing-reference` (a path cited in a root `AGENTS.md`, `CLAUDE.md` or Copilot instructions file that does not exist; first 5 per file; skips gitignored paths, submodules, `@imports`, globs, build/dist/node_modules, scratch dot-directories, translations, templates, archives and absolute paths), `missing-script` (an npm script run in the instructions that `package.json` does not declare) and `diverged-copy` (near copies of instruction files that differ in at least two content lines, not only in title, tool name or front matter). The first two have one side. Still rule-based and informational: no change to the score, the level or the exit code.

How much to trust it, measured on 1,832 public repositories with an agent file, with labels written by an AI (Claude), not by a person: in a random sample of 60 cited-but-missing paths, about 70% were real stale links (84% counting ambiguous ones) after the rule was narrowed to root files. The benchmark and the labels are in `packages/cli/bench/conflicts/`.
