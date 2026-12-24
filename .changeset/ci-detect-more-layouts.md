---
'harness-score': minor
---

**Detect more CI layouts and providers.** CI-01, CI-02 and CI-03 now read GitLab `include:` files (`.gitlab/ci/`, `.gitlab-ci/`), Azure Pipelines (`azure-pipelines.yaml`, `.azure-pipelines/`, `.azuredevops/`), CircleCI continuation configs (`.circleci/*.yml`), `Jenkinsfile.<suffix>` and `<name>.Jenkinsfile`, Semaphore, AppVeyor, Cirrus CI and Codefresh.

- **Scores:** repositories whose pipeline sits in one of these layouts can gain CI Feedback points. No repository loses points.
