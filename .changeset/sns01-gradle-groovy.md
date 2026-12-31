---
'harness-score': patch
---

SNS-01 now reads Gradle scripts in the Groovy DSL (`build.gradle`), as it already did for `build.gradle.kts`. Test dependencies count only with test sources of the repository's own under `src/test/`, because the Android project template declares JUnit in every new project. Some repositories will score higher.
