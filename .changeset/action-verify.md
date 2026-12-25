---
'harness-score': minor
---

**GitHub Action: `verify` input.** `verify: 'true'` runs `harness-score --verify` in the Action and reports findings as annotations and in the job summary; `verify-strict` fails the step on a verification error and `verify-timeout` sets the per-process limit. It is off by default. Because it runs repository code, the step skips itself with a warning on pull requests from forks, on `pull_request_target`, `issue_comment`, `workflow_run` and other events that can carry untrusted code, and when the checkout left credentials in `.git/config`. The new `verify-errors` output counts error findings. Needs harness-score 1.20.0 or later (1.21.0 for `verify-strict`). Available from 1.21.0.
