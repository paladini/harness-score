# 评分模型 2（实验性）

模型 2 是可选加入的评分模型。**模型 1 仍是默认模型**，其分数不会改变。使用 `--model 2`，或在 `.harness-score.json` 中设置 `"model": 2` 来启用；`--model 1` 用于固定默认模型。

模型 2 只增加对编码智能体有直接帮助的检查：可复现的环境、智能体能读到结果的安全扫描、智能体会遵循的 pull request 模板、不会被悄悄调低的覆盖率下限，以及不指向不存在路径、也不互相矛盾的上下文文件。主要用于把事务分派给人的检查（CODEOWNERS、issue 模板、依赖机器人配置）不在其中。

## 新增内容

| Check | 分值 | 读取内容 |
| --- | --- | --- |
| ENV-01 | 4 | `devcontainer.json`（可解析，且含 image、build 或 compose 文件）、`flake.nix`、`shell.nix` 或 `devbox.json`。 |
| ENV-02 | 3 | 固定的运行时版本：`.nvmrc`、`.tool-versions`、`.python-version`、`rust-toolchain`、`engines.node`、`requires-python`、`go.mod`……没有语言清单时不适用。 |
| ENV-03 | 2 | 使用 `.env` 文件时，已提交的 `.env.example`（或 `.sample`、`.template`）。否则不适用。 |
| ENV-04 | 3 | AGENTS.md、CLAUDE.md、README.md 或 CONTRIBUTING.md 中的安装或 setup 命令，且其 npm 脚本、make 目标或脚本文件真实存在。 |
| GOV-01 | 4 | CI、pre-commit 或 git hooks 中的安全扫描器：CodeQL、gitleaks、trivy、semgrep、osv-scanner、`npm audit`、pip-audit、govulncheck 等。 |
| GOV-02 | 2 | pull request 模板（`.github/pull_request_template.md` 及常见变体）。 |
| SNS-06 | 3 | 已配置的最低覆盖率（jest/vitest 阈值、`--cov-fail-under`、nyc/c8、simplecov、coverlet、codecov target）。从不运行覆盖率。没有测试文件时不适用。 |
| CTX-09 | 3 | 上下文文件中至少 90% 的可检查引用能够解析（与 `--references` 使用同一检测器）。没有引用时不适用。 |
| CTX-10 | 2 | 始终生效的指令文件之间没有矛盾（与 `--conflicts` 使用同一检测器）。少于两个文件时不适用。 |

环境（`env`）和治理（`governance`）会作为两个额外维度出现在报告中，并计入总分。等级阶梯与[成熟度模型](/guide/maturity-model)相同。

## 不同模型的分数绝不混用

模型 2 的报告会自我标明：JSON 中有 `"model": 2`，终端和 Markdown 输出中有一行说明，团队报告中也一样。模型 1 的输出没有该字段，也不会改变。`--diff` 和 `--history` 会拒绝与另一模型的基线比较，并说明双方各用了哪个模型。徽章和卡片显示的是生成它们的模型的等级，请勿在同一个 README 中混用。

> 模型 2 是实验性的。在语料库上完成测量并像模型 1 那样经过核对之前，它不会成为默认模型。
