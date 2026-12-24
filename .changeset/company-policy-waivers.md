---
'harness-score': minor
---

**Company policies and waivers.** A shared, local policy file (`--policy`, or `"policy"` in `.harness-score.json`) can require checks and a minimum level for every repository, cap how long a waiver may run (`maxWaiverDays`) and forbid waiving chosen checks (`noWaiver`). A repository records justified exceptions in `"waivers"`, each with a check, reason, owner and expiry date. Violations exit 1.

- **Scores:** unchanged for every repository. A waiver never alters points, percent, level or any check result; it only changes the new `policy` verdict, which every terminal, Markdown and JSON report lists with each waiver's owner, expiry and status.
- **Dates:** expiry is judged against today's date (UTC), recorded as `policy.asOf`. `--as-of YYYY-MM-DD` pins it, so results are reproducible and testable.
- **Safety:** the policy is read from disk only. harness-score never fetches it and never runs code from a scanned repository. Leaked-credential checks (`HYG-03`, `HYG-04`, `HYG-06`) can never be waived, and turning a required check off is a violation.
- **Compatibility:** repositories without `policy` or `waivers` get the same reports as before; the `policy` key is simply absent.
