# Scoring model 2

Opt in with `--model 2`, or `"model": 2` in `.harness-score.json`. It asks whether a repository shows the basic means to check a change.

| Question | Yes means |
| --- | --- |
| Are there real tests? | A recognized way to run them, and a test file with a test in it |
| Does CI run them? | A CI step that runs tests, directly or through a script, make target or build tool |
| Is the test command documented? | A command in code in README, CONTRIBUTING, DEVELOPMENT, AGENTS.md or CLAUDE.md |

The level is the number of yes answers, L0 to L3, in any order. "unknown" means a static scan cannot tell, for example when CI runs a container. Then the level reads "at least".

The other checks still run and are listed as recommendations. Safety checks (leaked credentials) appear as alerts and never change the level.

Levels and scores of the two models are not comparable, and `--diff` refuses to mix them. An instruction file is not required.

**What it does not claim:** neither model predicts how well a coding agent will do. We tested both against 44,497 agent commits in 400 repositories and found no correlation with later fixes.
