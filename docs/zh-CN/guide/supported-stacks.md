# 支持的技术栈

harness-score 只读取仓库中的文件，不会运行你的工具，除非你传入 `--verify`（自 1.20.0 起可用），因此当某个技术栈自身的测试、lint、类型和格式化配置被识别时，它就算“受支持”。本页列出四项传感器检查（[SNS-01 到 SNS-04](/zh-CN/guide/metrics-and-codes)）中可获得分数的内容。SNS-05 按文件名统计任意目录中的测试文件。

| 技术栈 | 测试 (SNS-01) | Linter (SNS-02) | 类型 (SNS-03) | 格式化 (SNS-04) |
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

## 如何计分

- 静态类型语言（Go、Rust、Java、.NET、Swift、Dart、C/C++、Scala）通过编译器获得 SNS-03；自带格式化工具的语言同理（`gofmt`、`rustfmt`、`dotnet format`、`dart format`、`terraform fmt`）。
- 清单文件必须位于仓库根目录；C/C++ 和 Dart 还需要至少一个该语言的源文件。JavaScript 或 Python 仓库里零散的 `CMakeLists.txt`、`pubspec.yaml` 或 Xcode 项目不会得分。嵌套目录中的 Terraform 只有在 CI、hook 或 Makefile 运行了 `terraform fmt` 时才计分。
- vendored 目录（`deps/`、`third_party/`、`vendor/`、`external/`）永远不会为 C/C++ 或 .NET 计分。
- 使用纯 Make 或 autotools 的 C 项目（`Makefile`、`configure.ac`、`Makefile.am`）在存在至少三个非 vendored 的 C/C++ 源文件时会被识别。单独的 `Makefile` 只有在根目录没有其他生态清单文件时才计分，因为许多 JavaScript 和 Python 仓库把 Makefile 当作任务运行器。

## Monorepo

根目录的检查未通过时，会在每个工作区包内重试（最多 24 个）：约定目录 `packages`、`apps`、`services`、`libs`、`pkgs`、`crates`、`modules`、`components`、`projects`、`plugins`，以及来自 `package.json` workspaces、`pnpm-workspace.yaml`、`Cargo.toml` members 和 `go.work` 的 glob。根目录没有清单文件的仓库会向下读取一层（`backend/`、`frontend/`）。`examples/`、`fixtures/`、`docs/` 和 vendored 目录会被忽略。Nx、Turborepo、Bazel、Cargo 与 Go workspace 以及 Gradle 多模块构建均已覆盖；Gradle 保留自己的多模块逻辑。SNS-01 还会读取其他嵌套项目（最多三层目录），前提是其中有不属于框架模板的测试文件。

## 平台

CLI 需要 Node 18 或更高版本，没有运行时依赖。它在 Linux、macOS 和 Windows 上执行相同的扫描；自身测试套件在 CI 中运行于 Linux、Windows 和 macOS。扫描完全本地且确定：无网络，无 AI。

## 尚未覆盖

只在 CI 命令中出现的 linter 和类型检查器、以及作为测试信号的 notebook（`.ipynb`）。如果有仓库应该得分却没有，请[提交 issue](https://github.com/paladini/harness-score/issues)。
