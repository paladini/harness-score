# Medir y mejorar

Todo en esta guía condensa en un comando:

```bash
npx harness-score
```

El escáner recorre tu repositorio (solo filesystem — sin LLM, sin red, sin
telemetría), corre 36 checks deterministas en cualquier herramienta de IA y reporta
un nivel de madurez con los gaps exactos al siguiente:

```
  harness-score v1.0.0  /work/my-app

  Maturity: L2 · Guided   Score: 66/108 (61%)
  Detected: Cursor / Grok Build, Claude Code

  Context & Guides     ████████████████░░░░  80%
  Skills & Commands    █████████████░░░░░░░  67%
  Hooks & Guardrails   ░░░░░░░░░░░░░░░░░░░░   0%
  ...

  To reach L3: sensors ≥ 60%; ci ≥ 50%
```

> **Multi-herramienta:** El escáner reconoce artefactos de harness de Cursor, Claude Code,
> Windsurf, Cline, Continue y otras herramientas vía semántica OR — si configuras
> cualquiera, Harness Score lo cuenta. Más en [Soporte multi-harness](./multi-harness).

## Instalación

```bash
npx harness-score                                       # no install
npm install -g harness-score                            # global binary
npm install --save-dev harness-score                    # pinned devDependency
```

También espejado en [GitHub Packages](https://github.com/paladini/harness-score/pkgs/npm/harness-score)
(`@paladini/harness-score`) y [JSR](https://jsr.io/@paladini/harness-score)
para proyectos Deno/Bun.

## Usándolo como biblioteca

La CLI es un wrapper fino sobre API programática totalmente tipada — útil
para dashboard custom, bot o herramienta que quiere el `Report` crudo
en lugar de parsear salida de terminal:

```ts
import { score } from 'harness-score';

const report = score('/path/to/repo');
console.log(report.level.name, report.score.percent, report.dimensions);
// With global scopes: score(path, { scopeFlags: ['user'] })
console.log(report.effective.level.index);
```

`Report`, `Check`, `CheckResult`, `DimensionScore`, `LevelInfo`, `ScoreSnapshot` y toda
forma shipan como declaraciones TypeScript — resueltas vía campo `"types"`
explícito, para editores y `tsc` sin config extra. Bloques de nivel inferior
también se exportan, para lo que `score()` no cubre directamente:

```ts
import { score, computeDiff, renderMarkdown } from 'harness-score';

const report = score('/path/to/repo');
const markdown = renderMarkdown(report);          // same renderer the CLI's --md uses
```

## Configuración del scan {#scan-configuration}

Por defecto el escáner mide **solo la madurez del repositorio** — el harness
que viaja con el código y se reproduce en CI. Opcionalmente incluye
árboles de harness a nivel usuario o compartidos para un puntaje **effective**
(lo que el agente probablemente ve en el laptop de un desarrollador).

```json
{
  "scopes": { "user": false, "system": false },
  "extraRoots": [{ "id": "team-shared", "path": "../shared-harness" }],
  "gate": "maturity"
}
```

Guárdalo como `.harness-score.json` en la raíz del scan, o pasa `--config <file>`.
Referencia completa: [Métricas y códigos — configuración](./metrics-and-codes#configuration-file-harness-scorejson).

```bash
harness-score --scope user              # repo + ~/.cursor, ~/.claude, …
harness-score --scope user,system
harness-score --gate effective --min-level 2   # gate on effective score
```

El reporte de terminal muestra **Maturity** (repo) y **Effective** (cuando
difieren). CI debe mantener `gate: maturity` salvo que corras intencionalmente en
runners self-hosted con harness de usuario poblado.

## Referencia CLI

```bash
harness-score [path]              # human report (default: current directory)
harness-score --json              # full report as JSON
harness-score --md report.md      # markdown report (use "-" for stdout)
harness-score --sarif harness.sarif   # SARIF 2.1.0 for Code Scanning; findings sit on AGENTS.md (or CLAUDE.md, README.md…) line 1
harness-score --html report.html  # una página HTML autocontenida: se abre sin conexión, sin scripts, fácil de compartir. Disponible desde la 1.19.0 para un repositorio (modo equipo: 1.17.0)
harness-score --junit junit.xml       # JUnit XML for the CI test-report tab (available from 1.18.0)
harness-score --codequality gl-code-quality-report.json   # GitLab Code Quality widget (available from 1.18.0)
harness-score --badge badge.svg   # SVG pill: harness + detected level (L0–L4)
harness-score --min-level 3       # exit 1 if below L3 — the CI gate (uses gate mode)
harness-score --diff base.json    # compare maturity against a previous --json report
harness-score --config .harness-score.json
harness-score --scope user        # include user-level harness in effective score
harness-score --gate maturity     # or effective — which score --min-level uses
harness-score --repos ~/work      # modo equipo: cada repositorio Git dentro de ~/work
```

### Escanear varios repositorios {#team-mode}

Pasa varias rutas, o `--repos <dir>` para escanear cada repositorio Git
directamente dentro de una carpeta. Cada repositorio se escanea exactamente
como en una ejecución única; la salida añade un resumen de todo el equipo: la
distribución de niveles, la puntuación media, qué herramientas están
configuradas dónde y los checks que más fallan entre los repositorios (las
correcciones de mayor alcance).

```bash
harness-score --repos ~/work                  # cada repo Git en ~/work
harness-score ./api ./web ./mobile            # lista explícita
harness-score --repos ~/work --md equipo.md   # informe del equipo en markdown
harness-score --repos ~/work --json           # JSON agregado
harness-score --repos ~/work --min-level 2    # sale con 1 si algún repo está por debajo de L2
harness-score --repos ~/work --diff mes-pasado.json   # qué cambió desde una ejecución guardada
```

Cada repositorio conserva su propio `.harness-score.json`, donde también puede
declararse [solo de reporte](#report-only). `--badge` describe un solo
repositorio y no está disponible en modo equipo. Un escaneo incompleto aparece en
la lista, queda fuera del resumen y la ejecución sale con 2.

Para ver cómo evolucionó el equipo, guarda una ejecución con
`--json > mes-pasado.json` y después pásala a `--diff`. El informe indica qué
repositorios mejoraron o retrocedieron (con los checks que ahora fallan o se
corrigieron), cómo cambió la distribución de niveles y qué correcciones alcanzan
ahora a más o menos repositorios. Los repositorios se emparejan por nombre de
carpeta; los añadidos o eliminados se listan. Si las dos ejecuciones usaron
versiones distintas de `harness-score`, el informe avisa de que parte del cambio
puede venir del modelo de puntuación y no de tus repositorios.


**Guarda un historial.** Con `--history <dir>`, cada ejecución guarda
`<dir>/AAAA-MM-DD.json` (archivos simples que son tuyos; una segunda ejecución el
mismo día reemplaza el archivo de ese día). La siguiente ejecución se compara con
el snapshot anterior más reciente, así que un job semanal en CI te da "qué cambió
desde la semana pasada" sin ninguna opción extra. Versiona la carpeta o guárdala
como artefacto de CI. Los snapshots contienen rutas de repositorios; piénsalo antes de versionarlos en un repositorio público. Un snapshot ilegible o no comparable (corrupto, de una versión antigua o medido con otro gate) se omite con un aviso y la ejecución igualmente guarda el snapshot de hoy.

**Agrupa repositorios por equipo.** `--teams equipos.json` lee
`{"teams": {"Pagos": ["api", "ledger"], "Web": ["site", "app"]}}` (nombres de
carpeta) y añade promedio, nivel más bajo y distribución de niveles por equipo.
Los repositorios que no aparecen en ningún equipo van a "Unassigned"; un nombre
que no se escaneó se señala. La lista de equipos también puede escribirse como `[{"name": "Pagos", "repos": ["api"]}]` cuando importa el orden exacto (un objeto JSON siempre lista primero los nombres numéricos como `2024`).

**Una página para compartir.** `--html informe.html` escribe una sola página
autocontenida: distribución de niveles, equipos, qué cambió desde la referencia,
las correcciones que ayudan a más repositorios y, con `--history`, la puntuación
media a lo largo del tiempo. No tiene scripts y no carga nada de internet, así que
puedes enviarla por correo, adjuntarla a un ticket o abrirla sin conexión.

```bash
harness-score --repos ~/work --teams equipos.json --history ./harness-history --html informe.html
```

### Escanear una organización completa de GitHub {#org-mode}

::: warning Disponible desde la 2.0.0
`--org`, `--include-archived`, `--include-forks`, `--org-cache` y `--org-concurrency` llegan en la 2.0.0.
:::

`harness-score --org acme` puntúa todos los repositorios de una organización (o
usuario) de GitHub sin clonar nada e imprime el mismo informe de equipo que
`--repos`: distribución de niveles, puntuación media y las correcciones de mayor
alcance. `--json`, `--md`, `--html`, `--teams`, `--history`, `--diff` y
`--min-level` funcionan, y las puntuaciones coinciden con un escaneo local del mismo commit.

```bash
export GITHUB_TOKEN=...                       # o: gh auth login
harness-score --org acme                      # repositorios públicos y privados que el token ve
harness-score --org acme --html informe.html --history ./harness-history
harness-score --org acme --org-cache ./.org-cache   # reanudable: una ejecución interrumpida continúa donde quedó
```

**Este es el único lugar donde el escáner usa la red**, y solo cuando pasas
`--org`; cualquier otra ejecución sigue sin conexión y el código de red ni siquiera se carga.
El token se envía únicamente a `api.github.com` y `raw.githubusercontent.com`, y
el escáner lee la lista de repositorios, cada árbol de archivos y solo los
archivos que las comprobaciones necesitan. El token sale de `GITHUB_TOKEN`,
`GH_TOKEN` o de un `gh auth login` existente; nunca se acepta como argumento, se
imprime ni se guarda. Sin token solo hay acceso a repositorios públicos, con el límite de 60 solicitudes por hora de GitHub.

- **Qué repositorios.** Los archivados y los forks se omiten; usa
  `--include-archived` o `--include-forks` para puntuarlos. Los repositorios vacíos también se omiten.
- **Límites de tasa.** Las esperas cortas se hacen solas. Cuando GitHub pide una
  espera larga, la ejecución se detiene, lista lo que no se escaneó y sale con
  código 2; con `--org-cache <dir>` (un JSON por repositorio, indexado por commit),
  repetir el mismo comando continúa desde ahí. Los commits sin cambios salen de la caché.
- **Organizaciones grandes.** `--org-concurrency <n>` (por defecto 4, máximo 16)
  fija cuántos repositorios se puntúan en paralelo. Un repositorio demasiado
  grande para que GitHub lo liste de una vez, o que exija leer más de 1.500
  archivos, se informa como no escaneado (púntualo en local) y la ejecución sale con código 2.
- **Límites.** `--config`, `--scope`, `--references` y `--conflicts` leen archivos
  locales y no están disponibles con `--org`; se respeta el `.harness-score.json`
  de cada repositorio y nunca se leen archivos de harness a nivel de usuario.
- **Una ejecución parcial lo dice.** Si falta algún repositorio seleccionado, `--org --json`
  imprime un documento `org-report` con `scanComplete` y `coverage` (con `scanComplete`, `failed`, `notScanned` y los
  repositorios omitidos con su motivo) y los informes de terminal, Markdown y HTML
  empiezan con "INCOMPLETE: N of M repositories", para que un informe parcial no pase por completo.
- **La caché guarda datos privados.** `--org-cache` almacena el informe de cada
  repositorio (rutas y líneas de evidencia, también de repositorios privados) en
  archivos solo del propietario, nunca el token. Mantenla fuera de cualquier
  repositorio que subas. Una entrada solo se reutiliza para el mismo commit, la
  misma versión del escáner y las mismas opciones. Sin caché, cada repositorio
  cuesta de dos a tres solicitudes (60 por hora sin token). Borra la carpeta (`rm -r <dir>`) cuando ya no la necesites.
- **Configuración por repositorio.** Se respeta el `.harness-score.json` de cada
  repositorio (incluido `reportOnly`), como en un escaneo local.
- **Informes a lo largo del tiempo.** `--html`, `--history` y `--diff` funcionan como en el modo equipo. Una ejecución que dejó repositorios fuera no guarda instantánea (la siguiente comparación los daría por eliminados), y su diff incluye `scanComplete: false` y `coverage`. `--org-group-by topics` agrupa por temas de GitHub; usa `--teams <archivo>` para tu propia agrupación (no ambos).

### Seguir puntuación en el tiempo {#diff-mode}

`--diff <file>` compara el scan actual contra reporte baseline guardado de
ejecución `--json` anterior — deltas de nivel y puntuación, movimiento por
dimensión y exactamente qué checks cambiaron:

```bash
harness-score --json > baseline.json   # save today's report
# ...later, after changes...
harness-score --diff baseline.json     # see what moved
```

```
  Compared to baseline:
    Level: L2 · Guided → L3 · Sensing (+1)
    Score: 61/108 (56%) → 84/108 (78%) (+22pp)
    Sensors & Feedback   20% → 90% (+70pp)
    Newly passing: SNS-01, SNS-02, SNS-04, CI-01, CI-02
```

`--diff` funciona con `--json` (agrega `current`/`baseline`/`diff` al
payload) y `--md` (agrega sección "Compared to baseline") — es lo que la
GitHub Action usa para comentar "puntuación subió de L2 a L3" en PRs.

## Generar los archivos que faltan {#init}

```bash
npx harness-score init            # vista previa: archivos, evidencia, nivel antes y después
npx harness-score init --write    # crea los archivos que aún no existen
npx harness-score init --force    # también sobrescribe archivos existentes (explícito, nunca por defecto)
```

`init` va del score a la corrección. Lee hechos del repositorio (scripts y lockfile de `package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, targets del `Makefile`, configs de linter, directorios de primer nivel, nombres de workflows de CI) y escribe un `AGENTS.md` con los comandos reales y un `.claude/settings.json` con una regla deny para force push (si existe `.git`), una regla deny para leer `.env` (si existen) y un hook de feedback que ejecuta el formateador o linter detectado tras cada edición.

Si el repositorio ya tiene un `CLAUDE.md`, `.claude/CLAUDE.md` o `GEMINI.md`, `init` no escribe un segundo conjunto de instrucciones: escribe un `AGENTS.md` que solo apunta a ese archivo, de modo que las herramientas que leen `AGENTS.md` encuentran el mismo texto y las instrucciones tienen una sola fuente. La puntuación juzga un puntero por el archivo al que apunta.

Para las herramientas que el repositorio ya usa, `init` escribe el archivo de esa herramienta: `.cursor/hooks.json` con un hook de feedback de lint cuando existe `.cursor/` o `.cursorrules`, y `.codex/rules/default.rules` con una regla `forbidden` para force push cuando existe `.codex/`. Claude Code es el valor por defecto cuando no se ve ninguna herramienta. Los gates de Cursor requieren un script, así que no se inventa ninguno.

Gemini CLI (`GEMINI.md` o `.gemini/`) recibe `.gemini/settings.json` con un hook de lint en `AfterTool`, y GitHub Copilot (`.github/copilot-instructions.md` o `.github/hooks/`) recibe `.github/hooks/lint-after-edit.json` con un hook de lint en `postToolUse`. Solo un linter rápido (eslint, ruff, rubocop, composer lint) se ejecuta tras cada edición; los que dependen de compilar, como clippy o golangci-lint, quedan en la checklist de `AGENTS.md`. Kiro aún no se escribe porque su formato de hooks no está confirmado.

Es determinista (sin LLM, sin red) y conservador: un archivo sin nada real que decir no se genera, las secciones sin hechos detectados se omiten en vez de rellenarse, y la vista previa muestra el score antes y después, calculado sobre los archivos que se escribirían. Lo que no se puede leer del repositorio (arquitectura, reglas innegociables, reglas con alcance, skills) se lista como pendiente para una persona. Un archivo existente nunca se sobrescribe sin `--force`, y los enlaces simbólicos nunca se siguen al escribir. Para escanear un directorio llamado `init`, usa `./init`.

## El plugin Cursor {#the-cursor-plugin}

Instala **Harness Score** desde [su directorio de plugin en este repo](https://github.com/paladini/harness-score/tree/main/plugins/cursor)
(listado Cursor Marketplace enviado y pendiente de revisión — este enlace
moverá allí cuando esté live) y obtienes:

- **`/harness-audit`** — corre el escáner en el workspace abierto y hace que el
  agente presente el reporte con las principales remediaciones.
- **La skill `harness-engineering`** — cuando dices "arréglalo" o
  "mejora mi harness", el agente sabe escribir los artefactos faltantes
  siguiendo las recetas de esta guía.

El análisis en sí es siempre la CLI determinista; el modelo solo presenta
resultados y aplica correcciones que pidas.

## El gate de CI {#ci-gate}

Los harnesses regresan en silencio — alguien borra `hooks.json` en una limpieza,
una rule se pudre. Traba tu nivel en CI:

```yaml
- name: Harness gate
  run: npx -y harness-score --min-level 3
```

O usa la action empaquetada, que también emite el badge:

```yaml
- uses: paladini/harness-score@v1
  with:
    min-level: '3'
    badge: 'harness-badge.svg'
```

### Repositorios solo de reporte {#report-only}

Un repositorio heredado puede estar por debajo del mínimo que exiges a los
servicios nuevos. Para mantenerlo en el reporte sin hacer fallar el CI, decláralo
en el `.harness-score.json` del propio repositorio:

```json
{ "reportOnly": true }
```

El repositorio se sigue escaneando, puntuando, listando y contando en los promedios
del equipo. Solo cambia una cosa: un nivel por debajo de `--min-level` ya no hace
fallar la ejecución por su causa. Los reportes de terminal, Markdown y JSON y el
resumen del job de la Action indican que el mínimo no se exigió y por qué.

Con un mínimo de L2, un repositorio heredado en L0 con `reportOnly` y un servicio nuevo:

| Escaneo | Servicio nuevo en L1 | Servicio nuevo en L2 |
|---|---|---|
| Escaneo de equipo | exit 1, solo el servicio figura como fallido | exit 0 |
| Escaneo de equipo con `--enforce-min-level` | exit 1, figuran ambos | exit 1, figura el heredado |
| Solo el repositorio heredado | exit 0 | exit 0 |
| Solo el servicio nuevo | exit 1 | exit 0 |

Una configuración inválida, un error de uso o un escaneo incompleto en el gate siguen saliendo con 2.

```yaml
# Escaneo de equipo: los heredados se listan y a los servicios nuevos se les exige L2
- run: npx -y harness-score@1.17.0 --repos ./checkouts --min-level 2 --md team.md

# O en cada repositorio, con la Action
- uses: paladini/harness-score@v1
  with:
    min-level: '2'
    # enforce-min-level: 'true'   # ignora reportOnly
```

**Quién decide.** Primero `--enforce-min-level` (input `enforce-min-level` de la
Action), después el archivo indicado con `--config` y por último el archivo del
propio repositorio. Un `--config` explícito reemplaza por completo el archivo del
repositorio: si no incluye `reportOnly`, el mínimo se exige a todos los
repositorios escaneados; si lo incluye, a ninguno.

**Gobernanza.** Quien pueda modificar `.harness-score.json` puede eximir al
repositorio, incluso en el mismo pull request que se está verificando. Exige
revisión de ese archivo (por ejemplo, con `CODEOWNERS`) o usa
`--enforce-min-level` en un workflow que el pull request no pueda editar.

**Orden de adopción.** `reportOnly` requiere harness-score 1.17.0 o posterior. Las
versiones anteriores rechazan las claves desconocidas y salen con 2. Por eso,
actualiza primero todas las versiones fijadas de la CLI y de la Action que escanean
el repositorio y solo después haz commit de la clave. Una Action antigua que ejecuta
una CLI más nueva mediante `version` ignora la declaración y sigue exigiendo el
mínimo. `enforce-min-level: 'true'` también requiere 1.17.0 o posterior.

### Política de la empresa y excepciones {#policies-and-waivers}

_Disponible desde la 1.20.0._ Las versiones anteriores rechazan `policy`, `waivers` y `--policy` por desconocidos.

Una empresa puede fijar su propio listón y registrar excepciones justificadas, sin tocar la puntuación. Son dos piezas.

**Una política compartida** es un archivo JSON local que reutilizan muchos repositorios:

```json
{
  "name": "Acme engineering baseline",
  "require": ["CTX-01", "HKS-03", "CI-02"],
  "minLevel": 2,
  "maxWaiverDays": 90,
  "noWaiver": ["HKS-03"],
  "allowRepoWaivers": false,
  "approvedWaivers": []
}
```

Aplícala con `--policy ../policies/acme.json`. Un repositorio también puede nombrar una en su `.harness-score.json` con `"policy": "policies/acme.json"`, pero esa ruta debe quedar dentro del repositorio (se rechazan los enlaces simbólicos que salen de él), porque el archivo lo controla quien edita el repositorio. El archivo se lee solo del disco: harness-score nunca lo descarga, nunca ejecuta código de un repositorio escaneado (salvo que pases `--verify`) y nunca imprime el contenido de un archivo de política en un error.

**Las excepciones (`waivers`)** viven en el `.harness-score.json` del repositorio. Cada una exige un check, un motivo, un responsable y una fecha de vencimiento:

```json
{
  "waivers": [
    {
      "check": "HKS-03",
      "reason": "Vendor sandbox blocks hooks until the migration ends",
      "owner": "platform-team",
      "expires": "2027-03-31"
    }
  ]
}
```

Qué hace cada parte:

- `require` lista los checks que deben pasar en todo repositorio. Un check requerido que falla es una violación de la política y la ejecución termina con código 1.
- Una excepción perdona un check requerido que falla hasta la fecha `expires`, inclusive. Pasado ese día la violación vuelve, así las excepciones no se eternizan.
- `maxWaiverDays` rechaza excepciones que vencen demasiado lejos. `noWaiver` lista checks que nadie puede exceptuar. `HYG-03`, `HYG-04` y `HYG-06` (credenciales filtradas) nunca pueden exceptuarse.
- Apagar (`off`) un check requerido en `rules` es una violación, no una exención.
- `minLevel` es el nivel que el repositorio debe alcanzar de verdad.
- `allowRepoWaivers: false` hace que la política ignore las excepciones escritas en la configuración del propio repositorio (aparecen como `rejected`). Solo cuentan las `approvedWaivers` de la política (mismos campos que una excepción, aplicadas a todo repositorio que use la política). Úsalo cuando las excepciones deban aprobarlas la empresa y no el equipo comprobado.
- `noExclude: true` hace que cualquier repositorio que defina `scan.exclude` viole la política. Sin ello, un check exigido que falla y solo pasa porque `scan.exclude` oculta la evidencia es una violación `required-excluded` (disponible desde la 1.21.0).

**La puntuación nunca cambia.** Una excepción solo cambia el veredicto de la política. Puntos, porcentaje, nivel, dimensiones y cada resultado de check quedan exactamente como se midieron, así que dos repositorios siguen siendo comparables. Todo informe (terminal, Markdown y JSON) lista cada excepción con responsable, vencimiento, motivo y estado (`active`, `expired`, `unused` o `rejected`) en el bloque `policy`. Las excepciones que ya no perdonan nada aparecen como `unused` para que se eliminen.

**El resultado depende del día.** El vencimiento se juzga con la fecha de hoy (UTC) y el informe la registra en `policy.asOf`. Para obtener la misma respuesta cualquier día, en pruebas o para ver qué vence el mes próximo, usa `--as-of 2027-04-01`. Nada más en harness-score lee el reloj.

```bash
harness-score --policy ../policies/acme.json --min-level 2
harness-score --policy ../policies/acme.json --as-of 2027-04-01   # qué vence antes de abril
```

En modo equipo (`--repos`), cada repositorio se juzga con sus propias excepciones y cada violación se lista en stderr con la ruta del repositorio.

**Gobernanza.** Quien pueda editar `.harness-score.json` puede añadir una excepción, también en el pull request que se está comprobando. Toda excepción activa que viene del repositorio se imprime en stderr como "waiver granted by repo config", pero eso no es aprobación: los revisores deben aprobar las ediciones de este archivo, idealmente con `CODEOWNERS` en `.harness-score.json`. Para quitar la decisión al repositorio, pasa `--policy` desde un workflow que el pull request no pueda editar, con `"allowRepoWaivers": false`. `reportOnly` relaja solo `--min-level`; las violaciones de la política siguen haciendo fallar la ejecución.

En `--json`, el bloque `policy` (documentado en el [contrato JSON](/reference/json-contract)) lista cada excepción y cada violación como un finding con `id` estable (como `required-failing:HKS-01`), `severity`, `message`, un `fix` listo para pegar y un `docsUrl`. Es la única sección opcional que cambia el código de salida, y `policy.asOf` es la única fecha de un informe: el día con que se juzgó el vencimiento, no una marca de tiempo.

## Muestra tu madurez {#show-your-maturity}

Harness Score entrega **dos formatos SVG con marca** en el mismo lenguaje visual
de las barras de progreso del escáner — sin shields.io, sin servicio pago, sin red
al renderizar:

| Formato | Archivos | Muestra | Mejor para |
|---|---|---|---|
| **Badge** | `harness-badge.svg` o `badge-l0.svg` … `badge-l4.svg` | `harness` · `L4` | Fila README (píldora 112×20) |
| **Share card** | `card-l0.svg` … `card-l4.svg` | Banner completo con nombre de nivel | Posts sociales, hero del repo (860×240) |

El badge muestra **solo el nivel** (`L0`–`L4`). Nombres de nivel
(Unharnessed, Guided, …) viven en share cards y en la salida del escáner.

La píldora se ve idéntica si CI regenera o fijas archivo estático —
solo cambia el cableado.

### Badge — auto-actualizando (recomendado)

`harness-score --badge` escribe SVG para el nivel que detecta el escáner.
Configúralo en CI una vez; la imagen en README se actualiza conforme mejora el harness.

```yaml
# .github/workflows/harness.yml
name: Harness Score
on: { push: { branches: [main] } }
permissions: { contents: write }
jobs:
  harness:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: paladini/harness-score@v1
        with: { badge: 'harness-badge.svg' }
      - uses: JamesIves/github-pages-deploy-action@v4
        with: { branch: badges, folder: ., clean: false }
```

Referencia el archivo publicado desde tu README — recetas copy-paste completas en
[Snippets de embed](#embed-snippets):

```md
<img alt="Harness Score" src="https://raw.githubusercontent.com/<you>/<repo>/badges/harness-badge.svg" height="20">
```

Set `height="20"` on the `<img>` so the pill lines up with npm/CI shields in
the same row (112×20 SVG; level only — score percent stays in the CLI report).

Dogfood example (this guide's live badge on GitHub Pages):

<div class="hs-visual">
  <p class="hs-visual-label">Badge (this repo)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" src="/harness-badge.svg" alt="Harness Score" height="20">
  </div>
</div>

The matching share card for the detected level is published as
`harness-card.svg` (currently L4 for this repository):

<img class="hs-share-card" src="/harness-card.svg" alt="Harness Score L4 · Self-correcting">

### Badge — pin a level

Same pill, static file — pick `badge-l0.svg` … `badge-l4.svg` if you do not
want CI to regenerate the image. See [Embed snippets](#embed-snippets) for
Markdown, HTML, iframe, JSX, and more.

### Share card

For a hero image or social post, use the banner card — it includes the level
name (`Unharnessed`, `Guided`, …):

| Level | Badge | Share card |
|---|---|---|
| L0 · Unharnessed | [badge-l0.svg](https://paladini.github.io/harness-score/maturity/badge-l0.svg) | [card-l0.svg](https://paladini.github.io/harness-score/maturity/card-l0.svg) |
| L1 · Documented | [badge-l1.svg](https://paladini.github.io/harness-score/maturity/badge-l1.svg) | [card-l1.svg](https://paladini.github.io/harness-score/maturity/card-l1.svg) |
| L2 · Guided | [badge-l2.svg](https://paladini.github.io/harness-score/maturity/badge-l2.svg) | [card-l2.svg](https://paladini.github.io/harness-score/maturity/card-l2.svg) |
| L3 · Sensing | [badge-l3.svg](https://paladini.github.io/harness-score/maturity/badge-l3.svg) | [card-l3.svg](https://paladini.github.io/harness-score/maturity/card-l3.svg) |
| L4 · Self-correcting | [badge-l4.svg](https://paladini.github.io/harness-score/maturity/badge-l4.svg) | [card-l4.svg](https://paladini.github.io/harness-score/maturity/card-l4.svg) |

<div class="hs-visual">
  <p class="hs-visual-label">All badge levels (112×20)</p>
  <div class="hs-badge-row">
    <img class="hs-badge" alt="L0" src="/maturity/badge-l0.svg" height="20">
    <img class="hs-badge" alt="L1" src="/maturity/badge-l1.svg" height="20">
    <img class="hs-badge" alt="L2" src="/maturity/badge-l2.svg" height="20">
    <img class="hs-badge" alt="L3" src="/maturity/badge-l3.svg" height="20">
    <img class="hs-badge" alt="L4" src="/maturity/badge-l4.svg" height="20">
  </div>
</div>

<div class="hs-visual">
  <p class="hs-visual-label">Share card example (860×240)</p>
  <img class="hs-share-card" alt="L4 · Self-correcting" src="/maturity/card-l4.svg">
  <p class="hs-visual-detail">Descarga cualquier nivel de la tabla — las cards incluyen el nombre del nivel.</p>
</div>

## Snippets de embed {#embed-snippets}

Recetas copy-paste para compartir. Reemplaza placeholders:

| Placeholder | Badge auto-actualizando | Badge fijo (nivel `{N}`) | Share card |
|---|---|---|---|
| `{BADGE_URL}` | `https://raw.githubusercontent.com/{owner}/{repo}/badges/harness-badge.svg` | `https://paladini.github.io/harness-score/maturity/badge-l{N}.svg` | — |
| `{CARD_URL}` | — | — | `https://paladini.github.io/harness-score/maturity/card-l{N}.svg` |
| `{LINK}` | Tu repo o `https://paladini.github.io/harness-score/` | Igual | Igual |

`{N}` es `0`–`4`. Badge live de este repo (sin CI en tu fork):
`https://raw.githubusercontent.com/paladini/harness-score/main/docs/public/harness-badge.svg`

**Tamaño del badge:** 112×20 — siempre define `height="20"` (o `height={20}`) para
que la píldora alinee con badges shields.io en la misma fila.

### Badge — Markdown

Image only (GitHub, GitLab, dev.to — use HTML if plain `![]()` stretches):

```md
<img alt="Harness Score L4" src="{BADGE_URL}" height="20">
```

Linked (clickable):

```md
[![Harness Score L4]({BADGE_URL})]({LINK})
```

Reference-style:

```md
[![Harness Score][hs-badge]][hs-link]

[hs-badge]: {BADGE_URL}
[hs-link]: {LINK}
```

### Badge — HTML

```html
<img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
```

Linked:

```html
<a href="{LINK}">
  <img alt="Harness Score L4" src="{BADGE_URL}" height="20" width="112">
</a>
```

### Badge — iframe

For CMS or wikis that only allow iframes (not `<img>`):

```html
<iframe
  src="{BADGE_URL}"
  title="Harness Score L4"
  width="112"
  height="20"
  style="border:0;overflow:hidden"
></iframe>
```

### Badge — SVG object / embed

```html
<object data="{BADGE_URL}" type="image/svg+xml" width="112" height="20">
  <a href="{BADGE_URL}">Harness Score L4</a>
</object>
```

```html
<embed src="{BADGE_URL}" type="image/svg+xml" width="112" height="20" />
```

### Badge — JSX / React

```jsx
<a href="{LINK}">
  <img
    alt="Harness Score L4"
    src="{BADGE_URL}"
    height={20}
    width={112}
    style={{ verticalAlign: 'middle' }}
  />
</a>
```

### Badge — AsciiDoc

```asciidoc
image:{BADGE_URL}[Harness Score L4,link={LINK},height=20]
```

### Badge — BBCode (forums)

```text
[url={LINK}][img]{BADGE_URL}[/img][/url]
```

### Badge — direct URL

Paste in chat, Notion image block, Slack, Discord, or any tool that accepts a
raw image URL:

```text
{BADGE_URL}
```

### Share card — Markdown / HTML

Banner for README hero, blog posts, or social previews (`{N}` = `0`–`4`):

```md
[![Harness Score L4 · Self-correcting]({CARD_URL})]({LINK})
```

```html
<a href="{LINK}">
  <img
    alt="Harness Score L4 · Self-correcting"
    src="{CARD_URL}"
    width="560"
    style="max-width:100%;height:auto;border-radius:8px"
  />
</a>
```

### Share card — iframe

```html
<iframe
  src="{CARD_URL}"
  title="Harness Score L4 · Self-correcting"
  width="560"
  height="157"
  style="border:0;max-width:100%"
></iframe>
```

### Share card — direct URL

```text
{CARD_URL}
```

### Worked example (pinned L3 badge)

```md
<a href="https://paladini.github.io/harness-score/">
  <img alt="Harness Score L3" src="https://paladini.github.io/harness-score/maturity/badge-l3.svg" height="20">
</a>
```

```html
<iframe
  src="https://paladini.github.io/harness-score/maturity/badge-l3.svg"
  title="Harness Score L3"
  width="112"
  height="20"
  style="border:0"
></iframe>
```

> **shields.io fan?** Your Action can also write a small JSON file and point a
> [shields endpoint](https://shields.io/badges/endpoint-badge) at it
> (`{ "schemaVersion": 1, "label": "harness", "message": "L3", "color": "brightgreen" }`).
> The brand SVGs above are self-contained and need no third party.

## Catálogo de checks {#the-check-catalog}

Cada check que corre el escáner, con receta de remediación. Los IDs de check son
estables; la CLI enlaza cada fallo a su entrada aquí.

### Context & Guides (20 pt)

#### CTX-01 · Agent context file present — 4 pts {#ctx-01}
A project guide exists: root `AGENTS.md`, `AGENT.md`, `AGENTS.local.md`, `CLAUDE.md`, or `GEMINI.md`, or Claude
Code instructions at `.claude/CLAUDE.md` or `.claude/AGENTS.md` (session-start
memory — not scoped rules), or JetBrains Junie's legacy `.junie/guidelines.md`. Junie's `.junie/AGENTS.md` counts as a nested
`AGENTS.md` rule (CTX-03..06), as it did before Junie was a supported tool.
**Corrección:** create `AGENTS.md` answering: what is this project, how do I build
and test it, what conventions hold, what must I never touch. Recipe in
[capítulo 3](./guides-feedforward#writing-an-agents-md-that-works).

#### CTX-02 · Context file is substantive — 3 pts {#ctx-02}
≥20 meaningful lines and ≥2 headings — a stub scores nothing.
Only real Markdown headings count: `#` headings and setext headings (a line
underlined with `===` or `---`). A `#` line inside a code block, an HTML
comment or frontmatter does not.
**Corrección:** cover layout, build & test commands, conventions, and no-go zones.
Commands over descriptions; point to rules instead of pasting them.

#### CTX-03 · Scoped rules in use — 4 pts {#ctx-03}
At least one scoped rule file for any supported tool (e.g. `.cursor/rules/*.mdc`,
`.windsurf/rules/*.md`, `.clinerules/*.md`, `.cline/rules/*.md`, `.devin/rules/*.md`, `.continue/rules/*.md`,
`.github/copilot-instructions.md`, `.github/instructions/*.instructions.md`, `.rules`, `.agents/rules/*`, `.claude/rules/**/*.md`, `.junie/rules/*.md`, `.kilo/rules/*.md`, `.kiro/steering/*.md`, `.grok/rules/*.md`).
Nested context files in code subdirectories (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`
below the root, but not `.claude/CLAUDE.md` or `.claude/AGENTS.md`) also count —
they are directory-scoped rules in tools like Claude Code and Codex.
**Corrección:** start with one short always-on rule holding your non-negotiables,
then add path-scoped rules per area (or nested context files per subtree).

#### CTX-04 · Rules have valid frontmatter — 3 pts {#ctx-04}
Every rule declares activation metadata (`description`, `globs`/`trigger`/`paths`/`applyTo`, or `alwaysApply`).
Rules a tool auto-loads without metadata — `.continue/rules/*`, `.cline/rules/*`, `.clinerules/*`, `.rules`, `.github/copilot-instructions.md`, `.junie/rules/*`, `.kilo/rules/*`, `.kiro/steering/*`, `.grok/rules/*`, `.claude/rules/*`
(optional `paths` only), and nested context files — pass by construction.
**Corrección:** add the frontmatter block; without it the agent can't decide when the
rule applies.

#### CTX-05 · Rules are scoped — 2 pts {#ctx-05}
Not every rule is blanket always-on. Nested context files count as scoped —
they apply only to their subtree. Claude Code `.claude/rules/*.md` without
`paths` frontmatter is always-on; omit `paths` on only one rule, or scope
with `paths:`.
**Corrección:** scope rules to paths (`globs:`, `trigger:` glob, `paths:`, `applyTo:`, Kiro `inclusion: fileMatch`)
so they load only when relevant — every always-on rule taxes every request's context.

#### CTX-06 · No bloated rules — 2 pts {#ctx-06}
No single rule exceeds 500 lines.
**Corrección:** split by concern, or move procedural content into a skill.

#### CTX-07 · README present — 1 pt {#ctx-07}
**Corrección:** add a README.md; it's the first orientation document for humans and
a fallback for agents.

#### CTX-08 · No legacy .cursorrules — 1 pt {#ctx-08}
The deprecated single-file format is absent (or modern scoped rules also exist).
**Corrección:** migrate `.cursorrules` content into scoped rules for your tool.

### Skills & Commands (17 pts)

#### SKL-01 · At least one skill — 4 pts {#skl-01}
A `SKILL.md` under `.cursor/skills/<name>/`, `.claude/skills/<name>/`, `.commandcode/skills/**/`, `.agents/skills/<name>/`, `.cline/skills/<name>/`, `.clinerules/skills/<name>/`, `.devin/skills/<name>/`, `.junie/skills/<name>/`, `.kilo/skills/<name>/`, `.kiro/skills/<name>/`, `.grok/skills/<name>/`, `.gemini/skills/<name>/`, `.github/skills/<name>/`, `.opencode/skills/<name>/`, or — when the scan root is a Claude Code or Cursor plugin repository — under default plugin `skills/<name>/` (manifest at `.claude-plugin/plugin.json` or `.cursor-plugin/plugin.json` at the scan root).
**Corrección:** package your most repeated procedure (deploy, release, migration)
as a skill — [capítulo 3](./guides-feedforward#skills-the-procedural-layer).

#### SKL-02 · Skills declare name and description — 3 pts {#skl-02}
Frontmatter with `name:` and `description:` on every skill.
**Corrección:** the agent decides whether to load a skill from these two fields
alone; without them the skill is invisible.

#### SKL-03 · Explicit workflows/commands defined — 3 pts {#skl-03}
Command or workflow files (`.cursor/commands/`, `.windsurf/workflows/`,
`.claude/commands/`, `.commandcode/commands/**/*.md`, `.continue/prompts/`, `.zed/commands/`, `.agents/workflows/`, `.github/prompts/`, `.opencode/commands/`, `.devin/workflows/`, `.cline/workflows/`, `.clinerules/workflows/`, `.gemini/commands/`, `.junie/commands/`, `.kilo/commands/`, `.kiro/workflows/`, or plugin `commands/` at the scan root).
**Corrección:** encode workflows you trigger deliberately (`/review`, `/release`)
as command/workflow files.

#### SKL-04 · Skill descriptions are trigger-worthy — 2 pts {#skl-04}
Descriptions ≥40 characters.
**Corrección:** write descriptions as trigger conditions — "Use when the user asks
to deploy or release; covers tagging, pipeline, rollback, smoke tests."

#### AGT-01 · Custom subagent defined — 3 pts {#agt-01}
A delegable subagent file under `.cursor/agents/`, `.claude/agents/`, `.opencode/agents/`, `.devin/agents/`, `.codex/agents/*.toml`, `.gemini/agents/`, `.junie/agents/`, `.kilo/agents/`, `.kiro/agents/`, or plugin `agents/` at the scan root. Copilot custom agents identify the tool but are not counted as subagents.
**Corrección:** package a purpose-built subagent for a job the primary agent should
delegate (planning, review, release) — see
[Subagents](./cursor-harness-surface#subagents-purpose-built-delegates)
en el capítulo 2.

#### AGT-02 · Subagents declare name and description — 2 pts {#agt-02}
`name` and `description` on every subagent definition: frontmatter in Markdown agents, top-level keys in Codex `.codex/agents/*.toml` agents.
**Corrección:** the parent agent decides whether to delegate from these two fields
alone; without them the subagent is never invoked.

### Hooks & Guardrails (14 pts)

Los artefactos del harness se reconocen tanto desde la raíz del repositorio por su ruta canónica
como cuando el propio directorio de la herramienta es la raíz del scan. Por ejemplo, al escanear
`.claude`, las rutas físicas `settings.json`, `hooks/`, `skills/` y `agents/` se reconocen como
sus equivalentes `.claude/...`; al escanear `.devin`, también se reconocen `hooks.v1.json`,
`config.json` (clave `hooks`), `hooks/` y `skills/`. Escanear la raíz de un repositorio plugin
(`.claude-plugin/plugin.json` o `.cursor-plugin/plugin.json` en la raíz del scan) reconoce
`skills/`, `commands/`, `agents/` y `hooks/hooks.json` default como equivalentes canónicos de la
herramienta. Los manifiestos plugin anidados en otras rutas no activan este alias. Las raíces genéricas con otro nombre no reciben este tratamiento.
La evidencia siempre usa la ruta física que se leyó.

**Antigravity, Cline y OpenCode.** El `.agents/hooks.json` de Antigravity es un mapa de hooks
con nombre; se suman los eventos de cada hook habilitado, `PreToolUse` cuenta como gate (HKS-03) y
`PostToolUse` o `Stop` como feedback (HKS-04). Los hooks con `"enabled": false` no registran nada.
Los hooks de Cline son un script por evento en `.cline/hooks/` o `.clinerules/hooks/`, con el nombre
del evento (`PreToolUse`, o `PreToolUse.ps1` en Windows); `PreToolUse` es gate, `PostToolUse` o
`TaskComplete` es feedback, y los demás archivos de la carpeta se ignoran. No se verifica el bit de
ejecución. Los plugins de OpenCode en `.opencode/plugins/*.{ts,js}` son código: identifican OpenCode,
pero no cuentan para esta dimensión.

#### HKS-01 · Hooks configuration present and valid JSON — 4 pts {#hks-01}
`.cursor/hooks.json`, `.claude/settings.json` (clave `hooks`), `.github/hooks/*.json`, `.gemini/settings.json` (clave `hooks`), `.agents/hooks.json` (Antigravity), `.kiro/hooks/*.json`, `.cline/hooks/<Event>` / `.clinerules/hooks/<Event>`, `.codex/hooks.json` o `[[hooks.*]]` inline en `.codex/config.toml`, plugin `hooks/hooks.json` en la raíz del
scan, `.devin/hooks.v1.json` (mapa
standalone de eventos) o `.devin/config.json` (clave `hooks`) existe y se parsea como JSON. Cuando existen varias configuraciones,
gana una válida y no vacía; la profundidad de la raíz nativa, la cobertura de gate y feedback (un gate cuenta más que feedback), que los scripts de hooks existan,
la cantidad de eventos y la ruta léxica son los desempates deterministas. `.devin/config.local.json` (gitignored) no se escanea.
**Corrección:** crea la configuración de hooks y amplíala con las recetas del
[capítulo 5](./guardrails-and-safety#gate-hooks).

#### HKS-02 · Hook events and handlers are structurally valid — 2 pts {#hks-02}
El mapa de eventos no está vacío, cada evento contiene handlers válidos y están presentes los
metadatos obligatorios del proveedor, como `version` en Cursor. Los handlers de Claude Code pueden
usar `command`, `http`, `mcp_tool`, `prompt` o `agent`; cada tipo debe incluir sus campos
obligatorios. El catálogo incluye los 31 eventos documentados de Claude Code: `SessionStart`,
`Setup`, `InstructionsLoaded`, `UserPromptSubmit`, `UserPromptExpansion`, `MessageDisplay`,
`PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`,
`PermissionDenied`, `Notification`, `SubagentStart`, `SubagentStop`, `TaskCreated`,
`TaskCompleted`, `Stop`, `StopFailure`, `TeammateIdle`, `ConfigChange`, `CwdChanged`,
`DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`, `PreCompact`, `PostCompact`,
`SessionEnd`, `Elicitation` y `ElicitationResult`. El mapa standalone de Devin documenta
`PreToolUse`, `PostToolUse`, `PermissionRequest`, `UserPromptSubmit`, `Stop`, `PostCompaction`,
`SessionStart` y `SessionEnd` (no requiere campo `version`).
**Compatibilidad futura:** un evento desconocido pero estructuralmente válido conserva los puntos
y emite el warning `unknown-hook-event`. Los eventos vacíos o mal formados siguen reprobando.

#### HKS-03 · Risky operations are gated — 4 pts {#hks-03}
A gate hook registered (Cursor: `beforeShellExecution`, `beforeMCPExecution`,
`preToolUse`, or `beforeReadFile`; Claude Code, Codex o Devin: `PreToolUse` o `PermissionRequest`; Copilot: `preToolUse` o `permissionRequest`; Antigravity, Cline: `PreToolUse`; Gemini CLI: `BeforeTool`; Kiro: `PreToolUse` o `PermissionRequest`).
O un guardrail declarativo commiteado, que la herramienta aplica sin ejecutar código del repositorio: `.claude/settings.json` (`permissions.deny`, `permissions.ask` or `sandbox.enabled: true`), `.codex/rules/*.rules` (`prefix_rule` with `decision = "forbidden"` or `"prompt"`), `opencode.json(c)` (`ask`/`deny` permission rules, global or per agent), `.kiro/settings/sandbox.json` (`"enabled": true`). Las reglas guardadas fuera del repositorio (`permissions.yaml` de Kiro, reglas de usuario de Grok Build) no se leen.
**Corrección:** gate de deny de comandos destructivos del capítulo 5 — rules en prosa son
pedidos; gates son hechos.

#### HKS-04 · Feedback hook observes output — 2 pts {#hks-04}
A feedback hook registered (Cursor: `afterFileEdit`, `postToolUse`, …;
Claude Code/Codex: `PostToolUse`; Devin: `PostToolUse` o `Stop`; Copilot: `postToolUse`, `postToolUseFailure` o `agentStop`; Antigravity: `PostToolUse` o `Stop`; Cline: `PostToolUse` o `TaskComplete`; Gemini CLI: `AfterTool` o `AfterAgent`; Kiro: `PostToolUse`, `PostFileSave`, `Stop` o `SubagentStop`).
**Corrección:** format-and-lint on edit gives the agent instant feedback inside the
session.

#### HKS-05 · Hook scripts present — 2 pts {#hks-05}
El scanner comprueba las rutas locales del repositorio encontradas en ejecutables, comandos de shell y entradas de `args`.
No verifica si Git rastrea los archivos; los archivos no rastreados pueden pasar. Las rutas bajo
`node_modules/.bin` están exentas de la comprobación de existencia. Las rutas canónicas con prefijo del proyecto, como
`${CLAUDE_PROJECT_DIR}/.claude/hooks/check.js` y `${DEVIN_PROJECT_DIR}/.devin/hooks/check.py`,
también resuelven a rutas físicas de hooks bajo raíces nativas de scan. Los comandos Devin con la forma
`os.path.join(os.environ['DEVIN_PROJECT_DIR'], …)` se resuelven sin ejecutar Python. Los handlers válidos que no ejecutan
comandos pasan sin scripts locales aplicables.
Los prefijos de shell `NOMBRE=valor` y las opciones de salida reconocidas, como
`--output`, no se tratan como scripts de entrada.
**Corrección:** confirma cada script local referenciado; una sola ruta ausente reprueba HKS-05.

### Sensors & Feedback (20 pts)

#### SNS-01 · Test runner configured — 6 pts {#sns-01}
A real test script/config (vitest, jest, pytest, go test, cargo test, rspec/minitest, dotnet test,
`node --test` when a file loads `node:test`, phpunit.xml, pest.php, …) or a declared Composer test package
(`phpunit/phpunit`, `pestphp/pest`, …).
En proyectos Cargo con un `Cargo.toml` en la raíz, las funciones Rust marcadas con
`#[test]` en `src/**/*.rs` cuentan como evidencia estática de pruebas. Pueden estar
dentro de un módulo `#[cfg(test)`, pero `#[cfg(test)]` por sí solo no basta; los
atributos en comentarios o cadenas de texto no cuentan. Esto no garantiza que Cargo
descubra o ejecute una prueba.
En Gradle Kotlin DSL, el escáner reconoce declaraciones explícitas de JUnit o Kotlin Test en `build.gradle.kts`.
**Corrección:** wire up the runner with one obvious entry point and document it in
AGENTS.md — tests are how the agent verifies its own work.

#### SNS-02 · Linter configured — 5 pts {#sns-02}
eslint/biome, ruff, golangci-lint, rubocop, phpcs/rector, or equivalent.
También cuenta un plugin Checkstyle, ktlint o detekt aplicado en `build.gradle.kts`.
**Corrección:** every convention expressible as a lint rule stops needing prose.

#### SNS-03 · Type checking in place — 4 pts {#sns-03}
tsconfig (ideally `strict: true`), mypy/pyright/ty, phpstan/psalm, or a
statically typed language.
Un plugin aplicado de JVM o Android en un subproyecto de Gradle Kotlin también cuenta cuando `settings.gradle.kts` en la raíz incluye ese subproyecto mediante un `include(...)` literal.
**Corrección:** the type checker is the only sensor that reviews every agent edit
for free — [capítulo 4](./sensors-feedback#type-checking-the-free-sensor).

#### SNS-04 · Formatter configured — 3 pts {#sns-04}
prettier/biome/oxfmt, black/ruff-format, gofmt/rustfmt/dotnet format, rubocop, pint, or php-cs-fixer
(including `laravel/pint` in `composer.json` when no config file exists).
También cuenta el plugin Spotless aplicado en `build.gradle.kts`. Las comprobaciones de Gradle leen el proyecto raíz y los subproyectos declarados mediante `include(...)` literales, incluidos los directorios asignados mediante `projectDir = file("...")`. Las comprobaciones resuelven los alias `libs.plugins` y los alias de JUnit o Kotlin Test usados en `testImplementation(...)` a partir de `gradle/libs.versions.toml`.
**Corrección:** formatting noise in diffs hides real mistakes from review.

#### SNS-05 · Test files exist — 2 pts {#sns-05}
At least one actual test file in the tree.
**Corrección:** a configured runner with zero tests is a green light nobody earned.

### CI Feedback (14 pts)

#### CI-01 · CI pipeline configured — 4 pts {#ci-01}
También se detectan pipelines YAML de Buildkite a cualquier profundidad: `buildkite.yml`, `.buildkite/pipeline.yml` o `buildkite/pipeline.yml` (incluidas las variantes `.yaml`).

También se detectan a cualquier profundidad: GitLab CI (`.gitlab-ci.yml` y los archivos `include:` en `.gitlab-ci/`), Azure Pipelines (`azure-pipelines.yml`), CircleCI (`.circleci/config.yml`), Jenkins (`Jenkinsfile`), Bitbucket Pipelines, Semaphore (`.semaphore/*.yml`), AppVeyor, Cirrus CI (`.cirrus.yml`), Codefresh, Travis, Woodpecker/Drone y Cloud Build. CI-02 y CI-03 leen solo las claves de comandos de cada proveedor, así que un repo en cualquiera de ellos obtiene los mismos puntos de CI que uno en GitHub Actions.
Flujo de trabajo de GitHub Actions (o equivalente de GitLab/CircleCI/Jenkins),
incluida una configuración de Google Cloud Build en `cloudbuild/` o un `cloudbuild.yaml` en la raíz.
También cuentan los archivos de Gitea Actions (`.gitea/workflows/`), Travis CI, Woodpecker
y Drone (`.travis.yml`, `.woodpecker/*.yaml`, `.woodpecker.yaml`, `.drone.yml`).
La detección se basa en el filesystem y funciona a cualquier profundidad por
debajo de la raíz del scan. Por lo tanto, también cuentan los archivos de CI en
proyectos anidados de un workspace. No verifica si el proveedor realmente
ejecuta el archivo.
**Corrección:** add `.github/workflows/ci.yml` running your sensors on every push.

#### CI-02 · CI runs the tests — 4 pts {#ci-02}
Un comando de test en el archivo de CI, o alcanzado desde él: un script del package, un objetivo de make o un script de shell
(dos niveles), un build de Maven o Gradle que no omita los tests, o las actions de test de Julia y R.
**Corrección:** no agent-authored change should be mergeable without the suite
firing.

#### CI-03 · CI runs lint/typecheck — 3 pts {#ci-03}
**Corrección:** cheap computational sensors belong on every push — keep quality
left.

#### CI-04 · Pre-commit checks installed — 3 pts {#ci-04}
husky/lint-staged, `pre-commit`, `.githooks/pre-commit` o lefthook. También se detectan archivos de configuración de pre-commit en las rutas descubiertas.
**Corrección:** the earliest feedback a commit can get; catches what on-edit hooks
missed before it enters history.
Para un paquete Node.js en la raíz con un script `test`, el informe recomienda
conectarlo al hook si es suficientemente rápido y nombra el gestor de paquetes cuando puede identificarlo.
Para otras pilas mantiene la recomendación general.

### Hygiene & Safety (23 pts)

#### HYG-01 · .gitignore present — 2 pts {#hyg-01}
**Corrección:** agents commit what they see; make build output and local state
invisible.

#### HYG-02 · .gitignore covers env files — 3 pts {#hyg-02}
A `.env` pattern in .gitignore.
**Corrección:** add `.env` and `.env.*` (allow `!.env.example`) — the cheapest
guardrail in existence.

#### HYG-03 · No unprotected .env files — 4 pts {#hyg-03}
No real env files in the tree unless gitignored and not tracked by git
(templates are fine). A committed env file fails even when `.gitignore`
matches it, because ignore rules don't untrack files, and so does any env
file when the git index can't be read.
**Corrección:** move secrets out (`git rm --cached` committed env files); keep
`.env.example` documenting required variables.

#### HYG-04 · MCP config free of credentials — 4 pts {#hyg-04}
No credential signatures in MCP config (`.cursor/mcp.json`, `.mcp.json`, `.agents/mcp_config.json`, `.continue/mcpServers/`, `.vscode/mcp.json`, `opencode.json[c]`, `.codex/config.toml`, `.gemini/settings.json`, `.junie/mcp/mcp.json`, `kilo.jsonc`, `.kiro/settings/mcp.json`, `.grok/config.toml` o config MCP de Devin).
**Corrección:** use `${ENV_VAR}` interpolation — an inlined key in MCP config is a
secret published to every clone.

#### HYG-05 · License present — 2 pts {#hyg-05}
Archivo `LICENSE`, `LICENSE.md`, `LICENSE.txt` o `COPYING` en la raíz.
También cuentan variantes como `LICENSE-MIT`, `LICENCE` y `UNLICENSE`.
**No aplica** cuando ese archivo no existe y el `license` del `composer.json`
o `package.json` de la raíz es `proprietary` o `UNLICENSED` (declaración de
código cerrado). El check sale del numerador y del denominador.
`"private": true` y `publish = false` en Cargo no hacen esto. Un archivo
ausente junto a un SPDX como `MIT` sigue fallando.
**Corrección:** añade un LICENSE; requerido para uso open-source y marketplaces de plugins.

#### HYG-06 · No secrets in harness files — 2 pts {#hyg-06}
AGENTS.md, rules, and hooks config are clean of token signatures.
**Corrección:** these files are loaded into model context every session — a key
there is exfiltrated by design.

#### HYG-07 · Lockfile committed — 3 pts {#hyg-07}
package-lock.json, uv.lock, Cargo.lock, go.sum, pdm.lock, pylock.toml, or
equivalent. npm-shrinkwrap.json also counts, but npm v12 no longer reads it,
so it only locks installs on npm 11 and earlier.
**Corrección:** reproducible installs mean your sensors test the same dependency
tree everywhere.

#### HYG-08 · MCP config uses env interpolation for credentials — 3 pts {#hyg-08}
Cuando existe config MCP (`.cursor/mcp.json`, `.mcp.json`, `.agents/mcp_config.json`, Continue YAML, OpenCode JSONC o Codex TOML), es válida, y cualquier campo con forma de
credencial (token, key, secret, password…) referencia una variable de entorno
o un secreto en lugar de un literal. Vale la sintaxis documentada de cada
cliente: `${VAR}`, `${VAR:-}`, `${env:VAR}`, `${input:id}`, `{env:VAR}`, <code v-pre>${{ secrets.NAME }}</code>, y las claves
`*_env_var` y las tablas `env_http_headers` de Codex, que nombran una variable. El complemento positivo de HYG-04.
Un fallback no vacío como `${VAR:-valor}` falla, porque el fallback es un
literal commiteado en el repositorio.
**No aplica** cuando el repositorio no tiene config MCP. No usar MCP no es
una interpolación faltante, así que el check sale del numerador y del
denominador. Añadir una config después vuelve a hacer aplicable el check.
**Corrección:** referencia secretos como `"${VAR_NAME}"` y documenta las
variables requeridas en `.env.example`.

## Plan de mejora práctico

Partiendo de un repo de producto típico en L0, una sesión enfocada por nivel:

1. **→ L1 (una tarde).** Escribe `AGENTS.md` (CTX-01/02). Incluye comandos build/test
   aunque los sensores sean débiles — el agente los usará.
2. **→ L2 (un día).** Tres rules con alcance + una skill para el procedimiento más repetido
   (CTX-03…06, SKL-01/02). Corrige higiene: gitignore, env files,
   licencia (HYG-01…05).
3. **→ L3 (el trabajo real, si faltan sensores).** Test runner + linter +
   tipos strict + `ci.yml` corriendo los tres (SNS-*, CI-01…03). Si ya
   los tienes, este nivel es gratis.
4. **→ L4 (una mañana).** Los dos hooks del capítulo 5 — un gate, un
   formatter — commiteados con scripts (HKS-*), pre-commit (CI-04),
   luego `--min-level 4` en CI para que nunca regrese.
