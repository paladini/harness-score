---
'harness-score': patch
---

An invalid minimum level no longer passes the gate. The GitHub Action now exits 2 when `min-level` is not an integer from 0 to 4: values such as `L2`, `2.0` or an empty string used to print a shell warning and enforce nothing. In the CLI, `--min-level ""` was read as 0 and now exits 2 too. If a workflow fills the value from a variable that can be empty, set it to `0` to keep reporting without a minimum.
