# Stacks compatibles

harness-score lee los archivos del repositorio y no ejecuta tus herramientas salvo que pases la opción `--verify` (disponible desde la 1.20.0), así que un stack es "compatible" cuando se reconoce su propia configuración de tests, lint, tipos y formato. Esta página lista lo que da crédito en las cuatro comprobaciones de sensores ([SNS-01 a SNS-04](/es/guide/metrics-and-codes)). SNS-05 cuenta archivos de test por nombre en cualquier carpeta.

| Stack | Tests (SNS-01) | Linter (SNS-02) | Tipos (SNS-03) | Formateador (SNS-04) |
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

## Cómo se da el crédito

- Un lenguaje de tipado estático (Go, Rust, Java, .NET, Swift, Dart, C/C++, Scala) obtiene SNS-03 por el compilador; lo mismo ocurre con las herramientas que incluyen formateador (`gofmt`, `rustfmt`, `dotnet format`, `dart format`, `terraform fmt`).
- El manifiesto debe estar en la raíz del repositorio y, en C/C++ y Dart, además al menos un archivo fuente del lenguaje. Un `CMakeLists.txt`, `pubspec.yaml` o proyecto Xcode suelto en un repositorio JavaScript o Python no da crédito. Terraform en una carpeta anidada solo cuenta cuando el CI, un hook o un Makefile ejecuta `terraform fmt`.
- Las carpetas vendorizadas (`deps/`, `third_party/`, `vendor/`, `external/`) nunca cuentan para C/C++ o .NET.
- Los proyectos C con Make puro o autotools (`Makefile`, `configure.ac`, `Makefile.am`) se reconocen a partir de al menos tres fuentes C/C++ no vendorizadas. Un `Makefile` suelto solo cuenta cuando ningún otro manifiesto de ecosistema ocupa la raíz, porque muchos repositorios JavaScript y Python usan el Makefile como ejecutor de tareas.

## Monorepos

Cuando una comprobación falla en la raíz, se repite dentro de cada paquete del workspace (como máximo 24): las carpetas convencionales `packages`, `apps`, `services`, `libs`, `pkgs`, `crates`, `modules`, `components`, `projects`, `plugins`, más los globs de `workspaces` de `package.json`, `pnpm-workspace.yaml`, miembros de `Cargo.toml` y `go.work`. Un repositorio sin manifiesto en la raíz se lee un nivel más abajo (`backend/`, `frontend/`). Se ignoran `examples/`, `fixtures/`, `docs/` y las carpetas vendorizadas. Nx, Turborepo, Bazel, workspaces de Cargo y Go y builds Gradle multimódulo están cubiertos; Gradle mantiene su propia lógica multimódulo. SNS-01 también lee cualquier otro proyecto anidado, hasta tres carpetas de profundidad, cuando tiene un archivo de test que no proviene de la plantilla de un framework.

## Plataformas

La CLI necesita Node 18 o superior y no tiene dependencias en tiempo de ejecución. Hace el mismo análisis en Linux, macOS y Windows; su suite de tests corre en Linux, Windows y macOS en CI. El análisis es local y determinista: sin red, sin IA.

## Aún no cubierto

Linters y verificadores de tipos que solo aparecen en un comando de CI, y notebooks (`.ipynb`) como señal de test. [Abre una issue](https://github.com/paladini/harness-score/issues) con un repositorio que debería tener crédito y no lo tiene.
