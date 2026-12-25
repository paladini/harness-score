---
'harness-score': patch
---

HYG-08 now treats `Authorization`, `Cookie`, and `credential(s)` fields as credential-shaped: a literal `Authorization: Bearer …` or `Cookie: session=…` header in MCP configuration used to pass the env-interpolation check whenever the value matched no known token signature, even though the whole header value is a committed credential. Interpolated values such as `Bearer ${API_KEY}` still pass.

Thanks to [@zhaozhan110527-commits](https://github.com/zhaozhan110527-commits) for contributing this change.
