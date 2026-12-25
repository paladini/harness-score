# Receitas de CI

> **Disponível a partir da 1.18.0.** As flags `--sarif`, `--junit` e `--codequality` e os hooks do pre-commit chegam pela primeira vez na 1.18.0. Até lá, use a 1.17.0 apenas para o gate (`--min-level`).

O harness-score roda igual em qualquer lugar: `npx -y harness-score@1.22.0` exige só Node.js 18+, sem rede na hora do scan, sem LLM, sem conta. Escolha a receita do seu pipeline. Todas barram abaixo de um nível mínimo (`--min-level 2`; suba conforme o harness amadurece) e publicam um relatório que a plataforma entende.

| Pipeline | Gate | Relatório |
|---|---|---|
| [GitHub Actions](#github-actions) | `min-level` input | job summary, PR comment, [Code Scanning (SARIF)](#github-actions) |
| [GitLab CI](#gitlab-ci) | exit code | JUnit tab, Code Quality MR widget |
| [Azure Pipelines](#azure-pipelines) | exit code | Tests tab (JUnit) |
| [Jenkins](#jenkins) | exit code | `junit` step |
| [CircleCI](#circleci) | exit code | Tests tab (JUnit) |
| [Bitbucket Pipelines](#bitbucket-pipelines) | exit code | markdown + JUnit artifacts |
| [pre-commit](#pre-commit) | hook exit code | terminal |

Flags de saída: `--sarif <arquivo|->`, `--junit <arquivo|->`, `--codequality <arquivo|->`, `--md <arquivo|->`, `--json`. Elas nunca mudam a nota nem o exit code (`0` passa, `1` abaixo de `--min-level`, `2` erro de uso ou scan incompleto), funcionam juntas na mesma execução e no modo time (`--repos` ou vários caminhos, disponível a partir da 1.19.0) cobrem todos os repositórios em um arquivo: uma única execução SARIF para o time todo (o GitHub aceita no máximo 20 execuções por arquivo e 10 MB compactados), uma suíte JUnit por repositório e dimensão, e entradas do Code Quality com o caminho do repositório como prefixo. Um check reprovado vira um achado ancorado na linha 1 do `AGENTS.md` (ou, se não existir, o primeiro arquivo existente entre `CLAUDE.md`, `GEMINI.md`, `README.md` e `package.json`), porque achados de harness descrevem o repositório, não uma linha de código.

O próprio arquivo de pipeline também vale pontos: um repositório em qualquer um desses sistemas recebe os mesmos pontos de CI que um no GitHub Actions (veja CI-01 a CI-03 em [Medir e melhorar](./measure-and-improve#ci-01)).

## GitHub Actions

Use a Action para o gate, o badge e o comentário no PR, e envie o SARIF para cada check reprovado aparecer na aba Security.

O envio do SARIF precisa de `security-events: write`, que o GitHub não concede a pull requests de forks, então a etapa de envio só funciona onde o token permite.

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
        run: npx -y harness-score@1.22.0 --sarif harness.sarif --quiet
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
    - npx -y harness-score@1.22.0 --min-level 2 --junit junit.xml --codequality gl-code-quality-report.json
  artifacts:
    when: always
    reports:
      junit: junit.xml
      codequality: gl-code-quality-report.json
```

## Azure Pipelines

```yaml
steps:
  - script: npx -y harness-score@1.22.0 --min-level 2 --junit harness-junit.xml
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
      steps { sh 'npx -y harness-score@1.22.0 --min-level 2 --junit junit.xml' }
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
      - run: npx -y harness-score@1.22.0 --min-level 2 --junit test-results/harness-junit.xml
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
          - npx -y harness-score@1.22.0 --min-level 2 --md harness.md --junit junit.xml
        artifacts:
          - harness.md
          - junit.xml
```

## pre-commit

O repositório publica hooks do [pre-commit](https://pre-commit.com). `harness-score` mostra o nível no push; `harness-score-gate` bloqueia o push abaixo de L2 (ajuste com `args`).

```yaml
repos:
  - repo: https://github.com/paladini/harness-score
    rev: v1.22.0
    hooks:
      - id: harness-score
      # - id: harness-score-gate
```

## Qualquer outro sistema

Qualquer sistema que rode Node.js roda o one-liner e lê o exit code: `npx -y harness-score@1.22.0 --min-level 2`. Use `--md -` para um log legível, `--json` para suas ferramentas ou `--diff baseline.json` para falhar só em regressões.
