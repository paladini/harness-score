---
'harness-score': patch
---

`init` wrote a hook that runs the project's `lint` script after every edit for any Node project with one, so `yarn lint` on strapi (a whole-monorepo chain) ran after each change, with a 60 second timeout in the Cursor and Copilot files. The hook is now written only when the script is one linter over the project: Biome, oxlint, ruff, Deno, ESLint with `--cache`, or plain ESLint on a project with at most 1,500 JavaScript/TypeScript files. A chain (`&&`, `;`, `|`), a task runner (nx, turbo, lerna), or a script that fixes files in place stays out of the hook and remains a command in the "Before you finish" gate. RuboCop and `composer lint` are no longer hooked either. The preview says that the hook runs over the whole project after every edit.
