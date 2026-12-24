---
'harness-score': minor
---

**Generate the missing harness files with `harness-score init`.** From the score to the fix: `init` reads facts from the repository (package scripts and lockfile, `pyproject.toml`, `go.mod`, `Cargo.toml`, Makefile targets, linter configs, top-level directories, CI workflows) and writes an `AGENTS.md` with the repository's real commands, plus a `.claude/settings.json` with a force-push deny rule, a `.env` read deny rule when such files exist, and a feedback hook that runs the detected formatter or linter.

- **Safe by default:** it only previews, with the evidence for each file and the level before and after (computed on the files it would write). `--write` creates files that do not exist; `--force` is the only way to overwrite; symbolic links are never written through.
- **No padding:** sections and files without detected facts are left out, so a bare repository can stay below the CTX-02 threshold. What cannot be read from the repository is listed as still needing a human.
- **Still deterministic:** no LLM, no network, no new runtime dependencies. Scores of existing scans do not change.
