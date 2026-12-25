# CI recipes

> **Available from 1.18.0.** The `--sarif`, `--junit` and `--codequality` flags and the pre-commit hooks first ship in 1.18.0. Until then, use 1.17.0 for the gate only (`--min-level`).

harness-score runs the same everywhere: `npx -y harness-score@1.18.0` needs only Node.js 18+, no network at scan time, no LLM, no account. Pick the recipe for your pipeline. Each one gates on a minimum level (`--min-level 2`; raise it as the harness matures) and publishes a report the platform understands.

| Pipeline | Gate | Report |
|---|---|---|
| [GitHub Actions](#github-actions) | `min-level` input | job summary, PR comment, [Code Scanning (SARIF)](#github-actions) |
| [GitLab CI](#gitlab-ci) | exit code | JUnit tab, Code Quality MR widget |
| [Azure Pipelines](#azure-pipelines) | exit code | Tests tab (JUnit) |
| [Jenkins](#jenkins) | exit code | `junit` step |
| [CircleCI](#circleci) | exit code | Tests tab (JUnit) |
| [Bitbucket Pipelines](#bitbucket-pipelines) | exit code | markdown + JUnit artifacts |
| [pre-commit](#pre-commit) | hook exit code | terminal |

Output flags: `--sarif <file|->`, `--junit <file|->`, `--codequality <file|->`, `--md <file|->`, `--json`. They never change the score or the exit code (`0` pass, `1` below `--min-level`, `2` usage error or incomplete scan), they work together in one run, and in team mode (`--repos` or several paths, available from 1.19.0) they cover every repository in one file: one SARIF run for the whole team (GitHub accepts at most 20 runs per file and 10 MB gzipped), one JUnit suite per repository and dimension, and Code Quality entries prefixed with the repository path. A failed check becomes a finding anchored on the first existing of `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `README.md` or `package.json` (line 1), because harness findings describe the repository, not a source line.

Your own pipeline file also earns credit: a repository on any of these systems scores the same CI points as one on GitHub Actions (see CI-01 to CI-03 in [Measure & Improve](./measure-and-improve#ci-01)).

## GitHub Actions

Use the Action for the gate, badge and PR comment, and upload SARIF so each failed check appears in the Security tab.

SARIF upload needs `security-events: write`, which GitHub does not grant to pull requests from forks, so the upload step only runs where the token allows it.

```yaml
name: harness
on: [push, pull_request]
permissions:
  contents: read
  security-events: write
jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: paladini/harness-score@v1
        with:
          min-level: '2'
      - name: SARIF report
        if: always()
        run: npx -y harness-score@1.18.0 --sarif harness.sarif --quiet
      - uses: github/codeql-action/upload-sarif@v4
        if: always()
        with:
          sarif_file: harness.sarif
          category: harness-score
```

## GitLab CI

```yaml
harness-score:
  image: node:22
  script:
    - npx -y harness-score@1.18.0 --min-level 2 --junit junit.xml --codequality gl-code-quality-report.json
  artifacts:
    when: always
    reports:
      junit: junit.xml
      codequality: gl-code-quality-report.json
```

## Azure Pipelines

```yaml
steps:
  - script: npx -y harness-score@1.18.0 --min-level 2 --junit harness-junit.xml
    displayName: harness-score
  - task: PublishTestResults@2
    condition: succeededOrFailed()
    inputs:
      testResultsFormat: JUnit
      testResultsFiles: harness-junit.xml
      testRunTitle: harness-score
```

## Jenkins

```groovy
pipeline {
  agent { docker { image 'node:22'; args '-e HOME=/tmp' } }
  stages {
    stage('harness-score') {
      steps { sh 'npx -y harness-score@1.18.0 --min-level 2 --junit junit.xml' }
    }
  }
  post { always { junit 'junit.xml' } }
}
```

## CircleCI

```yaml
version: 2.1
jobs:
  harness-score:
    docker:
      - image: cimg/node:22.12
    steps:
      - checkout
      - run: mkdir -p test-results
      - run: npx -y harness-score@1.18.0 --min-level 2 --junit test-results/harness-junit.xml
      - store_test_results:
          path: test-results
workflows:
  harness:
    jobs: [harness-score]
```

## Bitbucket Pipelines

```yaml
pipelines:
  default:
    - step:
        name: harness-score
        image: node:22
        script:
          - npx -y harness-score@1.18.0 --min-level 2 --md harness.md --junit junit.xml
        artifacts:
          - harness.md
          - junit.xml
```

## pre-commit

The repository ships [pre-commit](https://pre-commit.com) hooks. `harness-score` prints the level on push; `harness-score-gate` blocks the push below L2 (override with `args`).

```yaml
repos:
  - repo: https://github.com/paladini/harness-score
    rev: v1.18.0
    hooks:
      - id: harness-score
      # - id: harness-score-gate
```

## Anything else

Any system that can run Node.js can run the one-liner and read the exit code: `npx -y harness-score@1.18.0 --min-level 2`. Use `--md -` for a readable log, `--json` for your own tooling, or `--diff baseline.json` to fail only on regressions.
