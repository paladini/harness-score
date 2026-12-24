---
'harness-score': minor
---

Add `--packages`: score each workspace package of a monorepo in addition to the repository score. Packages come from real workspace definitions (npm/Yarn/pnpm workspaces, Lerna, Rush, Nx, Turborepo, Cargo, Go, Gradle, Maven, Bazel, uv, .NET solutions, Dart, Elixir umbrellas). A package inherits root files and hidden root folders such as `.github`, and each passing check says whether its evidence is `package` or `inherited`. Results appear in the terminal, `--json`, `--md` and team reports. The repository score, level and exit code do not change.
