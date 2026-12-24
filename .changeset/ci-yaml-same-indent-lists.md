---
'harness-score': patch
---

CI-02 and CI-03 now read command lists written at the same indent as their key, a common YAML style in GitLab CI, Buildkite and Bitbucket Pipelines (`script:` followed by `- npm test` in the same column). Those pipelines were reported as running no tests or lint, losing up to 7 points.
