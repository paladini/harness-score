---
'harness-score': minor
---

**Read Ruby static type checkers.** SNS-03 had no Ruby evidence, so Ruby projects that use Sorbet or Steep got no type-checking credit.

- SNS-03 passes on `sorbet/config`, a `Steepfile`, or `sorbet`, `sorbet-static`, `sorbet-static-and-runtime` or `steep` declared in the root `Gemfile` or as a dependency in a root `.gemspec`, in a repository that has a Ruby `Gemfile`.
- `sorbet-runtime` alone does not count (it only checks types at run time), and commented-out gems do not count.

- **Scores:** Ruby repositories with Sorbet or Steep gain up to 4 points in Sensors & Feedback (Shopify/tapioca 44% to 48%). No repository loses points.
