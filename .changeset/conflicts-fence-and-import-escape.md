---
'harness-score': patch
---

`--conflicts` no longer treats example text inside a nested code fence as instructions (a shorter fence, or one carrying an info string, does not close a longer outer block), and an `@path` import that climbs past the repository root is no longer silently read as the in-repo file of the same name.
