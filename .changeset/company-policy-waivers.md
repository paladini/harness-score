---
'harness-score': minor
---

**Company policies and waivers.** A shared, local policy file (`--policy`, or `"policy"` in `.harness-score.json`) can require checks and a minimum level for every repository, cap how long a waiver may run (`maxWaiverDays`) and forbid waiving chosen checks (`noWaiver`). A repository records justified exceptions in `"waivers"`, each with a check, reason, owner and expiry date. Violations exit 1.

- **Scores:** unchanged for every repository. A waiver never alters points, percent, level or any check result; it only changes the new `policy` verdict, which every terminal, Markdown and JSON report lists with each waiver's owner, expiry and status.
- **Dates:** expiry is judged against today's date (UTC), recorded as `policy.asOf`. `--as-of YYYY-MM-DD` pins it, so results are reproducible and testable.
- **Safety:** the policy is read from disk only, never fetched, and a policy path in a repository's own config must stay inside that repository. harness-score never runs code from a scanned repository or prints a policy file's content in an error. Leaked-credential checks (`HYG-03`, `HYG-04`, `HYG-06`) can never be waived, turning a required check off is a violation, and `allowRepoWaivers: false` makes a policy ignore waivers written in the repository itself.
- **Compatibility:** repositories without `policy` or `waivers` get the same reports as before; the `policy` key is simply absent.

- **JSON:** `report.policy` lists waivers and violations as findings (`id`, `severity`, `message`, `fix`, `docsUrl`) and is declared in `report.schema.json`. It is the one optional section that changes the exit code; `policy.asOf` is the date expiry was judged, not a timestamp.
