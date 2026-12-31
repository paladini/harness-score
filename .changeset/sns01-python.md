---
'harness-score': patch
---

SNS-01 now recognizes Python tests that need no configuration file: `unittest` (and Django) test cases, and pytest functions when the file imports pytest or the repository declares it. `[tool:pytest]` in `setup.cfg` counts too. A file that is only named like a test (`test_model.py`) still does not count. Some repositories will score higher.
