---
'harness-score': patch
---

CI-02 and CI-03 no longer credit commented-out commands: a `# npm test` line inside a workflow `run: |` block, or a trailing `# npm run lint` comment, used to pass the test/lint checks even though nothing executed. Shell comments are now stripped (quote-aware, so a quoted `#` or a URL fragment is untouched) before the CI command content is matched, including before composer script expansion.

Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change.
