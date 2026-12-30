# `--conflicts` benchmark

Two checks, both **labelled by an AI (Claude), not by a human**. Quote them as such; human labels can replace them later.

1. `missing-reference-labels.json`: a random sample (seed 777, at most 2 per repository) of 60 `missing-reference` findings the
   wider rule produced on 1,832 pinned repositories from `harness-maturity-analysis`. Each has a label: `real` (a stale path),
   `noise` (generated, local, submodule, other repository), `tool-false-positive` (the path exists, the scanner does not see it)
   or `ambiguous`. `kept_by_narrowed_rule` tells whether the shipped rule still reports it. The shipped rule keeps 37 of the 60:
   26 real, 5 ambiguous, 3 noise, 3 tool false positives (70% real, 84% with ambiguous).
2. `planted.mjs`: copies real repositories, plants one known mistake (missing path, missing npm script, two package managers,
   two Node versions, a diverged copy) and checks that a new finding of that kind appears. Run it with
   `node planted.mjs <dir-of-repos> [max-per-kind] [seed]` after `npm run build`.
   Result on 40 repositories per kind (seed 3): missing-reference 32/40, missing-script 34/40, package-manager 38/40,
   runtime-version 39/40, diverged-copy 37/40. The misses of the first two are files that already hold five stale
   references (the report shows only the first five per file, by design).

Planted phrasings are written by us, so recall is optimistic.
