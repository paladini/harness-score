---
"harness-score": patch
---

CI-02 and CI-03 no longer count test/lint commands whose failure cannot turn CI red: GitHub/Forgejo steps and jobs with `continue-on-error: true`, GitLab jobs with `allow_failure: true` (including via the `default:` block, unless a job opts back out), and Buildkite steps with `soft_fail: true`. Only a literal `true` neutralises; expression values still count.
