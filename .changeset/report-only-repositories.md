---
"harness-score": minor
---

A repository can now declare `"reportOnly": true` in its own `.harness-score.json`: it is still scanned, scored, listed and counted in team averages, but a level below `--min-level` does not fail the run. Terminal, Markdown, JSON (`enforcement`) and team reports say that the minimum was not enforced and why, and the GitHub Action follows the same decision and exposes it as the `enforced` output. CI owners can ignore the declaration with `--enforce-min-level` or the Action input `enforce-min-level`. Invalid configuration and incomplete gated scans still exit 2, and repositories without the key behave as before. Older versions reject the new key, so upgrade every pinned CLI and Action before committing it.

Thanks to [William Silva](https://www.linkedin.com/in/williamsilva2005/) for suggesting this in [#216](https://github.com/paladini/harness-score/issues/216).
