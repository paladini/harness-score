---
'harness-score': minor
---

**Recognize Dart and Flutter projects.** A root `pubspec.yaml` now identifies the `dart` ecosystem, and the sensor, CI and lockfile checks read its conventions the same way they read Go's and Rust's:

- SNS-01 passes on `flutter_test` or the `test` package declared under `dependencies` or `dev_dependencies` in the root `pubspec.yaml` (not `dependency_overrides`, nested keys or comments).
- SNS-02 passes on an `analysis_options.yaml` with an `include:` lint set or `linter:` rules; one with only `analyzer:` settings does not count.
- SNS-03 treats Dart as a statically typed, compiler-enforced language, and SNS-04 credits `dart format`, built into the Dart SDK, like `gofmt` and `rustfmt`.
- SNS-05 counts `*_test.dart` files outside a `test/` directory.
- CI-02 matches `flutter test` / `dart test`, and CI-03 matches `flutter analyze` / `dart analyze` (other `analyze` commands do not count).
- HYG-07 expects `pubspec.lock`.

- **Scores:** Dart and Flutter repositories were scanned as having no language ecosystem, so SNS-01..04 failed even with `flutter test`, `flutter analyze` and `dart format` gating every change; they can gain up to 18 points in Sensors & Feedback and 3 in CI Feedback. A Dart repository without a committed `pubspec.lock` used to pass HYG-07 ("no dependency manifest detected") and now fails it, losing 3 points. Repositories without a root `pubspec.yaml` are not affected, except that `*_test.dart` files and Dart CI commands can now pass SNS-05, CI-02 and CI-03.
