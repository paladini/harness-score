---
'harness-score': minor
---

**Read Ruby and .NET sensors.** Both ecosystems were detected, but no Ruby or .NET project could pass SNS-01 or SNS-04 on its own tooling.

- SNS-01 passes on `.rspec`, an RSpec, Minitest or test-unit gem in the root `Gemfile`, or a `.csproj` that references `Microsoft.NET.Test.Sdk` or uses `MSTest.Sdk`.
- SNS-02 also reads the `rubocop`, `rubocop-rails-omakase` and `standard` gems.
- SNS-04 credits RuboCop and Standard, `dotnet format` for C# and Visual Basic projects (built into the .NET SDK, like `gofmt`), and `ruff.toml`, which previously counted only when written as `[tool.ruff]` in `pyproject.toml`.
- SNS-05 counts `*_test.rb` and `*Test.cs`/`*Tests.cs` files outside a `test/` directory.

- **Scores:** Ruby repositories can gain up to 16 points in Sensors & Feedback, .NET up to 11, and Python repositories using `ruff.toml` 3. No repository loses points.
