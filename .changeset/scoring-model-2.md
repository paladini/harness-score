---
'harness-score': minor
---

Add an opt-in, experimental scoring model 2: `--model 2` (or `"model": 2` in `.harness-score.json`). It adds nine checks (ENV-01 to ENV-04, GOV-01, GOV-02, SNS-06, CTX-09, CTX-10) and two dimensions, Environment and Governance. Model 1 stays the default and its output is unchanged. A model 2 report names its model in JSON, terminal, Markdown and team output, and `--diff` and `--history` refuse to compare reports from different models. Requested by Paladini.
