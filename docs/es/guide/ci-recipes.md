# Recetas de CI

> **Disponible desde la 1.18.0.** Los flags `--sarif`, `--junit` y `--codequality` y los hooks de pre-commit llegan por primera vez en la 1.18.0. Hasta entonces, usa la 1.17.0 solo para el gate (`--min-level`).

harness-score funciona igual en todas partes: `npx -y harness-score@1.22.0` solo necesita Node.js 18+, sin red durante el escaneo, sin LLM, sin cuenta. Elige la receta de tu pipeline. Todas bloquean por debajo de un nivel mínimo (`--min-level 2`; súbelo a medida que madure el harness) y publican un informe que la plataforma entiende.

| Pipeline | Gate | Informe |
|---|---|---|
| [GitHub Actions](#github-actions) | `min-level` input | job summary, PR comment, [Code Scanning (SARIF)](#github-actions) |
| [GitLab CI](#gitlab-ci) | exit code | JUnit tab, Code Quality MR widget |
| [Azure Pipelines](#azure-pipelines) | exit code | Tests tab (JUnit) |
| [Jenkins](#jenkins) | exit code | `junit` step |
| [CircleCI](#circleci) | exit code | Tests tab (JUnit) |
| [Bitbucket Pipelines](#bitbucket-pipelines) | exit code | markdown + JUnit artifacts |
| [pre-commit](#pre-commit) | hook exit code | terminal |

Flags de salida: `--sarif <archivo|->`, `--junit <archivo|->`, `--codequality <archivo|->`, `--md <archivo|->`, `--json`. Nunca cambian la puntuación ni el código de salida (`0` pasa, `1` por debajo de `--min-level`, `2` error de uso o escaneo incompleto), funcionan juntas en una ejecución y en modo equipo (`--repos` o varias rutas, disponible desde la 1.19.0) cubren todos los repositorios en un archivo: una única ejecución SARIF para todo el equipo (GitHub acepta como máximo 20 ejecuciones por archivo y 10 MB comprimidos), una suite JUnit por repositorio y dimensión, y entradas de Code Quality con la ruta del repositorio como prefijo. Un check fallido se convierte en un hallazgo anclado en la línea 1 de `AGENTS.md` (o, si no existe, el primer archivo existente entre `CLAUDE.md`, `GEMINI.md`, `README.md` y `package.json`), porque los hallazgos de harness describen el repositorio, no una línea de código.

Tu propio archivo de pipeline también suma: un repositorio en cualquiera de estos sistemas obtiene los mismos puntos de CI que uno en GitHub Actions (ver CI-01 a CI-03 en [Medir y mejorar](./measure-and-improve#ci-01)).

## GitHub Actions

Usa la Action para el gate, la insignia y el comentario en el PR, y sube el SARIF para que cada check fallido aparezca en la pestaña Security.

La subida de SARIF necesita `security-events: write`, que GitHub no concede a los pull requests desde forks, así que el paso de subida solo funciona donde el token lo permite.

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

El repositorio publica hooks de [pre-commit](https://pre-commit.com). `harness-score` muestra el nivel en el push; `harness-score-gate` bloquea el push por debajo de L2 (ajústalo con `args`).

```yaml
repos:
  - repo: https://github.com/paladini/harness-score
    rev: v1.22.0
    hooks:
      - id: harness-score
      # - id: harness-score-gate
```

## Cualquier otro sistema

Cualquier sistema que ejecute Node.js puede ejecutar el one-liner y leer el código de salida: `npx -y harness-score@1.22.0 --min-level 2`. Usa `--md -` para un log legible, `--json` para tus herramientas o `--diff baseline.json` para fallar solo en regresiones.
