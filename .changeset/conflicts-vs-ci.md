---
'harness-score': minor
---

`--conflicts` compares the package manager an instruction file gives for a job (`Test: \`yarn test\``) with the one the repository's own GitHub-style workflows run for the same job, and reports a new `instruction-vs-ci` finding when they differ. Matrix workflows, release and deploy workflows, commands run inside a sub-package or a quoted wrapper, and jobs where CI also uses the instructed manager are skipped. Informational, never scored.
