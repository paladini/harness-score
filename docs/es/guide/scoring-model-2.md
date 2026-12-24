# Modelo de puntuación 2 (experimental)

El modelo 2 es un modelo de puntuación opcional. **El modelo 1 sigue siendo el predeterminado** y sus puntuaciones no cambian. Actívalo con `--model 2` o `"model": 2` en `.harness-score.json`; `--model 1` fija el predeterminado.

El modelo 2 solo añade comprobaciones de las que un agente de código se beneficia directamente: un entorno reproducible, un análisis de seguridad cuyos resultados puede leer, una plantilla de pull request que sigue, un mínimo de cobertura que no puede bajar en silencio y archivos de contexto que no apuntan a rutas inexistentes ni se contradicen. Se dejan fuera las comprobaciones que sirven sobre todo para dirigir a personas (CODEOWNERS, plantillas de issues, configuración de bots de dependencias).

## Qué añade

| Check | Puntos | Qué lee |
| --- | --- | --- |
| ENV-01 | 4 | `devcontainer.json` (válido, con imagen, build o archivo compose), `flake.nix`, `shell.nix` o `devbox.json`. |
| ENV-02 | 3 | Versión del runtime fijada: `.nvmrc`, `.tool-versions`, `.python-version`, `rust-toolchain`, `engines.node`, `requires-python`, `go.mod`… No aplica sin manifiesto de lenguaje. |
| ENV-03 | 2 | Un `.env.example` (o `.sample`, `.template`) versionado cuando se usan archivos `.env`. No aplica en otro caso. |
| ENV-04 | 3 | Un comando de instalación o setup en AGENTS.md, CLAUDE.md, README.md o CONTRIBUTING.md cuyo script npm, target de make o archivo de script existe. |
| GOV-01 | 4 | Un escáner de seguridad en CI, pre-commit o git hooks: CodeQL, gitleaks, trivy, semgrep, osv-scanner, `npm audit`, pip-audit, govulncheck y similares. |
| GOV-02 | 2 | Una plantilla de pull request (`.github/pull_request_template.md` y variantes habituales). |
| SNS-06 | 3 | Una cobertura mínima configurada (umbrales de jest/vitest, `--cov-fail-under`, nyc/c8, simplecov, coverlet, target de codecov). La cobertura nunca se ejecuta. No aplica sin archivos de prueba. |
| CTX-09 | 3 | Al menos el 90 % de las referencias comprobables en los archivos de contexto se resuelven (el mismo detector que `--references`). No aplica sin referencias. |
| CTX-10 | 2 | Ninguna contradicción entre archivos de instrucciones siempre activos (el mismo detector que `--conflicts`). No aplica con menos de dos archivos. |

Entorno (`env`) y Gobernanza (`governance`) aparecen como dos dimensiones adicionales en el informe. Cuentan para la puntuación total. La escalera de niveles es la misma que en el [modelo de madurez](/guide/maturity-model).

## Las puntuaciones de modelos distintos nunca se mezclan

Un informe del modelo 2 lo indica: `"model": 2` en JSON, una línea en la salida de terminal y Markdown, y en los informes de equipo. La salida del modelo 1 no tiene ese campo y no cambia. `--diff` y `--history` se niegan a comparar con una línea base de otro modelo e indican qué modelo usó cada lado. Las insignias y tarjetas muestran el nivel del modelo que las generó; no las mezcles en un mismo README.

> El modelo 2 es experimental. No será el predeterminado hasta que se mida en el corpus y se verifique como se hizo con el modelo 1.
