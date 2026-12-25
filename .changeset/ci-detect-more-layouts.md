---
'harness-score': minor
---

**Detect more CI providers.** CI-01, CI-02 and CI-03 now read GitLab `include:` files under `.gitlab-ci/`, Semaphore (`.semaphore/*.yml`), AppVeyor, Cirrus CI (`.cirrus.yml`) and Codefresh (`codefresh.yml`).

- **Scores:** repositories whose pipeline sits in one of these layouts can gain CI Feedback points. No repository loses points.
