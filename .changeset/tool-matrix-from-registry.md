---
"harness-score": patch
---

**Docs: the multi-harness support matrix is now generated from the scanner's registry.** Every path spec in `registry.ts` carries its matrix label, an example path, the vendor page it was checked against and a verified-on date. `npm run docs:matrix` renders the table in all five locales, with a new column linking each tool's vendor docs and the date they were checked, and `npm test` fails when the table drifts from the registry or when a path regex stops matching its documented example. No scanner behavior changes. Fixes [#182](https://github.com/paladini/harness-score/issues/182).
