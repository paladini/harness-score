---
'harness-score': minor
---

**Add `--sarif` output.** `harness-score --sarif <file|->` writes a SARIF 2.1.0 report with one rule per check and one result per failed scored check, ready for GitHub Code Scanning.

- **Scores:** unchanged. Not available in team mode.

- **Anchor:** each finding points at the first existing of `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `README.md` or `package.json`, relative to the Git root. `--sarif -` now suppresses the terminal view and exits 2 when combined with `--json` or `--md -`.
