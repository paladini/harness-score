---
'harness-score': patch
---

SNS-01 now recognizes Rust unit tests. A Cargo project only passed when it had a `tests/` directory, so a crate whose tests live in `#[cfg(test)]` modules next to the code, the usual layout, was told it had no test runner even though `cargo test` runs them. A `.rs` file with a `#[test]` or `#[cfg(test)]` attribute now counts as `cargo test` evidence.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
