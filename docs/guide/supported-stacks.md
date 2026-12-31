# Supported stacks

harness-score reads the files of your repository and runs none of your tools unless you pass the opt-in `--verify` (available from 1.20.0), so a stack is "supported" when its own test, lint, type and format setup is recognised. This page lists what earns credit in the four sensor checks ([SNS-01 to SNS-04](/guide/metrics-and-codes)). SNS-05 counts test files by name in any folder.

| Stack | Tests (SNS-01) | Linter (SNS-02) | Types (SNS-03) | Formatter (SNS-04) |
|---|---|---|---|---|
| JavaScript / TypeScript | `package.json` test script, Vitest, Jest, Mocha, AVA, Playwright, `node:test` | ESLint, Biome, oxlint | `tsconfig.json` (`strict` noted) | Prettier, Biome, oxfmt |
| Python | pytest / tox config, or a `test_*.py` / `*_test.py` file that defines pytest functions or `unittest` cases | Ruff, Flake8, Pylint | mypy, Pyright, ty | Ruff, Black |
| Go | `*_test.go` | golangci-lint | compiler | `gofmt` (built in) |
| Julia | `test/runtests.jl` beside `Project.toml` | not credited | not credited | not credited |
| Rust | `tests/`, `#[test]` | `clippy.toml` | compiler | `rustfmt` (built in) |
| Java / Kotlin | Maven or Gradle test setup (Kotlin DSL, or Groovy DSL with test sources under `src/test/`) | Checkstyle, Gradle linters (detekt, ktlint) | compiler, Gradle type checkers | Spotless |
| C# / .NET | `Microsoft.NET.Test.Sdk` / MSTest.Sdk in a `.csproj` or `Directory.Packages.props` | Roslyn analyzers (StyleCop, Roslynator, SonarAnalyzer, `EnableNETAnalyzers`, `dotnet_diagnostic` rules) | compiler | `dotnet format` (built in) |
| PHP | PHPUnit, Pest, Codeception, Behat | PHP_CodeSniffer, ECS, Rector | PHPStan, Larastan, Psalm | Pint, PHP-CS-Fixer |
| Ruby | RSpec, Minitest, test-unit | RuboCop, Standard | Sorbet, Steep | RuboCop, Standard |
| R | testthat (`tests/testthat/`) or tinytest (`inst/tinytest/`) in a package with a `DESCRIPTION` | not credited | not credited | not credited |
| Swift | SwiftPM `testTarget`, `.xctestplan`, `Tests/` | SwiftLint | compiler | swift-format, SwiftFormat |
| Dart / Flutter | `test` / `flutter_test` dependency, `test/` | analyzer (`analysis_options.yaml`) | compiler + analyzer | `dart format` (built in) |
| C / C++ | CTest (`enable_testing`, `add_test`), Meson `test()`, a `check` / `test` target in the root Makefile or `Makefile.am` | clang-tidy, cppcheck, cpplint | compiler | clang-format |
| Elixir | ExUnit `test/*_test.exs` | Credo | Dialyzer / dialyxir | `mix format` (`.formatter.exs`) |
| Scala | ScalaTest, MUnit, utest, specs2, ZIO Test, mill `TestModule` | scalafix, Scalastyle | compiler | scalafmt |
| Terraform / OpenTofu | `*.tftest.hcl` | TFLint, checkov, trivy | not credited | `terraform fmt` (built in, root `.tf` files) |

## How credit is given

- A statically typed language (Go, Rust, Java, .NET, Swift, Dart, C/C++, Scala) earns SNS-03 from the compiler; the same goes for tools that ship a formatter (`gofmt`, `rustfmt`, `dotnet format`, `dart format`, `terraform fmt`).
- The manifest must be at the repository root, plus at least one source file of that language for C/C++ and Dart. A stray `CMakeLists.txt`, `pubspec.yaml` or Xcode project inside a JavaScript or Python repository earns nothing. Terraform in a nested folder only counts when CI, a hook or a Makefile runs `terraform fmt`.
- Vendored folders (`deps/`, `third_party/`, `vendor/`, `external/`) never count for C/C++ or .NET.
- C projects built with plain Make or autotools (`Makefile`, `configure.ac`, `Makefile.am`) are recognised from at least three non-vendored C/C++ sources. A bare `Makefile` only counts when no other ecosystem manifest owns the root, because many JavaScript and Python repositories use a Makefile as a task runner.

## Monorepos

When a check fails at the root, it is retried inside each workspace package (at most 24): the conventional folders `packages`, `apps`, `services`, `libs`, `pkgs`, `crates`, `modules`, `components`, `projects`, `plugins`, plus globs from `package.json` workspaces, `pnpm-workspace.yaml`, `Cargo.toml` members and `go.work`. A repository with no root manifest is read one level down (`backend/`, `frontend/`). `examples/`, `fixtures/`, `docs/` and vendored folders are ignored. Nx, Turborepo, Bazel, Cargo and Go workspaces and Gradle multi-module builds are covered; Gradle keeps its own multi-module logic. SNS-01 also reads any other nested project up to three folders deep, when it holds a test file that is not a framework template.

## Platforms

The CLI needs Node 18 or newer and has no runtime dependencies. It runs the same scan on Linux, macOS and Windows; its own test suite runs on Linux, Windows and macOS in CI. Scans are local and deterministic: no network, no AI.

## Not covered yet

Linters and type checkers whose only trace is a CI command, and notebooks (`.ipynb`) as a test signal. [Open an issue](https://github.com/paladini/harness-score/issues) with a repository that should earn credit and does not.
