---
"harness-score": minor
---

**Team mode: one command for every repository you own.** Pass several paths, or `--repos <dir>` to scan every Git repository directly inside a folder, and get one report for the whole team:

```bash
npx harness-score --repos ~/work                 # every Git repo in ~/work
npx harness-score ./api ./web ./mobile           # an explicit list
npx harness-score --repos ~/work --md team.md    # a Markdown report to share
npx harness-score --repos ~/work --min-level 2   # CI: fail if any repo is below L2
```

- A table with each repository's level, score and detected AI tools.
- The level spread (L0 to L4), the average score and the lowest level.
- **Fixes with the widest reach**: the failing checks that recur across the most repositories, each with its fix, so one change can lift many repos at once.
- `--json` for dashboards, `--md` for a report you can paste into a doc or issue, and `--min-level` to gate CI on every repository.

Each repository is scanned exactly as a single run scans it, with its own `.harness-score.json`. When repositories configure different gates, pass `--gate` so they are all measured the same way. Still deterministic, local and free: no LLM calls, no network, no account.
