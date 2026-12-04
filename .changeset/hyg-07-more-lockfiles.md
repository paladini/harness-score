---
'harness-score': patch
---

HYG-07 now accepts `pdm.lock` and `pylock.toml` (the PEP 751 standard lockfile) for Python projects, and `npm-shrinkwrap.json` for Node projects. Before, a project locked with one of these failed with "Manifest present but no lockfile". npm v12 no longer reads `npm-shrinkwrap.json`, so it only locks installs on npm 11 and earlier; the check catalog notes this.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
