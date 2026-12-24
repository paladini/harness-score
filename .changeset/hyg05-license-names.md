---
'harness-score': patch
---

HYG-05 now recognizes other common license file names at the repository root: per-license files such as `LICENSE-MIT` and `LICENSE-APACHE` (the usual dual-license layout in Rust projects), `LICENCE`, `UNLICENSE`, `LICENSE.rst` and lowercase spellings. Those repositories were reported as having no license.
