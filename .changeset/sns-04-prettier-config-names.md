---
'harness-score': patch
---

SNS-04 now recognizes every config file name Prettier documents, including `.prettierrc.json5`, `.prettierrc.mjs` and the TypeScript forms (`.prettierrc.ts`, `prettier.config.mts`, and so on). Before, these only passed when `prettier` was also listed in the root `package.json`, which misses monorepo packages and non-Node repos.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
