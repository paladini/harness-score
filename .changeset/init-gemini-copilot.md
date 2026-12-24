---
'harness-score': minor
---

**`harness-score init` also writes Gemini CLI and GitHub Copilot hooks, and its output is tighter.** A repository with `GEMINI.md` or `.gemini/` gets `.gemini/settings.json` with an `AfterTool` lint hook; one with `.github/copilot-instructions.md` or `.github/hooks/` gets `.github/hooks/lint-after-edit.json` with a `postToolUse` lint hook. Kiro is left out until its hook format is confirmed.

- **Fast hooks only:** the after-edit hook runs only linters that finish in about a second (eslint, ruff, rubocop, composer lint). Compile-bound ones (clippy, golangci-lint) stay in the `AGENTS.md` checklist instead of stalling every edit.
- **Less noise in `AGENTS.md`:** dot-directories are no longer listed in the layout, only CI workflows that test, build or lint are named, and a description that is one word, a bare name, a link or a cut-off sentence is dropped.
- **Correct `dotnet` commands:** they now point at the solution file when it is not at the repository root, and are omitted when the target is ambiguous.
- **Current deny syntax:** force-push rules use `Bash(git push --force *)`, the form in the current Claude Code docs.
