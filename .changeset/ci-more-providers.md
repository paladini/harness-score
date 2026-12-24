---
'harness-score': minor
---

**Recognize more CI providers.** CI-01, CI-02 and CI-03 now read Gitea Actions (`.gitea/workflows/`), Travis CI (`.travis.yml`), Woodpecker (`.woodpecker/*.yaml`, `.woodpecker.yaml`), Drone (`.drone.yml`) and the default Google Cloud Build file, a root `cloudbuild.yaml`. In Travis CI only the phases that can fail the build count.

- **Scores:** repositories whose only pipeline is one of these can gain up to 11 points in CI Feedback. No repository loses points.
