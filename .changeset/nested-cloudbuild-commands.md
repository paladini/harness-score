---
'harness-score': patch
---

CI-02 and CI-03 now inspect Cloud Build configs nested below a sub-repository (for example `backend/cloudbuild/test/test.yml`), matching how CI-01 already detects them at any depth. Previously only a root-level `cloudbuild/` directory had its `args`/`entrypoint`/`script` commands read, so nested configs were reported as running no tests or lint.
