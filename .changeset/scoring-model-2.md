---
'harness-score': minor
---

New scoring model 2, opt-in with `--model 2` or `"model": 2`: the level (L0 to L3) is the number of yes answers to three questions (are there real tests, does CI run them, is the test command documented). An answer can be "unknown" when a static scan cannot tell. The 49 checks become recommendations and safety alerts are shown beside the level. Model 1 stays the default and its output does not change. Neither model predicts how well a coding agent will do.
