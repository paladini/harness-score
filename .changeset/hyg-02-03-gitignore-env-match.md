---
'harness-score': patch
---

HYG-02 and HYG-03 now check that `.gitignore` really ignores each env file. Before, any line starting with `.env` counted, so a `.gitignore` listing only `.envrc` or `.env.local` passed both checks, and a committed `.env` was reported as covered. Patterns now follow gitignore rules (wildcards, `**`, root-anchored `/.env`, `!` negation and ignored directories), and HYG-03 names the env files that no pattern matches.

HYG-03 also reads the git index (including split and sparse indexes) and fails on env files git already tracks, since `.gitignore` doesn't untrack a committed file. If the scan root is in a git repository whose index can't be read or fails its checksum, HYG-03 fails instead of trusting `.gitignore`. Scan contexts expose this as an optional `ScanContext.isTracked()`.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
