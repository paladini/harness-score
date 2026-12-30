---
'harness-score': patch
---

`init` cited the first strict `tsconfig.json` anywhere in the tree as the project's TypeScript convention, so a test fixture (`.../fixtures/scan-jsx-runtime/tsconfig.json` in vite) or an `examples/` project could end up in the generated `AGENTS.md`. It now reads only `tsconfig*.json` files in the repository root.
