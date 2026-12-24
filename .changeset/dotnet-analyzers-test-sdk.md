---
'harness-score': minor
---

**Read .NET analyzers and centrally declared test SDKs.** SNS-02 had no .NET evidence at all, and SNS-01 only saw `Microsoft.NET.Test.Sdk` when it was written in the test project itself, so solutions that use Central Package Management (`Directory.Packages.props`) or `Directory.Build.props` got no test credit.

- SNS-01 also passes when `Directory.Build.props`, `Directory.Build.targets`, `Directory.Packages.props` or `Packages.props` declares `Microsoft.NET.Test.Sdk` or `MSTest.Sdk`, in a repository that has a real (non-vendored) .NET project.
- SNS-02 passes on Roslyn analyzers: StyleCop.Analyzers, Roslynator, SonarAnalyzer, Meziantou.Analyzer or Microsoft.CodeAnalysis analyzers in a project or MSBuild props file, `EnableNETAnalyzers`, `AnalysisMode`, `AnalysisLevel` or `EnforceCodeStyleInBuild`, or rule severities (`dotnet_diagnostic.*`, `dotnet_analyzer_diagnostic.*`, `dotnet_code_quality`) in `.editorconfig` or `.globalconfig`. Code-style preferences alone (`dotnet_style_*`) and `TreatWarningsAsErrors` do not count.
- Vendored trees (`deps/`, `third_party/`, `vendor/`, `external/`) and non-.NET repositories never earn this credit.

- **Scores:** .NET repositories can gain up to 11 points in Sensors & Feedback (Dapper 33% to 39%, Serilog 36% to 41%). No repository loses points.
