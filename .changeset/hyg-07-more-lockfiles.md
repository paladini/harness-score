---
'harness-score': patch
---

HYG-07 now accepts `npm-shrinkwrap.json` for Node projects, and `pdm.lock` and `pylock.toml` (the PEP 751 standard lockfile) for Python projects. Before, a project locked with one of these failed with "Manifest present but no lockfile".

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
