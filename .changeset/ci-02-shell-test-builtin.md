---
'harness-score': patch
---

CI-02 no longer counts the shell `test` builtin as a test run. A workflow whose only "test" was a condition such as `test -f dist/index.js`, `if test -n "$CI"` or `test -z "$(gofmt -l .)"` passed with `CI invokes tests ("test")`. The builtin at command position is now skipped, so `make test`, `turbo run test` and other task-runner invocations still count, and the evidence names the real test command when both appear.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#161](https://github.com/paladini/harness-score/pull/161).
