---
'harness-score': minor
---

**`--verify-strict`: let a failed verification fail the command.** With `--verify --verify-strict`, harness-score exits 1 when verification finds an error: a command or hook that fails or times out, a gate hook that blocks even a harmless call, or one that lets a risky call it mentions through. Missing tools only warn. It is off by default, so `--verify` alone still never changes the exit code, and the score and level are never affected. Needs `--verify`; not available in team mode. Available from 1.21.0.
