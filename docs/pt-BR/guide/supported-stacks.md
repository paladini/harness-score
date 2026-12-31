# Stacks suportadas

O harness-score lê os arquivos do repositório e não executa suas ferramentas, a menos que você passe a opção `--verify` (disponível a partir da 1.20.0); por isso uma stack é "suportada" quando a configuração própria de testes, lint, tipos e formatação é reconhecida. Esta página lista o que dá crédito nas quatro checagens de sensores ([SNS-01 a SNS-04](/pt-BR/guide/metrics-and-codes)). A SNS-05 conta arquivos de teste pelo nome em qualquer pasta.

| Stack | Testes (SNS-01) | Linter (SNS-02) | Tipos (SNS-03) | Formatador (SNS-04) |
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

## Como o crédito é dado

- Uma linguagem de tipagem estática (Go, Rust, Java, .NET, Swift, Dart, C/C++, Scala) ganha a SNS-03 pelo compilador; o mesmo vale para ferramentas que já trazem formatador (`gofmt`, `rustfmt`, `dotnet format`, `dart format`, `terraform fmt`).
- O manifesto precisa estar na raiz do repositório, e em C/C++ e Dart também ao menos um arquivo-fonte da linguagem. Um `CMakeLists.txt`, `pubspec.yaml` ou projeto Xcode solto num repositório JavaScript ou Python não dá crédito. Terraform em pasta aninhada só conta quando o CI, um hook ou um Makefile roda `terraform fmt`.
- Pastas vendorizadas (`deps/`, `third_party/`, `vendor/`, `external/`) nunca contam para C/C++ ou .NET.
- Projetos C com Make puro ou autotools (`Makefile`, `configure.ac`, `Makefile.am`) são reconhecidos a partir de ao menos três fontes C/C++ não vendorizadas. Um `Makefile` sozinho só conta quando nenhum outro manifesto de ecossistema ocupa a raiz, porque muitos repositórios JavaScript e Python usam o Makefile como executor de tarefas.

## Monorepos

Quando uma checagem falha na raiz, ela é repetida dentro de cada pacote do workspace (no máximo 24): as pastas convencionais `packages`, `apps`, `services`, `libs`, `pkgs`, `crates`, `modules`, `components`, `projects`, `plugins`, mais os globs de `workspaces` do `package.json`, `pnpm-workspace.yaml`, membros do `Cargo.toml` e `go.work`. Um repositório sem manifesto na raiz é lido um nível abaixo (`backend/`, `frontend/`). `examples/`, `fixtures/`, `docs/` e pastas vendorizadas são ignoradas. Nx, Turborepo, Bazel, workspaces Cargo e Go e builds Gradle multimódulo estão cobertos; o Gradle mantém sua lógica própria de múltiplos módulos. A SNS-01 também lê qualquer outro projeto aninhado, até três pastas de profundidade, quando ele tem um arquivo de teste que não veio do modelo de um framework.

## Plataformas

A CLI exige Node 18 ou superior e não tem dependências em tempo de execução. Faz a mesma análise em Linux, macOS e Windows; a suíte de testes roda em Linux, Windows e macOS no CI. A análise é local e determinística: sem rede, sem IA.

## Ainda não coberto

Linters e verificadores de tipos que só aparecem num comando de CI, e notebooks (`.ipynb`) como sinal de teste. [Abra uma issue](https://github.com/paladini/harness-score/issues) com um repositório que deveria ter crédito e não tem.
