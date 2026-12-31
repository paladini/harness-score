# Referencia de métricas y códigos

Hoja de referencia densa para todo lo que reporta `harness-score`: puntajes, scopes,
niveles, dimensiones, IDs de check, claves de configuración, flags de CLI, inputs de Action
y campos JSON. Las recetas de remediación están en
[capítulo 8 — Medir y mejorar](./measure-and-improve#the-check-catalog).

## Puntajes: maturity vs effective {#scores-maturity-vs-effective}

| Código | Qué incluye | Se usa para |
|---|---|---|
| **maturity** | Solo archivos del repositorio (`scopes: repo`) | Gate de CI por defecto, badge, `--min-level`, madurez oficial del equipo |
| **effective** | Repo ∪ scopes globales/extras configurados | Local: “lo que el agente ve en esta máquina” cuando el harness user/system está habilitado |

Sin scopes extra configurados, `effective` iguala `maturity` (mismo nivel,
puntaje y checks). El reporte siempre incluye ambos bloques para JSON estable.

Define qué puntaje hace gate en CI con `gate` en config, `--gate` o el input `gate`
de la Action (`maturity` por defecto).

## Scopes {#scopes}

| Scope | Significado | Qué se escanea |
|---|---|---|
| `repo` | Siempre activo | El directorio que pasas a `harness-score` (default `.`). Cuando la raíz del scan es un **repositorio plugin** Claude Code o Cursor (`.claude-plugin/plugin.json` o `.cursor-plugin/plugin.json` en la raíz), `skills/`, `commands/`, `agents/` y `hooks/hooks.json` default cuentan como `.claude/...` / `.cursor/...`. |
| `user` | Opt-in | Rutas allowlisted mapeadas a formas repo-relative: `~/.cursor/*`, `~/.claude/*`, plugins Claude Code user-scoped en `~/.claude/plugins/installed_plugins.json`, `~/.codeium/windsurf/*` (alias Windsurf), `~/Documents/Cline/Rules` → `.clinerules/`, `~/.continue/{rules,prompts}`, `~/.agents/*`, `~/.zed/commands`, `~/.config/opencode/agents`, etc. Ver [multi-harness — user scope por herramienta](./multi-harness#user-scope-by-tool). **No incluye:** Copilot global (solo repo), reglas inline de Continue en `config.yaml`, User Rules de Cursor solo en UI, caché de plugins Cursor en usuario (v1). |
| `system` | Opt-in | Reservado para instalaciones validadas a nivel sistema (mínimo en v1) |
| `extraRoots` | Opt-in | Directorios adicionales (relativos o absolutos) cuyo árbol refleja el layout del harness — ej.: checkout compartido de harness del equipo |

Los archivos del proyecto **ganan** sobre rutas de overlay en conflicto (misma ruta relativa).

**No escaneado:** Cursor User Rules guardadas solo en la UI del IDE (no en disco),
recorridos arbitrarios del home directory, o contenido de secretos en strings de evidencia.

## Niveles (L0–L4)

Los nombres oficiales de nivel aplican a **maturity**, salvo que definas `gate: effective`.

| Nivel | Nombre | Requisitos (todos los niveles anteriores +) |
|---|---|---|
| L0 | Unharnessed | — |
| L1 | Documented | context ≥ 40% |
| L2 | Guided | context ≥ 60%; skills ≥ 30% **o** hooks ≥ 30%; hygiene ≥ 50% |
| L3 | Sensing | sensors ≥ 60%; ci ≥ 50% |
| L4 | Self-correcting | hooks ≥ 70%; total ≥ 80% |

Narrativa completa: [El modelo de madurez](./maturity-model).

## Dimensiones

| ID | Título | Pts máx | Mide |
|---|---|---|---|
| `context` | Context & Guides | 20 | AGENTS.md, rules con scope, README |
| `skills` | Skills & Commands | 17 | Skills, commands/workflows, subagents |
| `hooks` | Hooks & Guardrails | 14 | Configuraciones de hooks de Cursor, Claude Code, Copilot, Codex, Devin, Antigravity, Cline, Gemini CLI y Kiro |
| `sensors` | Sensors & Feedback | 20 | Tests, linter, tipos, formatter |
| `ci` | CI Feedback | 14 | Pipeline, pre-commit |
| `hygiene` | Hygiene & Safety | 23 | .gitignore, secretos, lockfile, licencia, higiene MCP |

**Total:** 108 puntos cuando todos los checks aplican. El `score.max` de un scan es menor cuando un check no aplica (`checks[].applicable` es `false`) o está en `"off"`.

## Catálogo de checks

IDs estables — vinculados a remediación en [Medir y mejorar](./measure-and-improve#the-check-catalog).

### Context & Guides

| ID | Pts | Analiza exactamente | Remediación |
|---|---|---|---|
| CTX-01 | 4 | Root `AGENTS.md`, `CLAUDE.md` o `GEMINI.md`, o `.claude/CLAUDE.md` / `.claude/AGENTS.md`, o el `.junie/guidelines.md` heredado de Junie | [ctx-01](./measure-and-improve#ctx-01) |
| CTX-02 | 3 | El archivo de contexto tiene ≥20 líneas significativas y ≥2 headings | [ctx-02](./measure-and-improve#ctx-02) |
| CTX-03 | 4 | Al menos un archivo de rule con scope (cualquier herramienta), `.claude/rules/**/*.md`, o contexto anidado en subdirectorio de código | [ctx-03](./measure-and-improve#ctx-03) |
| CTX-04 | 3 | Toda rule declara metadatos de activación en frontmatter | [ctx-04](./measure-and-improve#ctx-04) |
| CTX-05 | 2 | No toda rule es always-on genérica | [ctx-05](./measure-and-improve#ctx-05) |
| CTX-06 | 2 | Ningún archivo de rule único supera 500 líneas | [ctx-06](./measure-and-improve#ctx-06) |
| CTX-07 | 1 | `README.md` en la raíz del repositorio | [ctx-07](./measure-and-improve#ctx-07) |
| CTX-08 | 1 | Sin `.cursorrules` legacy sin rules modernas con scope | [ctx-08](./measure-and-improve#ctx-08) |

### Skills & Commands

| ID | Pts | Analiza exactamente | Remediación |
|---|---|---|---|
| SKL-01 | 4 | Al menos un `SKILL.md` bajo directorio de skills reconocido | [skl-01](./measure-and-improve#skl-01) |
| SKL-02 | 3 | Toda skill tiene `name:` y `description:` en frontmatter | [skl-02](./measure-and-improve#skl-02) |
| SKL-03 | 3 | Existen archivos command/workflow para cualquier herramienta soportada | [skl-03](./measure-and-improve#skl-03) |
| SKL-04 | 2 | Las descripciones de skill tienen ≥40 caracteres | [skl-04](./measure-and-improve#skl-04) |
| AGT-01 | 3 | Al menos un archivo markdown de subagent | [agt-01](./measure-and-improve#agt-01) |
| AGT-02 | 2 | Todo subagent tiene frontmatter `name:` y `description:` | [agt-02](./measure-and-improve#agt-02) |

### Hooks & Guardrails

| ID | Pts | Analiza exactamente | Remediación |
|---|---|---|---|
| HKS-01 | 4 | Existe una config de hooks de cualquier herramienta soportada (p. ej. Cursor, Claude Code, Copilot, Codex, Gemini CLI, Kiro) y se parsea | [hks-01](./measure-and-improve#hks-01) |
| HKS-02 | 2 | Eventos y handlers tipados son estructuralmente válidos; un evento válido desconocido avisa | [hks-02](./measure-and-improve#hks-02) |
| HKS-03 | 4 | Hook clase gate o regla declarativa deny/ask/sandbox | [hks-03](./measure-and-improve#hks-03) |
| HKS-04 | 2 | Hook clase feedback registrado (post-edit/tool) | [hks-04](./measure-and-improve#hks-04) |
| HKS-05 | 2 | Los scripts y rutas de entrada en ejecutables y args existen; se excluyen los prefijos de entorno y las opciones de salida reconocidas | [hks-05](./measure-and-improve#hks-05) |

### Sensors & Feedback

| ID | Pts | Analiza exactamente | Remediación |
|---|---|---|---|
| SNS-01 | 6 | Test runner configurado (script en `package.json`, pytest, phpunit.xml, pest, go test, funciones Rust con `#[test]`, node --test, …) | [sns-01](./measure-and-improve#sns-01) |
| SNS-02 | 5 | Linter configurado (eslint, biome, ruff, phpcs, rector, golangci-lint, …) | [sns-02](./measure-and-improve#sns-02) |
| SNS-03 | 4 | Type checking configurado (tsconfig, mypy, pyright, ty, phpstan, psalm, …) | [sns-03](./measure-and-improve#sns-03) |
| SNS-04 | 3 | Formatter configurado (prettier, oxfmt, black, pint, php-cs-fixer, gofmt, …) | [sns-04](./measure-and-improve#sns-04) |
| SNS-05 | 2 | Al menos un archivo de test existe en el árbol | [sns-05](./measure-and-improve#sns-05) |

### CI Feedback

| ID | Pts | Analiza exactamente | Remediación |
|---|---|---|---|
| CI-01 | 4 | Archivo de pipeline CI presente (GitHub Actions, GitLab CI, …) | [ci-01](./measure-and-improve#ci-01) |
| CI-02 | 4 | CI ejecuta comandos de pruebas (phpunit, pest, …; resuelve scripts Composer referenciados; ignora las etiquetas de pasos) | [ci-02](./measure-and-improve#ci-02) |
| CI-03 | 3 | CI ejecuta comandos de lint o typecheck (phpstan, pint, phpcs, …; resuelve scripts Composer referenciados; ignora las etiquetas de pasos) | [ci-03](./measure-and-improve#ci-03) |
| CI-04 | 3 | Herramienta pre-commit o git hook instalada | [ci-04](./measure-and-improve#ci-04) |

### Hygiene & Safety

| ID | Pts | Analiza exactamente | Remediación |
|---|---|---|---|
| HYG-01 | 2 | `.gitignore` presente | [hyg-01](./measure-and-improve#hyg-01) |
| HYG-02 | 3 | `.gitignore` cubre archivos de entorno | [hyg-02](./measure-and-improve#hyg-02) |
| HYG-03 | 4 | Sin archivos `.env` desprotegidos (sin patrón `.env.example`) | [hyg-03](./measure-and-improve#hyg-03) |
| HYG-04 | 4 | Configs JSON de MCP sin patrones inline de credencial | [hyg-04](./measure-and-improve#hyg-04) |
| HYG-05 | 2 | Archivo `LICENSE` presente | [hyg-05](./measure-and-improve#hyg-05) |
| HYG-06 | 2 | Sin firmas tipo credencial en markdown/JSON de harness | [hyg-06](./measure-and-improve#hyg-06) |
| HYG-07 | 3 | Lockfile de dependencias commiteado | [hyg-07](./measure-and-improve#hyg-07) |
| HYG-08 | 3 | Configs MCP usan interpolación de env para secretos | [hyg-08](./measure-and-improve#hyg-08) |

## Archivo de configuración (`.harness-score.json`) {#configuration-file-harness-scorejson}

JSON opcional en la raíz del scan (schema estricto — claves desconocidas generan error):

```json
{
  "scan": {
    "includePaths": ["build/ci"],
    "exclude": ["test/fixtures"]
  },
  "scopes": {
    "user": false,
    "system": false
  },
  "extraRoots": [
    { "id": "team-shared", "path": "../shared-harness" }
  ],
  "gate": "maturity",
  "extends": ["no-hooks"],
  "rules": {
    "HYG-05": "off"
  }
}
```

| Clave | Tipo | Default | Significado |
|---|---|---|---|
| `scopes.user` | boolean | `false` | Incluir overlay de harness a nivel usuario |
| `scopes.system` | boolean | `false` | Incluir overlay a nivel sistema |
| `extraRoots` | `{ id, path }[]` | `[]` | Árboles extra de harness fusionados en effective |
| `scan.includePaths` | `string[]` | `[]` | Archivos/directorios exactos, relativos a la raíz, que se incluyen dentro de directorios normalmente omitidos; sin globs |
| `scan.exclude` | `string[]` | `[]` | Archivos/directorios exactos, relativos a la raíz, ocultos a todos los checks (por ejemplo fixtures de prueba); sin globs. Disponible desde la 1.21.0 |
| `gate` | `"maturity"` \| `"effective"` | `"maturity"` | Qué puntaje usa `--min-level` |
| `extends` | `string[]` | `[]` | Presets con nombre a aplicar (ver abajo) |
| `rules` | `Record<checkId, severity>` | `{}` | Override de severidad por check, aplicado después de cada preset en `extends` |
| `reportOnly` | boolean | `false` | Con `true`, un nivel por debajo de `--min-level` se reporta pero no hace fallar la ejecución. Ver [repositorios solo de reporte](./measure-and-improve#report-only) |

Precedencia: **flags de CLI → inputs de Action → archivo de configuración → valores predeterminados**. `scan.includePaths`, `extends` y `rules` se configuran en el archivo; usa `--config <path>` para indicar un `.harness-score.json` que los defina. GitHub Action lee el mismo archivo.

`scan.includePaths` acepta rutas exactas relativas a la raíz del repositorio, con separadores `/`. Una ruta puede señalar un archivo o directorio; los directorios seleccionados incluyen sus descendientes recursivamente. No se permiten rutas absolutas, `..` ni patrones glob. Las rutas inexistentes se ignoran. Las exclusiones predeterminadas siguen vigentes fuera de las rutas seleccionadas, y la lista efectiva aparece en los informes y se compara con las baselines.

`scan.exclude` oculta rutas exactas (un archivo o un directorio completo) a todos los checks, con las mismas reglas de ruta que `scan.includePaths`; una ruta no puede estar en ambas listas. Úsalo para fixtures y muestras vendorizadas que contienen archivos de harness que no son tuyos. _Disponible desde la 1.21.0._ Excluir es visible, nunca silencioso: cuando se define, todo informe lista las rutas excluidas y los checks cuyo resultado cambiaron (`scan.exclude.changedChecks` en JSON, por ejemplo `CTX-07 (pass → fail)`), o dice que ningún resultado cambió. Las rutas excluidas también cuentan como una configuración de scan distinta de un baseline. Los checks de credenciales (`HYG-03`, `HYG-04`, `HYG-06`, `HYG-08`) siempre miran todas las rutas, así que una exclusión nunca oculta un secreto filtrado.

### Personalización por equipo: `extends` y `rules` {#team-customization}

El vocabulario está tomado directamente de ESLint, porque es un vocabulario que la mayoría de equipos ya conoce:

- **`rules`** sobrescribe la severidad de un check específico por ID: `"HYG-05": "off"`. La severidad es `"off"`, `"warn"` o `"error"`. `"error"` es el default implícito de todo check. `"off"` remueve el check **del numerador y del denominador** de la puntuación de su dimensión (se excluye estructuralmente, nunca cuenta como fallo). `"warn"` puntúa el check exactamente como `"error"`, así que puntuaciones y niveles siguen siendo comparables entre repositorios, y solo lo marca como aviso: los informes, SARIF y Code Quality lo etiquetan como advertencia. Un check exigido por la política en `warn` sigue contando. _`"warn"` está disponible desde la 1.21.0; las versiones anteriores lo rechazan._
- **`extends`** aplica un preset con nombre, curado por los maintainers — un paquete versionado y revisado vía PR de overrides de `rules`, no una excepción libre por repositorio. Esto preserva la misma gobernanza que ya protege el catálogo de checks: proponer un preset nuevo pasa por revisión (ver [CONTRIBUTING.md](https://github.com/paladini/harness-score/blob/main/CONTRIBUTING.md#proposing-a-preset)), no es un opt-out local silencioso. Los presets en `extends` se aplican en el orden del array, y cualquier entrada explícita en `rules` siempre prevalece sobre un preset.

Todo check excluido por `extends`/`rules` siempre se divulga — en la salida de terminal (línea `Preset: ...`), en el reporte Markdown (línea `**Preset:**` y estado `➖` en la tabla de checks) y en el campo `preset` del `--json` — nunca escondido silenciosamente detrás de un flag.

Una excepción, a propósito: `HYG-03`, `HYG-04` y `HYG-06` — los checks que detectan credenciales activamente filtradas o expuestas — nunca pueden ponerse en `"off"`, ni vía `rules` ni vía preset. Todo lo demás en este formato de config se apoya en divulgación y revisión de PR para mantener la integridad; estos tres son el único punto que no es negociable.

#### Presets nativos

| Preset | Efecto | Por qué |
|---|---|---|
| `no-hooks` {#preset-no-hooks} | Pone `HKS-01`–`HKS-05` (toda la dimensión Hooks & Guardrails, 14 de 108 puntos) en `"off"` | Para entornos donde ejecutar scripts de hook local está prohibido por política — dev containers bloqueados, orgs reguladas, runners compartidos sin permiso de instalar hooks. El guardrail en esos casos se aplica solo vía CI. |

Excluir una dimensión entera tiene una consecuencia honesta que vale la pena saber de antemano: como **L4 · Self-correcting** está *definido* por hooks de guardrail en runtime (ver el [Modelo de madurez](./maturity-model)), un repositorio bajo `no-hooks` nunca alcanza L4 — el nivel queda **capped** (limitado), no "reprobado". `report.level.capped` es `true` y `report.level.capReason` explica el motivo; el resto de dimensiones mantiene su puntuación intacta. Esto es el escáner siendo honesto sobre lo que "self-correcting" significa, no una penalización por excluir hooks.

## Flags de CLI (configuración del scan)

El descubrimiento de maturity del repositorio no tiene límite de profundidad
en producción. Incluye archivos tracked, untracked e ignored después de omitir
directorios conocidos de dependencias y artefactos generados.
`file-count-limit` representa un fusible de emergencia de 1.000.000 de archivos
para el repositorio; los overlays limitados de user y extra roots aún pueden
reportar `depth-limit`. Una ruta descubierta que no puede inspeccionarse cuando
un check la solicita reporta `unreadable-path`; los contenidos de más de 512 KiB
omitidos intencionalmente no reportan ese motivo. Los symlinks internos se siguen
y deduplican; un destino fuera de la raíz reporta `outside-root-symlink` y no se
recorre ni se lee.

| Flag | Significado |
|---|---|
| `--config <file>` | Cargar config desde ruta específica |
| `--scope user` | Habilitar scope user (separados por coma: `user`, `system`) |
| `--gate maturity\|effective` | Puntaje usado para `--min-level` |
| `--min-level <0-4>` | Exit 1 cuando el puntaje gated completo está bajo el nivel; un snapshot seleccionado por el gate incompleto retorna exit 2 |
| `--enforce-min-level` | Aplica `--min-level` aunque la configuración defina `reportOnly` |
| `--json` | Reporte completo incluyendo `scopes`, `gate`, `effective` y `verdicts` |
| `--references` | También verifica las referencias a archivos, directorios, globs y anclas escritas en `AGENTS.md`, reglas, skills y specs. Informativo: nunca cambia el puntaje, el nivel ni el exit code. Reglas: [`REFERENCE-CHECK.md`](https://github.com/paladini/harness-score/blob/main/packages/cli/REFERENCE-CHECK.md) |
| `--conflicts` | También compara `AGENTS.md`, `CLAUDE.md`, las instrucciones de Copilot y las reglas siempre activas entre sí y con lo que declara el repositorio (lockfile, `packageManager`, `.nvmrc`, `.tool-versions`, `go.mod`, `engines`, `requires-python`, `.editorconfig`), e informa contradicciones: gestor de paquetes, indentación, versión de runtime y comandos de test/lint/build etiquetados, cada una con archivo y línea. Los `AGENTS.md`/`CLAUDE.md` de subdirectorios se comparan solo en el gestor de paquetes. También lista rutas y scripts npm citados en esos archivos que el repositorio no tiene (los 5 primeros por archivo) y copias casi iguales de archivos de instrucciones que difieren en el contenido. Informativo: nunca cambia el puntaje, el nivel ni el exit code Un archivo que dice no usar nunca un gestor de paquetes contradice a otro que lo usa; las afirmaciones condicionales o de un solo directorio ("en Windows", "en el paquete web/") no se comparan con las incondicionales; las importaciones `@path` de Claude cuentan como parte del archivo que importa. Un comando etiquetado de una tarea (`Test: yarn test`) también se compara con el gestor de paquetes que usan los workflows de CI del repositorio para esa tarea. |
| `--verify` | Opt-in: EJECUTA de verdad los comandos de test, lint y tipos detectados y envía eventos de muestra a los hooks del repositorio, e informa si funcionan. Ejecuta código del repositorio, así que úsalo solo en repositorios de confianza. Lista todos los comandos antes y pide confirmación (`--yes` fuera de una terminal interactiva). Un solo repositorio; nunca forma parte del modo equipo, de `/try/` ni de un análisis normal. Informativo: nunca cambia la puntuación, el nivel ni el código de salida. Disponible desde la 1.20.0. |
| `--yes` | Confirma `--verify` sin preguntar. Disponible desde la 1.20.0. |
| `--verify-timeout <s>` | Segundos que cada proceso de `--verify` puede ejecutarse antes de detenerse (por defecto 120). Disponible desde la 1.20.0. |
| `--verify-strict` | Con `--verify`: sale con código 1 cuando la verificación encuentra un comando o hook que falla o agota el tiempo, o un hook de bloqueo que bloquea todo o deja pasar una llamada de riesgo (hallazgos con severidad `error`). Las herramientas ausentes solo avisan. Sin él, la verificación nunca cambia el código de salida. Disponible desde la 1.21.0. |
| `--packages` | También puntúa cada paquete de workspace declarado por el repositorio (workspaces npm/yarn/pnpm, Lerna, Rush, Nx, Cargo, Go, Gradle, Maven, Bazel, uv, soluciones .NET, Dart, umbrellas Elixir). Adicional a la puntuación del repositorio, que nunca cambia. Ver [Puntuación por paquete](#puntuacion-por-paquete) |

### Verificar hooks y tests (`--verify`) {#verify}

Un análisis normal solo comprueba que los comandos de test y los hooks están *configurados*. `--verify` (disponible desde la 1.20.0) los ejecuta e informa si funcionan: los comandos de test, lint y tipos detectados y cada hook de comando en `.claude/settings.json`, `.codex/hooks.json` (`.codex/config.toml` from 2.0.0) y `.cursor/hooks.json` (y `.gemini/settings.json` y `.github/hooks/*.json`, ambos desde la 1.22.0, y `.kiro/hooks/*.json`, desde la 2.0.0), con un evento de muestra inofensivo. En un hook de bloqueo también envía, como texto dentro del evento, las llamadas de riesgo que el propio hook menciona (`rm -rf`, `git push --force`, `.env`…) y comprueba que las bloquea. harness-score nunca ejecuta esos comandos.

**Ejecuta código del repositorio**: úsalo solo en repositorios de confianza. Nunca forma parte de un análisis normal, del modo equipo ni de `/try/`, lista todo antes y pide confirmación, y cada proceso se detiene (con sus hijos) tras `--verify-timeout` segundos. Las variables de entorno con tokens o credenciales no se pasan, pero no hay sandbox: los archivos de tu directorio personal siguen siendo legibles por ese código.

Los resultados dependen de la máquina. Aparecen en la sección `verify` como hallazgos con ids estables (`verify-command-failed`, `verify-gate-misses-risky-call`…), una `severity` y un `fix` listo para pegar, y nunca cambian la puntuación, el nivel ni el código de salida. Añade `--verify-strict` para que un error de verificación haga fallar el comando (código 1), por ejemplo en CI. Las herramientas ausentes solo avisan.

## Inputs de GitHub Action

| Input | Default | Significado |
|---|---|---|
| `include-user-harness` | `false` | Pasa `--scope user` |
| `include-system-harness` | `false` | Pasa `--scope system` |
| `gate` | `maturity` | Pasa `--gate` |
| `config` | `''` | Pasa `--config` cuando está definido |
| `min-level` | `0` | Falla cuando el puntaje gated está bajo el nivel |
| `enforce-min-level` | `false` | Pasa `--enforce-min-level` cuando es `true` |
| `verify` | `false` | Ejecuta `--verify` (ejecuta código del repositorio; se omite en forks y eventos no confiables). Disponible desde la 1.21.0 |
| `verify-strict` | `false` | Con `verify`: falla el paso cuando la verificación encuentra un error (`--verify-strict`) |
| `verify-timeout` | `120` | Con `verify`: segundos que cada comando o hook puede ejecutarse |

Outputs: `level`, `level-name`, `percent` (maturity); `effective-level`, `effective-percent`. `enforced` es `false` cuando `reportOnly` está en vigor y `true` en los demás casos.
La Action publica outputs, badge y reporte de maturity solo cuando maturity está completo, y outputs de effective solo cuando effective está completo. Si solo effective está incompleto, `gate: maturity` puede pasar con una advertencia; `gate: effective` retorna exit 2. Maturity incompleto no publica outputs de maturity, badge, reporte o comentario en la PR.

## Campos JSON del reporte (estables)

| Campo | Descripción |
|---|---|
| `root` | Raíz absoluta del scan |
| `scopes.maturity` | Siempre `["repo"]` |
| `scopes.effective` | ej.: `["repo"]`, `["repo","user"]` |
| `gate` | `"maturity"` o `"effective"` |
| `enforcement` | Opcional; aparece solo cuando la configuración define `reportOnly: true`. `{ enforced, reason }`, donde `reason` es `"report-only"` o `"report-only-overridden"`. Si no aparece, el mínimo se exige. Los reportes de equipo lo incluyen en cada elemento de `repos[]` |
| `resolvedRoots` | Lista opcional de `{ scope, absPath }` para overlays |
| `level`, `score`, `dimensions`, `checks` | Snapshot de **maturity** |
| `effective` | Misma forma: `{ level, score, dimensions, checks, detectedHarnesses }` |
| `detectedHarnesses` | Herramientas vistas en el **repo** (informativo) |
| `verdicts.maturity`, `verdicts.effective` | Estado de completitud y motivos deterministas de cada snapshot: `complete` o `incomplete` |
| `verdicts.*.reasons[]` | `file-count-limit`, `depth-limit`, `unreadable-directory`, `unreadable-path` o `outside-root-symlink`, con `path` y `limit` opcionales |
| `truncated` | Alias de compatibilidad; `true` cuando el snapshot de maturity o effective está incompleto por cualquier motivo |
| `preset` | `{ extends, rules, resolved }` — personalización de equipo efectivamente aplicada; `resolved` solo lista checks cuya severidad difiere del default |
| `level.capped`, `level.capReason` | `capped` es `true` cuando un requisito bloqueante del siguiente nivel nunca puede cumplirse bajo la config actual (ej.: dimensión excluida por preset); `capReason` explica el motivo |
| `dimensions[].applicable` | `false` cuando ningún check de esa dimensión entra en la puntuación: todo check está en `"off"` y/o `checks[].applicable` es `false` |
| `checks[].applicable` | `false` cuando el check no aplica a este repositorio (HYG-05 con `license` de código cerrado, HYG-08 sin config MCP). Excluido del numerador y del denominador. El default es `true`. Omitido en reportes antiguos, lo que significa aplicable |
| `checks[].severity` | `"off"` \| `"warn"` \| `"error"` — la severidad resuelta que este scan usó para ese check |
| `checks[].warnings` | Diagnósticos opcionales y no fatales `{ code, message, source? }`; terminal y Markdown los muestran sin cambiar puntos |
| `references` | Opcional; aparece solo con `--references`, como última clave. Cada elemento de `references.occurrences[]` tiene uno de cinco estados (`consistent`, `inconsistent`, `not-evaluable`, `not-supported`, `ambiguous`), con la regla y la evidencia. Nunca afecta `level`, `score` ni `checks` |
| `conflicts` | Opcional; aparece solo con `--conflicts`. `conflicts.findings[]` lista cada contradicción con su `kind` y dos `sides` (`file`, `line`, `column`, `text`, `value`). Nunca afecta `level`, `score` ni `checks` |
| `verify` | Opcional; aparece solo con `--verify`. `verify.results[]` tiene una entrada por comando o hook (`status`: `pass`, `fail`, `unavailable`, `timeout`), `verify.plan` lista lo ejecutado y `verify.changedByRun` las rutas que cambió la ejecución. Depende de la máquina; nunca afecta `level`, `score` ni `checks` |
| `packages` | Opcional; solo con `--packages`. `packages.packages[]` tiene una entrada por paquete (`path`, `name`, `source`, `level`, `score`, `dimensions`, `checks[]` con `origin` `package` o `inherited` en las comprobaciones superadas, `failedChecks`). Nunca afecta a `level`, `score` ni `checks` de nivel superior |

`references.npmScripts` compara menciones literales de `npm run <script>` en código de instrucciones raíz con el `package.json` raíz. Los ejemplos claramente marcados y los comandos en bloques de código sin una instrucción directa para ejecutarlos no son evaluables. Los destinos dinámicos, las opciones, los argumentos y los operadores de shell también se informan como no evaluables. El informe no determina si el comando funciona ni qué directorio corresponde. Consulta la especificación de referencias para más detalles.

`level`, `score`, dimensiones y checks siguen presentes para diagnóstico, pero son provisionales cuando su veredicto es `incomplete`. Terminal y Markdown identifican el snapshot no disponible. El badge siempre representa maturity y usa `incomplete`, nunca L0-L4, cuando maturity está incompleto. Los reportes antiguos sin `verdicts` se consideran completos cuando `truncated` es `false` e incompletos cuando es `true`.

`--diff` compara campos de **maturity** por defecto (top-level `level` / `score` / `checks`) y rechaza un baseline o resultado actual con maturity incompleto. Effective incompleto no bloquea un diff de maturity. Un check que pasa de aplicable a no aplicable (o al revés) es un delta propio (`became-applicable` / `became-not-applicable`), separado de newly passing o newly failing.

## Puntuación por paquete

::: warning Disponible desde la 1.19.0
`--packages` y la sección JSON `packages` llegan en la 1.19.0.
:::

En un monorepo, la puntuación del repositorio oculta qué app carece de pruebas, contexto o guardrails. `--packages` añade una puntuación por paquete junto a ella, en la terminal, en `--json`, `--md` y en los informes de equipo (`--repos` muestra los paquetes más débiles de cada repositorio).

**Qué paquetes.** Solo los declarados por una definición real de workspace en la raíz: workspaces de `package.json` (npm, Yarn, Turborepo), `pnpm-workspace.yaml`, `lerna.json`, `rush.json`, archivos `project.json` de Nx, miembros de `[workspace]` en `Cargo.toml`, `go.work`, `settings.gradle(.kts)`, `<modules>` de Maven, archivos `BUILD` de Bazel en los dos primeros niveles, `[tool.uv.workspace]`, proyectos de `.sln`, workspaces de `melos.yaml` o `pubspec.yaml` y apps de umbrellas Elixir. El nombre de la carpeta por sí solo no basta. Cada archivo pertenece al paquete más profundo que lo contiene.

**Qué hereda un paquete.** Un paquete se puntúa por sus propios archivos más lo que hereda de la raíz del repositorio: archivos directamente en la raíz (`AGENTS.md`, `CLAUDE.md`, configuración de linter y pruebas, el manifiesto raíz) y todo lo que hay bajo carpetas ocultas de la raíz (`.github`, `.claude`, `.cursor`, `.husky`, ...). Un archivo del paquete gana al de la raíz con el mismo nombre. Otros paquetes y carpetas de código de la raíz no se heredan. Cada comprobación superada en `--json` indica si la evidencia está en el `package` o es `inherited` de la raíz.

**El crédito heredado nunca parece del paquete.** Cada paquete muestra la puntuación solo con sus archivos junto a la combinada (`ownScore`, `ownLevel` e `inheritedPoints` en `--json`). Un paquete sin ningún archivo de código propio se marca `noOwnCode`, se imprime como "hereda todo" y queda fuera del promedio y del recuento de niveles (`withoutOwnCode` los cuenta).

**Qué no cambia.** La puntuación, el nivel, las comprobaciones y el código de salida del repositorio son los mismos con o sin `--packages`; las puntuaciones por paquete nunca alimentan `--min-level`.
