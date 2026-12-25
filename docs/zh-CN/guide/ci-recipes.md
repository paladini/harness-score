# CI 配方

> **自 1.18.0 起提供。** `--sarif`、`--junit`、`--codequality` 选项和 pre-commit 钩子首次随 1.18.0 发布。在此之前，1.17.0 仅可用于门禁（`--min-level`）。

harness-score 在任何地方运行方式都相同：`npx -y harness-score@1.20.0` 只需要 Node.js 18+，扫描时不联网、不调用 LLM、无需账号。选择与你的流水线对应的配方。每个配方都在低于最低等级时拦截（`--min-level 2`；随着 harness 成熟再提高），并发布平台能识别的报告。

| 流水线 | 门禁 | 报告 |
|---|---|---|
| [GitHub Actions](#github-actions) | `min-level` input | job summary, PR comment, [Code Scanning (SARIF)](#github-actions) |
| [GitLab CI](#gitlab-ci) | exit code | JUnit tab, Code Quality MR widget |
| [Azure Pipelines](#azure-pipelines) | exit code | Tests tab (JUnit) |
| [Jenkins](#jenkins) | exit code | `junit` step |
| [CircleCI](#circleci) | exit code | Tests tab (JUnit) |
| [Bitbucket Pipelines](#bitbucket-pipelines) | exit code | markdown + JUnit artifacts |
| [pre-commit](#pre-commit) | hook exit code | terminal |

输出选项：`--sarif <文件|->`、`--junit <文件|->`、`--codequality <文件|->`、`--md <文件|->`、`--json`。它们不会改变分数或退出码（`0` 通过，`1` 低于 `--min-level`，`2` 用法错误或扫描不完整），可在一次运行中同时使用，在团队模式（`--repos` 或多个路径，自 1.19.0 起可用）下，它们把所有仓库写入同一个文件：整个团队一个 SARIF run（GitHub 每个文件最多接受 20 个 run，压缩后最大 10 MB）、每个仓库和维度一个 JUnit suite，Code Quality 条目以仓库路径为前缀。失败的检查会变成锚定在 `AGENTS.md`（若不存在，则取 `CLAUDE.md`、`GEMINI.md`、`README.md`、`package.json` 中第一个存在的文件） 第 1 行的发现，因为 harness 的发现描述的是仓库，而不是某一行源码。

你自己的流水线文件同样得分：使用上述任一系统的仓库，与使用 GitHub Actions 的仓库获得相同的 CI 分数（见[衡量与改进](./measure-and-improve#ci-01)中的 CI-01 至 CI-03）。

## GitHub Actions

用 Action 完成门禁、徽章和 PR 评论，并上传 SARIF，让每个失败的检查出现在 Security 标签页。

上传 SARIF 需要 `security-events: write`，GitHub 不会把它授予来自 fork 的 pull request，因此上传步骤只在令牌允许的地方生效。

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
        run: npx -y harness-score@1.20.0 --sarif harness.sarif --quiet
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
    - npx -y harness-score@1.20.0 --min-level 2 --junit junit.xml --codequality gl-code-quality-report.json
  artifacts:
    when: always
    reports:
      junit: junit.xml
      codequality: gl-code-quality-report.json
```

## Azure Pipelines

```yaml
steps:
  - script: npx -y harness-score@1.20.0 --min-level 2 --junit harness-junit.xml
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
      steps { sh 'npx -y harness-score@1.20.0 --min-level 2 --junit junit.xml' }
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
      - run: npx -y harness-score@1.20.0 --min-level 2 --junit test-results/harness-junit.xml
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
          - npx -y harness-score@1.20.0 --min-level 2 --md harness.md --junit junit.xml
        artifacts:
          - harness.md
          - junit.xml
```

## pre-commit

仓库提供 [pre-commit](https://pre-commit.com) 钩子。`harness-score` 在 push 时打印等级；`harness-score-gate` 在低于 L2 时阻止 push（可用 `args` 覆盖）。

```yaml
repos:
  - repo: https://github.com/paladini/harness-score
    rev: v1.20.0
    hooks:
      - id: harness-score
      # - id: harness-score-gate
```

## 其他系统

任何能运行 Node.js 的系统都能运行这条单行命令并读取退出码：`npx -y harness-score@1.20.0 --min-level 2`。用 `--md -` 获得可读日志，用 `--json` 对接自己的工具，或用 `--diff baseline.json` 只在回退时失败。
