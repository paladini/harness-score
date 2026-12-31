# समर्थित स्टैक

harness-score आपकी रिपॉज़िटरी की फ़ाइलें पढ़ता है और आपके टूल तब तक नहीं चलाता जब तक आप `--verify` (1.20.0 से उपलब्ध) न दें, इसलिए कोई स्टैक तब "समर्थित" माना जाता है जब उसकी अपनी टेस्ट, लिंट, टाइप और फ़ॉर्मैट सेटिंग पहचानी जाती है। यह पेज बताता है कि चार सेंसर चेक ([SNS-01 से SNS-04](/hi-IN/guide/metrics-and-codes)) में किससे क्रेडिट मिलता है। SNS-05 किसी भी फ़ोल्डर में नाम से टेस्ट फ़ाइलें गिनता है।

| स्टैक | टेस्ट (SNS-01) | लिंटर (SNS-02) | टाइप (SNS-03) | फ़ॉर्मैटर (SNS-04) |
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

## क्रेडिट कैसे मिलता है

- स्टैटिकली टाइप्ड भाषा (Go, Rust, Java, .NET, Swift, Dart, C/C++, Scala) को कंपाइलर से SNS-03 मिलता है; जिन टूल्स में फ़ॉर्मैटर बिल्ट-इन है उनके लिए भी यही लागू है (`gofmt`, `rustfmt`, `dotnet format`, `dart format`, `terraform fmt`)।
- मैनिफ़ेस्ट रिपॉज़िटरी की रूट में होना चाहिए, और C/C++ तथा Dart के लिए उस भाषा की कम से कम एक सोर्स फ़ाइल भी। JavaScript या Python रिपॉज़िटरी में पड़ा अकेला `CMakeLists.txt`, `pubspec.yaml` या Xcode प्रोजेक्ट क्रेडिट नहीं देता। नेस्टेड फ़ोल्डर का Terraform तभी गिना जाता है जब CI, कोई hook या Makefile `terraform fmt` चलाता हो।
- Vendored फ़ोल्डर (`deps/`, `third_party/`, `vendor/`, `external/`) C/C++ या .NET के लिए कभी नहीं गिने जाते।
- सादे Make या autotools वाले C प्रोजेक्ट (`Makefile`, `configure.ac`, `Makefile.am`) कम से कम तीन non-vendored C/C++ सोर्स फ़ाइलों से पहचाने जाते हैं। अकेला `Makefile` तभी गिना जाता है जब रूट पर किसी और इकोसिस्टम का मैनिफ़ेस्ट न हो, क्योंकि कई JavaScript और Python रिपॉज़िटरी Makefile को टास्क रनर की तरह इस्तेमाल करती हैं।

## Monorepo

रूट पर चेक फ़ेल होने पर उसे हर वर्कस्पेस पैकेज (अधिकतम 24) के अंदर दोबारा आज़माया जाता है: परंपरागत फ़ोल्डर `packages`, `apps`, `services`, `libs`, `pkgs`, `crates`, `modules`, `components`, `projects`, `plugins`, और `package.json` workspaces, `pnpm-workspace.yaml`, `Cargo.toml` members तथा `go.work` के glob। जिस रिपॉज़िटरी की रूट में मैनिफ़ेस्ट नहीं है उसे एक स्तर नीचे पढ़ा जाता है (`backend/`, `frontend/`)। `examples/`, `fixtures/`, `docs/` और vendored फ़ोल्डर अनदेखे किए जाते हैं। Nx, Turborepo, Bazel, Cargo और Go वर्कस्पेस तथा Gradle मल्टी-मॉड्यूल बिल्ड कवर हैं; Gradle अपना मल्टी-मॉड्यूल लॉजिक रखता है। SNS-01 तीन फ़ोल्डर गहराई तक के बाकी नेस्टेड प्रोजेक्ट भी पढ़ता है, बशर्ते उनमें ऐसी टेस्ट फ़ाइल हो जो किसी फ़्रेमवर्क के टेम्पलेट की न हो।

## प्लेटफ़ॉर्म

CLI को Node 18 या नया चाहिए और इसमें कोई रनटाइम निर्भरता नहीं है। यह Linux, macOS और Windows पर वही स्कैन चलाता है; इसका अपना टेस्ट सूट CI में Linux, Windows और macOS पर चलता है। स्कैन लोकल और डिटरमिनिस्टिक है: कोई नेटवर्क नहीं, कोई AI नहीं।

## अभी कवर नहीं

ऐसे लिंटर और टाइप चेकर जिनका एकमात्र निशान CI कमांड है, और टेस्ट सिग्नल के रूप में notebook (`.ipynb`)। जिस रिपॉज़िटरी को क्रेडिट मिलना चाहिए पर नहीं मिल रहा, उसके साथ [issue खोलें](https://github.com/paladini/harness-score/issues)।
