---
'harness-score': patch
---

CI-04 now recognizes every main config name lefthook reads: `lefthook` or `.lefthook` with a `.yml`, `.yaml`, `.toml`, `.json` or `.jsonc` extension at the root, and the undotted `lefthook.<ext>` names in `.config/`. Before, only `lefthook.yml` and `.lefthook.yml` counted. The evidence now names the file that was found.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
