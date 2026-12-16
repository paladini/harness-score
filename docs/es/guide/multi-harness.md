# Soporte multi-harness

Desde **v0.4.0**, Harness Score mide la madurez del harness de código con IA en varias herramientas, no solo en Cursor. Lee la config nativa de **11 herramientas**: Claude Code, Cursor / Grok Build, GitHub Copilot, Codex, Devin Local (incluidos los archivos legados de Windsurf), Cline, Continue, OpenCode, Antigravity, Kiro y Zed. Cualquier otra herramienta que lea archivos compartidos como `AGENTS.md` aprovecha las verificaciones agnósticas. El mismo modelo de 108 puntos vale para todas, pero la cobertura cambia por herramienta: la [matriz de soporte](#herramientas-soportadas) de abajo muestra lo que recibe cada una.

::: info Nombres de las herramientas a 2026-12-16
Cursor pasó a llamarse **Grok Build** el 2026-11-30, y su app de escritorio sigue leyendo `.cursor/`. Windsurf se convirtió en **Devin Desktop** el 2026-06-02 (el Cascade legado funcionó hasta el 2026-07-01), así que los archivos `.windsurf/` figuran como legado, junto a Devin Local.
:::

## Por qué importa multi-harness

El harness es agnóstico de herramienta. Un `AGENTS.md` bien escrito, un `.gitignore` que protege secretos, un pipeline CI que corre tests — funcionan igual para Cursor, Claude Code, Windsurf u otro agente. La infraestructura de harness que construyes una vez beneficia a *toda* herramienta de IA en el proyecto.

Harness Score lo hace explícito: mides una vez, cualquier herramienta se beneficia. No construyes harness Cursor y harness Claude Code por separado — construyes *un harness*, y cada herramienta compatible hereda las partes que entiende.

## Cómo funciona: semántica OR

El escáner usa **semántica OR** para artefactos específicos de herramienta. Cada check pregunta "¿alguna herramienta reconocida provee esto?" — no "¿Cursor lo provee?". Por ejemplo:

- `.cursor/rules/*.mdc` **o** `.windsurf/rules/*.md` **o** `.clinerules/*.md` **o** `.claude/rules/**/*.md` **o** `AGENTS.md` / `CLAUDE.md` anidados en subdirectorio de código → cuenta para **rules**
- `.cursor/hooks.json` **o** `.claude/settings.json` con sección `hooks` **o** `.devin/hooks.v1.json` **o** `.devin/config.json` con sección `hooks` → cuenta para **hooks**
- `.cursor/skills/<name>/SKILL.md` **o** `.claude/skills/<name>/SKILL.md` **o** `.devin/skills/<name>/SKILL.md` → cuenta para **skills**
- `.cursor/agents/*.md` **o** `.claude/agents/*.md` **o** `.opencode/agents/*.md` → cuenta para **subagents**
- `AGENTS.md` en raíz **o** `CLAUDE.md` **o** `GEMINI.md` **o** `.claude/CLAUDE.md` **o** `.claude/AGENTS.md` → cuenta para **guías de contexto**

No necesitas configurar todos — uno basta. Desde v0.5.0, agregar segunda herramienta nunca *baja* tu puntuación: cuando existen varias configs de hooks, gana la que tiene más eventos registrados.

## Herramientas soportadas

Harness Score reconoce estos artefactos (patrones exactos en el registry del escáner —
[`registry.ts`](https://github.com/paladini/harness-score/blob/main/packages/cli/src/harness/registry.ts)):

| Herramienta | Rules | Skills | Commands / workflows | Subagents | Hooks | MCP |
|---|---|---|---|---|---|---|
| **Cursor / Grok Build** | `.cursor/rules/*.mdc` | `.cursor/skills/*/SKILL.md` | `.cursor/commands/*.md` | `.cursor/agents/*.md` | `.cursor/hooks.json` | `.cursor/mcp.json` |
| **Grok Build (`.grok/`)** | `.grok/rules/*.md` (frontmatter ignorado, siempre activo) | `.grok/skills/*/SKILL.md` | — | — | `.grok/hooks/` (detectado, sin puntuar) | `[mcp_servers.*]` in `.grok/config.toml` |
| **Claude Code** | `.claude/rules/**/*.md`, `AGENTS.md` / `CLAUDE.md` anidados en dirs de código | `.claude/skills/*/SKILL.md` | `.claude/commands/*.md` | `.claude/agents/*.md` | `.claude/settings.json` (`hooks`) | `.mcp.json` |
| **Devin Local** | `.devin/rules/*.md`, `.devin/global_rules.md`, `AGENT*.md` anidados | `.devin/skills/*/SKILL.md` | `.devin/workflows/*.md` | `.devin/agents/*.md` o `<name>/AGENT.md` | `.devin/hooks.v1.json`, legacy `.devin/config.json` | `.devin/mcp_config.json` |
| **Windsurf / Cascade (legacy)** | `.windsurf/rules/*.md`, `.windsurf/global_rules.md`, `.windsurfrules` | — | `.windsurf/workflows/*.md` (Cascade) | — | — | — |
| **Cline** | `.clinerules/*.md`, `.cline/rules/*.md`, `.clinerules` legacy | `.cline/skills/*/SKILL.md` | — | — | — | — |
| **Continue** | `.continue/rules/*.md` | — | `.continue/prompts/*` | — | — | `.continue/mcpServers/*.{json,yaml,yml}` |
| **GitHub Copilot** | `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md` | `.github/skills/*/SKILL.md` | `.github/prompts/*.prompt.md` | Custom agents in `.github/agents/*.md` are detected, but not counted as delegable subagents | `.github/hooks/*.json` | `.vscode/mcp.json` |
| **Codex** | nested `AGENTS.md` | `.agents/skills/*/SKILL.md` | — | — | `.codex/hooks.json`, `[[hooks.*]]` in `.codex/config.toml` | `[mcp_servers.*]` in `.codex/config.toml` |
| **Gemini / Antigravity** | `.agents/rules/`, `.agent/rules/`, `.gemini/rules/`, `GEMINI.md` anidados | `.agents/skills/*/SKILL.md` | `.agents/workflows/`, `.agent/workflows/` | — | — | `.agents/mcp_config.json`, `.agent/mcp_config.json` |
| **OpenCode** | shared `AGENTS.md` instructions | `.opencode/skills/*/SKILL.md` and root `*.md` | `.opencode/commands/**/*.md` | `.opencode/agents/*.md` | — | `opencode.json[c]` |
| **Zed** | `.rules` (legacy); shared `AGENTS.md` | `.agents/skills/*/SKILL.md` | `.zed/commands/*.md` (existing format) | — | — | — |
| **Kiro** | `.kiro/steering/*.md` | `.kiro/skills/*/SKILL.md` | `.kiro/workflows/*.{json,yaml,yml}` | `.kiro/agents/*.{md,json}` | `.kiro/hooks/*.json` | `.kiro/settings/mcp.json` |

Las rutas de Kiro siguen la [referencia de configuración](https://kiro.dev/docs/configuration/) y la [guía de hooks](https://kiro.dev/docs/hooks/); `.kiro/specs/` y `.kiro/settings/sandbox.json` identifican a Kiro, pero no puntúan. Las rutas de Grok Build siguen su [referencia de settings](https://docs.grok.com/build/settings/reference.md) y las [project rules](https://docs.grok.com/build/features/project-rules.md); `.grok/hooks/`, `.grok/plugins/` y `.grok/sandbox.toml` identifican a Grok Build, pero no puntúan, porque el formato de hooks aún no está documentado.

Las rutas reflejan la documentación oficial actual. Consulta las referencias de
[personalización y hooks de Copilot](https://docs.github.com/en/copilot/reference/customization-cheat-sheet),
[comandos y skills de OpenCode](https://opencode.ai/docs/commands),
[reglas y skills de Cline](https://docs.cline.bot/customization/cline-rules),
[instrucciones y skills de Zed](https://zed.dev/docs/ai/instructions) y
[personalizaciones de Devin Local](https://docs.devin.ai/desktop/devin-local/customizations).
Los hooks TOML de Codex están en la [guía de hooks](https://learn.chatgpt.com/docs/hooks)
y la [referencia de configuración](https://learn.chatgpt.com/docs/config-file/config-advanced).
Las skills compartidas se detectan para cada consumidor documentado, pero se recopilan
y puntúan una sola vez. Los agentes personalizados de Copilot identifican la herramienta,
pero no cuentan como subagents delegables.

Cuando un archivo reconocido corresponde a una categoría puntuada, el check existente
lo usa como evidencia y puede conceder sus puntos. Esto puede elevar la nota; los IDs,
valores, dimensiones y umbrales no cambian. Los archivos globales solo contribuyen al
score effective cuando ese alcance está habilitado.

Se mantienen las rutas legacy de reglas y workflows de Windsurf/Cascade. Devin Local
es el agente actual de Devin Desktop y tiene su propio formato; los workflows legacy
de Cascade no se interpretan como workflows de Devin Local.

### Compatibilidad con el entorno Devbox

Harness Score admite repositorios que usan [Devbox](https://www.jetify.com/docs/devbox)
como entorno de desarrollo. Esta es compatibilidad del sistema de archivos, no
detección de un harness de IA: Devbox no aparece en `detectedHarnesses` y su
configuración no suma puntos de madurez.

Devbox crea un directorio `.devbox/` local al proyecto para el entorno aislado.
Puede contener estado generado, como `.devbox/virtenv/`, y el enlace simbólico
`.devbox/bin/devbox` que se usa dentro de un shell puro. Harness Score omite todo
`.devbox/`, incluidos los enlaces simbólicos, para que los archivos generados del
entorno no marquen el escaneo como incompleto. Consulta el
[FAQ de Devbox](https://www.jetify.com/docs/devbox/faq) y la
[implementación de Devbox](https://github.com/jetify-com/devbox/blob/main/internal/devbox/pure_shell.go)
para conocer las rutas upstream.

Mantén la configuración del proyecto en `devbox.json`, `devbox.lock` y `devbox.d/`
en la raíz del proyecto. Esas rutas siguen siendo visibles para el escaneo. Los
archivos dentro de `.devbox/` no se puntúan intencionadamente como artefactos de
harness.

Archivos de contexto en raíz (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) cuentan para toda herramienta.
Y los artefactos más importantes son **agnósticos de herramienta**: tests, CI, linters, type checkers, `.gitignore`, lockfiles y `SECURITY.md` puntúan igual sin importar la herramienta.

::: tip Columna escasa de una herramienta no es penalización
Windsurf no tiene sistema de hooks reconocido por el escáner — pero hooks son solo una dimensión de seis. Repo solo Windsurf con rules, sensores y CI fuertes aún sube a L3. L4 requiere gate hooks, lo que hoy significa `.cursor/hooks.json`, `settings.json` de Claude Code o `.devin/hooks.v1.json` / `.devin/config.json` junto a la herramienta principal.
:::

## Construyendo el harness una vez

Camino típico de upgrade para repo multi-herramienta:

1. **Empieza con una herramienta** (ej.: Cursor). Escribe `AGENTS.md`, agrega `.cursor/rules/`, configura sensores (tests, lint, tipos, CI).
2. **El equipo agrega segunda herramienta** (ej.: Claude Code). Artefactos compartidos — `AGENTS.md`, tests, CI, higiene — ya funcionan. Agrega piezas nativas solo donde el comportamiento difiere: `CLAUDE.md` anidados para guía por directorio, `.claude/settings.json` para hooks.
3. **El harness queda en un lugar.** Sensores, guardrails y guías son nivel repo — toda herramienta hereda automáticamente.
4. **Exige madurez, no herramientas.** CI corre `harness-score --min-level 3` y mantiene la misma barra para todas.

## Harness de proyecto vs usuario/global

La puntuación **maturity** cuenta solo archivos del repositorio — lo que el
equipo revisa en pull requests. La **effective** opcional incluye instalaciones
a nivel usuario con `--scope user` o `scopes.user` en
[`.harness-score.json`](./measure-and-improve#scan-configuration).

| Ubicación | Ejemplos | Cuenta en maturity | Cuenta en effective (si activo) |
|---|---|---|---|
| Repositorio | `.cursor/`, `AGENTS.md`, CI, tests | Sí | Sí |
| Home del usuario | `~/.cursor/…`, `~/.claude/…`, `~/.codeium/windsurf/…`, `~/Documents/Cline/Rules`, `~/.continue/…`, `~/.agents/…`, `~/.zed/…` | No | Sí |
| Checkout compartido | `extraRoots` hacia harness de equipo | No | Sí |

Rutas globales están **allowlisted** por herramienta — el escáner nunca recorre
todo `$HOME`. User Rules de Cursor solo en la UI del IDE no aparecen en ningún score.

### Cobertura user scope por herramienta {#user-scope-by-tool}

Con `--scope user`, rutas físicas se mapean a las mismas formas repo-relative
del registry para que los checks se comporten como archivos del repo.

| Herramienta | Rutas user-scope (ejemplos) | Notas |
|---|---|---|
| **Cursor / Grok Build** | `~/.cursor/{skills,commands,agents,rules}`, `~/.cursor/mcp.json` | User Rules solo en UI siguen invisibles |
| **Claude Code** | `~/.claude/{skills,commands,agents}`, `~/.claude/settings.json`, `~/.mcp.json`, user-scoped plugins from `~/.claude/plugins/installed_plugins.json` | User plugins count toward effective score only |
| **Windsurf / Cascade** | `~/.codeium/windsurf/memories/global_rules.md` → `.windsurf/rules/…`, `~/.windsurf/{rules,workflows}/`, `~/.codeium/windsurf/global_workflows/` | Rutas legacy de Cascade; sin aliases MCP/hooks no documentados |
| **Cline** | `~/Documents/Cline/Rules/*.md`, `~/.cline/rules/`, `~/.cline/skills/` | Fallback de reglas: `~/Cline/Rules` |
| **Continue** | `~/.continue/{rules,prompts,mcpServers}/` | Las reglas inline de `config.yaml` no se analizan (v1) |
| **Codex / Antigravity** | `~/.agents/{skills,rules,workflows}/`, `~/.agent/…`, `~/.gemini/rules/`, `~/.codex/{skills,hooks.json,config.toml}`, `~/.agents/AGENTS.md` | |
| **OpenCode** | `$XDG_CONFIG_HOME/opencode/{agents,commands,skills}/`, `opencode.json[c]` | |
| **Zed** | `~/.agents/skills/`, `~/.config/zed/AGENTS.md` o `%APPDATA%\Zed\AGENTS.md`, `~/.zed/commands/` | Instrucciones personales se mapean a la guía compartida |
| **Kiro** | `~/.kiro/{steering,skills,agents,workflows}/`, `~/.kiro/settings/mcp.json` | Steering, skills, agentes y workflows globales |
| **GitHub Copilot** | `~/.copilot/{skills,agents,hooks}/` | Se reconocen hooks personales; las instrucciones globales siguen gestionadas por UI/config |
| **Devin Local** | `$XDG_CONFIG_HOME/devin/{rules,skills,agents,workflows,AGENTS.md,hooks.v1.json,mcp_config.json}` | Archivos mapeados a equivalentes del proyecto para effective |

**GitHub Copilot** no tiene ruta global documentada en disco — mantén
instrucciones de equipo en el repositorio para paridad maturity/effective.

Tabla completa de scopes: [Métricas y códigos](./metrics-and-codes#scopes).

## Ejemplos prácticos

### Ejemplo 1: Repo Cursor-first agrega Claude Code

Tienes repo con setup Cursor fuerte:

```
.cursor/
  rules/
    best-practices.mdc
    architecture.mdc
  hooks.json
  skills/
    refactor/
      SKILL.md
AGENTS.md
```

El equipo quiere usar Claude Code junto a Cursor. Nada es obligatorio —
la puntuación ya cuenta todo lo anterior. Para dar a sesiones Claude Code la
misma guía que Cursor recibe de `.cursor/rules/`, agrega equivalentes nativos:

- **Guía por directorio**: coloca `CLAUDE.md` en subdirectorios donde tus
  rules `.mdc` tenían alcance (`CLAUDE.md` anidados cuentan como rules con
  alcance desde v0.5.0). Muchos equipos hacen el `CLAUDE.md` raíz apuntar en
  una línea a `AGENTS.md` — o symlink — para fuente única de verdad.
- **Hooks**: espeja tu gate hook en `.claude/settings.json` (ver Ejemplo 3).
- **Subagents**: `.claude/agents/reviewer.md` cuenta para el mismo check que
  `.cursor/agents/reviewer.md`.

De cualquier forma, Harness Score cuenta la config más fuerte — agregar segunda
herramienta solo mantiene o sube la puntuación, nunca la baja.

### Ejemplo 2: Greenfield, multi-herramienta desde el día uno

Proyecto nuevo que usará Cursor y Windsurf. Construye una vez:

1. Escribe `AGENTS.md` en raíz.
2. Crea `.cursor/rules/` con convenciones de arquitectura y nomenclatura.
3. Espeja rules que Windsurf necesita en `.windsurf/rules/` (markdown
   simple, sin frontmatter `.mdc`).
4. Escribe tests, configura CI, agrega linter.
5. Corre `npx harness-score` → L2 o más. Ambas herramientas igualmente soportadas.

### Ejemplo 3: Hooks para seguridad (varias herramientas beneficiadas)

Agregas gate hook para bloquear comandos shell peligrosos. Formato Cursor:

```json
// .cursor/hooks.json
{
  "version": 1,
  "hooks": {
    "beforeShellExecution": [
      { "command": "./scripts/hooks/gate-shell.sh" }
    ]
  }
}
```

Claude Code usa archivo y nombres de evento distintos, pero el mismo script:

```json
// .claude/settings.json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "${CLAUDE_PROJECT_DIR}/scripts/hooks/gate-shell.sh" }
        ]
      }
    ]
  }
}
```

Harness Score recompensa cualquiera en la dimensión Hooks & Guardrails — eventos
gate (`beforeShellExecution`, `PreToolUse`) satisfacen checks de gate hook,
y el script referenciado debe existir en los archivos examinados. El check no
verifica si Git lo rastrea. Un script, dos configs, ambas herramientas
protegidas.

## Lógica de puntuación

El escáner evalúa cada dimensión vía semántica OR, luego asigna un **nivel de madurez** al repo. Umbrales (espejados de `LEVEL_REQUIREMENTS` del escáner):

- **L0 · Sin harness** → default; ningún requisito cumplido.
- **L1 · Documentado** → context ≥ 40% (guía raíz sustancial).
- **L2 · Guiado** → context ≥ 60%, skills ≥ 30% **o** hooks ≥ 30%, hygiene ≥ 50%.
- **L3 · Con sensores** → sensors ≥ 60% y CI ≥ 50%.
- **L4 · Autocorrección** → hooks ≥ 70% y puntuación total ≥ 80%.

El nivel aplica al repo entero, no por herramienta. Es intencional: tu objetivo es elevar la calidad general del trabajo asistido por IA en el proyecto, sin importar qué herramienta eligió el dev. El modelo completo, con rationale por umbral, está en el [modelo de madurez](./maturity-model).

## Migraciones y cambio de herramienta

Si cambias herramienta principal (ej.: Cursor → Claude Code), el harness transfiere gradualmente y la puntuación nunca cae en cliff:

1. Agrega artefactos nativos Claude (`CLAUDE.md` anidados, `.claude/skills/`, hooks en `.claude/settings.json`) junto a la config `.cursor/` existente.
2. Corre `npx harness-score` → **mismo nivel**, porque guías, tests, CI e higiene son agnósticos, y artefactos de ambas herramientas satisfacen los mismos checks.
3. Deprecia config `.cursor/` antigua cuando nadie use Cursor (opcional — mantener no cuesta nada).
4. Harness Score sigue reconociendo ambos — sin riesgo de regresión.

## Limitaciones y roadmap

**Actual (v1.0.0):**

- Soporte a plugins es escalonado: **Cursor** (principal, audit-and-fix completo), **Claude Code** (Fase 0, audit read-only), otros TBD (ver [PLUGINS-ROADMAP.md](https://github.com/paladini/harness-score/blob/main/PLUGINS-ROADMAP.md)).
- La CLI es tool-aware y totalmente multi-harness: reportes terminal y markdown muestran línea `Detected:` con toda herramienta reconocida, y `--json` incluye `detectedHarnesses`. Los plugins alcanzan con el tiempo.
- Hooks reconocidos para Cursor, Claude Code y Devin — sistemas de hooks de otras herramientas (conforme surjan) necesitan entradas en el registry. Devin es **solo detección** en la CLI (aún sin plugin); el escáner lee únicamente rutas `.devin/` del repositorio — no `.devin/config.local.json` (gitignored) ni configuración Devin en el home del usuario.

## FAQs

**P: ¿Debo configurar todas las herramientas soportadas?**

R: No. Si configuras Cursor, Harness Score lo cuenta. Si luego agregas artefactos Claude Code, ambos se reconocen — pero una herramienta bien configurada basta para puntuar bien.

**P: Si solo uso Cursor, ¿aún puedo compartir mi puntuación?**

R: Sí. El nivel de madurez es medida de repo, no de herramienta. Repo en L3 significa "trabajo asistido por IA bien gateado y verificado aquí" — no especifica *qué* herramienta. Al compartir el badge, es creíble uses Cursor, Claude Code o ambos.

**P: ¿Y si mi herramienta no está listada?**

R: Abre issue con el formato de config de la herramienta y agregaremos soporte. El camino más confiable mientras tanto es (1) usar `AGENTS.md` + sensores agnósticos (tests, linters, tipos, CI), que funcionan en todas partes, o (2) mapear artefactos de tu herramienta a los que ya reconocemos.

**P: ¿Puedo ver qué herramientas se detectaron?**

R: Sí — `npx harness-score --json` incluye array `detectedHarnesses`. Flujo CI típico:

Los nombres reflejan rutas de artefactos reconocidas, no un uso activo verificado ni
una configuración completa. Una ruta compartida puede identificar varias herramientas:
por ejemplo, `.claude/skills/` identifica Claude Code, Cline, Copilot y OpenCode;
una ruta como `.claude/agents/` es específica de Claude Code.

```yaml
- name: Audit harness maturity
  run: npx harness-score --min-level 3

- name: Fail if no tool-compatible artifact is detected
  run: npx harness-score --json | jq -e '.detectedHarnesses | length > 0'
```

Esto garantiza que el gate de madurez pasa *y* que se reconoció al menos una ruta de artefacto compatible (`jq -e` sale non-zero cuando la expresión es `false`).
