---
'harness-score': patch
---

HYG-02 and HYG-03 now check that `.gitignore` really ignores each env file. Before, any line starting with `.env` counted, so a `.gitignore` listing only `.envrc` or `.env.local` passed both checks, and a committed `.env` was reported as covered. Patterns now follow gitignore rules (wildcards, `**`, root-anchored `/.env`, `!` negation and ignored directories), and HYG-03 names the env files that no pattern matches.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
