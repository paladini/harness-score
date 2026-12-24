---
'harness-score': patch
---

CI-03 no longer reads "directory" as a Rector run. The `rector` pattern had no word boundaries, so any CI command containing "directory" or "director", such as `dotnet test --results-directory TestResults` or `uv run --directory api pytest`, passed with `CI invokes static checks ("rector")` even when nothing lint-related ran. It now matches `rector` as a whole word, like `pint`, `phpcs` and `ecs` already do.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#223](https://github.com/paladini/harness-score/pull/223).
