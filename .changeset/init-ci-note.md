---
'harness-score': patch
---

`init` no longer cites trigger, dispatch, comment, label or bot workflow file names in the CI convention note. A file such as `.github/workflows/ecosystem-ci-trigger.yml` only starts another repository's CI, so it is not listed as this project's pipeline. Reported by @paladini in #365.
