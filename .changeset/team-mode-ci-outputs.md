---
'harness-score': minor
---

Team mode (`--repos` or several paths) now accepts `--sarif`, `--junit` and `--codequality`, available from 1.18.0. One file covers every repository: one SARIF run per repository (`automationDetails.id` is `harness-score/<repo>`), one JUnit suite per repository and dimension, and Code Quality entries prefixed with the repository path and fingerprinted per repository. Like the single-repository outputs they never change the score or the exit code, and only one of `--json`, `--md -`, `--sarif -`, `--junit -` or `--codequality -` may write to stdout.
