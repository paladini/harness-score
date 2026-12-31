---
'harness-score': patch
---

SNS-01 now also looks for tests in nested projects outside the conventional workspace folders (`api/package.json`, `frontend/app/pubspec.yaml`), up to three folders deep and only when the project holds a test file that is not a framework template. The other sensor checks are unchanged. Some repositories will score higher.
