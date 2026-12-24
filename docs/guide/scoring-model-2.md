# Scoring model 2 (experimental)

Model 2 is an opt-in scoring model. **Model 1 stays the default** and its scores do not change. Turn model 2 on with `--model 2` or `"model": 2` in `.harness-score.json`; `--model 1` pins the default.

Model 2 adds checks only where a coding agent directly benefits: a reproducible environment, a security scan whose findings it can read, a pull request template it follows, a coverage floor it cannot silently lower, and context files that do not point at dead paths or contradict each other. Checks that mostly route humans (CODEOWNERS, issue templates, dependency bot config) are left out.

## What it adds

| Check | Points | What it reads |
| --- | --- | --- |
| ENV-01 | 4 | `devcontainer.json` (parseable, with an image, build or compose file), `flake.nix`, `shell.nix` or `devbox.json`. |
| ENV-02 | 3 | A runtime pin: `.nvmrc`, `.tool-versions`, `.python-version`, `rust-toolchain`, `engines.node`, `requires-python`, `go.mod`… Not applicable without a language manifest. |
| ENV-03 | 2 | A committed `.env.example` (or `.sample`, `.template`) when `.env` files are used. Not applicable otherwise. |
| ENV-04 | 3 | An install or setup command in AGENTS.md, CLAUDE.md, README.md or CONTRIBUTING.md whose npm script, make target or script file exists. |
| GOV-01 | 4 | A security scanner in CI, pre-commit or git hooks: CodeQL, gitleaks, trivy, semgrep, osv-scanner, `npm audit`, pip-audit, govulncheck and similar. |
| GOV-02 | 2 | A pull request template (`.github/pull_request_template.md` and the usual variants). |
| SNS-06 | 3 | A configured minimum coverage (jest/vitest thresholds, `--cov-fail-under`, nyc/c8, simplecov, coverlet, codecov target). Coverage is never run. Not applicable without test files. |
| CTX-09 | 3 | At least 90% of the checkable references in context files resolve (the same detector as `--references`). Not applicable without references. |
| CTX-10 | 2 | No contradiction between always-on instruction files (the same detector as `--conflicts`). Not applicable with fewer than two files. |

Environment (`env`) and Governance (`governance`) appear as two extra dimensions in the report. They count toward the total score. The level ladder is the same as in [the maturity model](/guide/maturity-model).

## Scores from different models are never mixed

A model 2 report says so: `"model": 2` in JSON, a line in the terminal and Markdown output, and in team reports. Model 1 output has no such field and is unchanged. `--diff` and `--history` refuse to compare a baseline from another model and say which model each side used. Badges and cards show the level of the model that produced them, so do not mix them in one README.

> Model 2 is experimental. It will not become the default until it has been measured on the corpus and checked the way model 1 was.
