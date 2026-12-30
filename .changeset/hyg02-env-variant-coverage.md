---
'harness-score': patch
---

**HYG-02 now requires `.gitignore` to cover env variants, not just `.env`.** A `.gitignore` naming only `.env` (or individual variants such as `.env.local`) no longer passes, because `.env.production` could still be staged; `.env.*`, `.env*` and equivalent patterns pass, and a negation that re-includes a variant fails again. HYG-03's gitignore matching follows git's own wildmatch behaviour for `**` runs and character classes, so a file git would stage is not reported as ignored.

- **Scores:** repositories whose `.gitignore` covers `.env` but not its variants lose the HYG-02 point.
