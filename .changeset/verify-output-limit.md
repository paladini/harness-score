---
'harness-score': patch
---

`--verify` now stops a command or hook that produces more than 16 MiB of output instead of letting it fill the disk until the timeout; only the output tail was ever read back, and that read no longer loads the whole captured file into memory.
