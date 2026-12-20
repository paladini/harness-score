---
'harness-score': patch
---

CI-02 and CI-03 no longer credit commented-out commands: a `# npm test` line inside a workflow `run: |` block, or a trailing `# npm run lint` comment, used to pass the test/lint checks even though nothing executed. Shell comments are now stripped before the CI command content is matched, including before composer script expansion. Stripping is quote-aware across the lines of a command block (resetting between independent steps), so a quoted `#`, a URL fragment, or a hash glued to a command substitution such as `$(printf release)#v1` is untouched.

Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change.
