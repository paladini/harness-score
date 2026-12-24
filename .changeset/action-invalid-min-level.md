---
'harness-score': patch
---

The GitHub Action now exits 2 when `min-level` is not an integer from 0 to 4. Values such as `L2`, `2.0` or an empty string used to print a shell warning and pass the gate without enforcing anything. If a workflow fills `min-level` from a variable that can be empty, set it to `0` to keep reporting without a minimum.
