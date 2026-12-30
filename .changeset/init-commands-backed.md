---
'harness-score': patch
---

`init` now writes a command into `AGENTS.md` only when the repository backs it. `cargo clippy` is listed only with a `clippy.toml`, a `[lints.clippy]` table or a CI/Makefile run (it used to be added to every Rust project, ripgrep included, and without `-D warnings`, which a project's own CI may not deny); `go vet ./...` only when CI or a Makefile runs it; `mypy` without a `.` when the config names its own `files`, `packages` or `modules`; and `pytest` from `tox.ini` only when that file mentions pytest.
