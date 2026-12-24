---
'harness-score': minor
---

**Credit sensors configured inside workspace packages, and ignore vendored .NET projects.** Monorepos that keep tests, linters and type checks in each package (`packages/*`, `apps/*`, `services/*`, `libs/*`, `pkgs/*`, `crates/*`, workspace globs from `package.json`, `pnpm-workspace.yaml`, `Cargo.toml` and `go.work`) earned nothing for them because SNS-01 to SNS-04 only looked at the repository root.

- When SNS-01 to SNS-04 fail at the root, they are retried inside each workspace package (at most 24, sorted) with the same evidence rules; the evidence names the package. A root pass is never replaced.
- Repositories with no manifest at the root (for example `backend/` + `frontend/`) are read one level down.
- `examples/`, `fixtures/`, `docs/`, vendored trees, hidden folders and packages nested deeper than the workspace folder are ignored. Gradle keeps its own multi-module logic.
- A `.sln` or `.csproj` under `deps/`, `third_party/`, `vendor/` or `external/` no longer makes a repository a .NET repository, which previously gave it a free SNS-03 and SNS-04 pass.

- **Scores:** two directions. Monorepos with per-package tooling gain up to 14 points in Sensors & Feedback (dart-lang/http 30% to 45% against 1.16.0). Repositories whose only .NET marker is vendored lose SNS-03 and SNS-04 credit they never earned (on its own this took Redis from 34% to 30%; the Make and autotools credit in this same release lifts it to 40%); a repository that also has a real `.sln` or `.csproj` outside the vendored folders keeps it. No point values or level thresholds change.
