---
"harness-score": patch
---

CI-02/CI-03 no longer pass when the only test or lint invocation swallows its own failure (`npm test || true`, `pytest || echo failed`, `npm run lint; exit 0`): a sensor that cannot turn CI red does not gate anything. Retries and handlers that exit non-zero still count, as does a real invocation next to a swallowed one.

Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change in [#231](https://github.com/paladini/harness-score/pull/231).
