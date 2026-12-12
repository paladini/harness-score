---
'harness-score': patch
---

Require a Rust `#[test]` function for SNS-01; `#[cfg(test)]` alone no longer earns test evidence.

Thanks to [@paladini](https://github.com/paladini) for identifying this scoring false positive.
