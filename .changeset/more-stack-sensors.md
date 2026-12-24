---
'harness-score': minor
---

**Read Swift, Dart/Flutter, C/C++, Elixir, Scala and Terraform sensors.** None of these stacks could pass SNS-01 to SNS-04 on its own tooling, and Kotlin, Swift, Scala, Dart, Elixir, C/C++ and PHP test files were not counted by SNS-05.

- SNS-01: SwiftPM `testTarget`, `.xctestplan`, Dart `test`/`flutter_test`, CTest and Meson `test()`, ExUnit `test/*_test.exs`, Scala test frameworks (ScalaTest, MUnit, utest, specs2, ZIO Test, mill TestModule) and Terraform `*.tftest.hcl`.
- SNS-02: SwiftLint, clang-tidy, Dart analyzer (`analysis_options.yaml`), Credo, scalafix/Scalastyle, TFLint, checkov and trivy configs.
- SNS-03: Swift, Dart, C/C++ and Scala count as compiler-enforced; Elixir needs Dialyzer.
- SNS-04: swift-format/SwiftFormat, clang-format, scalafmt, `mix format` (`.formatter.exs`), `dart format` and `terraform fmt`.
- SNS-05: `*Test(s).kt|swift|php`, `*Spec|Suite|Test(s).scala`, `*_test.dart|exs|c|cpp`, `*.tftest.hcl` and a `Tests/` directory.
- Vendored trees (`deps/`, `third_party/`, `vendor/`, `external/`) never earn C/C++ credit.

- **Scores:** repositories on these stacks gain up to 14 points in Sensors & Feedback. No repository loses points.
