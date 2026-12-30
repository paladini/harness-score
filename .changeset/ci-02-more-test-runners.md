---
'harness-score': patch
---

CI-02 now recognizes RSpec (`bundle exec rspec`, `bin/rspec`, `rake spec`), tox, nox, `python -m unittest`, CTest (`ctest`) and `cargo nextest run`. None of these commands has a standalone `test` word, so CI that ran its suite only through one of them failed with "CI configuration does not appear to run tests". `rspec`, `tox`, `nox` and `ctest` count only as a whole word, so paths like `.rspec`, `.tox` or `tox.ini` do not pass.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change in [#345](https://github.com/paladini/harness-score/pull/345).

- **Scores:** repositories whose CI ran tests only through one of these commands now pass CI-02; no score goes down.
