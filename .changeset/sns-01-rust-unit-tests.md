---
'harness-score': minor
---

SNS-01 now recognizes Rust unit-test attributes in Cargo projects' `src/` files. Crates whose tests live next to their code no longer require a `tests/` directory to receive credit. Attributes inside comments and string literals do not count. This is static evidence, not a guarantee that Cargo discovers or runs a test.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
