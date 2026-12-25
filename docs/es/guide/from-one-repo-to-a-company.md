# De un repositorio a una empresa

::: warning La 2.0.0 aún no se ha publicado
Las partes marcadas como **Disponible desde la 2.0.0** (`--org`, el servidor MCP) llegan con la 2.0.0. Todo lo demás ya está en npm. La 2.0.0 es un hito de producto: no cambia ninguna puntuación, flag, código de salida ni campo JSON existente.
:::

harness-score empezó como un comando que puntúa un repositorio. Entre la 1.17 y la 2.0 ese mismo comando aprendió a cubrir un equipo, un monorepo, una organización completa de GitHub y al propio agente de código, sin cambiar cómo se calcula la puntuación. Esta página es el mapa.

El escáner sigue siendo el mismo: local, de solo lectura, sin LLM y sin telemetría. El único uso de red es `--org`, opcional.

## Un repositorio

```bash
npx -y harness-score
```

Obtienes un nivel (L0 a L4), los puntos por dimensión y primero las correcciones que más puntos valen. Añade `--html report.html` para una página única que puedes compartir (1.19.0), `harness-score explain CTX-01` para leer qué pide cada check (1.18.0) y `--json` para un [contrato estable](/reference/json-contract) con un JSON Schema por documento (1.18.0).

## Un equipo

```bash
npx -y harness-score --repos ../api ../web ../mobile --html team.html
```

El modo equipo (1.14) puntúa varios repositorios locales a la vez y muestra la distribución de niveles y las correcciones de mayor alcance. Desde la 1.19.0 también genera SARIF, JUnit y Code Quality para todo el equipo. Consulta [Escanear varios repositorios](./measure-and-improve#team-mode).

## Un monorepo

```bash
npx -y harness-score --packages
```

Disponible desde la 1.19.0. Cada paquete del workspace recibe su propia puntuación junto a la del repositorio, y hereda los archivos de la raíz que comparte. Consulta [Medir y mejorar](./measure-and-improve).

## Una empresa

```bash
npx -y harness-score --policy ../policies/acme.json --min-level 2
```

Disponible desde la 1.20.0. Un archivo de política compartido puede exigir checks y un nivel mínimo en todos los repositorios, y cada repositorio registra excepciones justificadas como waivers con responsable y fecha de caducidad. Un waiver nunca cambia la puntuación, solo el veredicto de la política. Consulta [Política de empresa y waivers](./measure-and-improve#policies-and-waivers).

```bash
npx -y harness-score --org acme --html report.html --history ./harness-history
```

**Disponible desde la 2.0.0.** `--org` puntúa todos los repositorios de una organización de GitHub sin clonar nada, con una caché reanudable, y avisa con claridad cuando la ejecución fue parcial. `--history` guarda instantáneas para que la siguiente ejecución muestre quién mejoró. Consulta [Escanear una organización completa de GitHub](./measure-and-improve#org-mode).

## En tu pipeline

Disponible desde la 1.18.0. SARIF para GitHub Code Scanning, JUnit para Jenkins, GitLab, Azure Pipelines y CircleCI, GitLab Code Quality, hooks de pre-commit y un input de la GitHub Action. Consulta [Recetas de CI](./ci-recipes).

## ¿Se ejecuta de verdad?

```bash
npx -y harness-score --verify
```

Disponible desde la 1.20.0, desactivado por defecto. Un escaneo normal solo comprueba que los archivos existan. `--verify` además ejecuta los comandos de test, lint y tipos detectados y envía eventos de ejemplo a tus hooks, y informa de lo que falló. Ejecuta código del repositorio, así que úsalo solo en repositorios de confianza. Nunca cambia la puntuación.

## Dentro del agente

**Disponible desde la 2.0.0.** `harness-score mcp` inicia un [servidor MCP](./mcp-server) de solo lectura, para que Claude Code, Cursor, Codex, Copilot, Gemini CLI, Kiro y otros clientes MCP puntúen el repositorio en el que trabajan, corrijan el elemento principal y comprueben el resultado. El escaneo es el mismo que ejecuta la CLI.

## Qué no ha cambiado

- Las puntuaciones. La 2.0.0 en sí no cambia ninguna puntuación. Los pocos cambios desde la 1.17 (1.21.0: credenciales literales en configs de MCP; 1.22.0: checks de CI que dejan de contar comandos que no pueden fallar) están marcados con **Scores:** en las notas de cada versión.
- Flags, códigos de salida y campos JSON. No se quitó ni renombró nada; los campos nuevos son opcionales.
- La regla de que un escaneo normal no ejecuta código del repositorio, no usa red y no llama a ningún LLM.

## Qué sigue abierto

Aún no se ha medido con personas si una puntuación más alta predice mejores resultados de los agentes. Hay un estudio de validación humana planificado y se publicará cuando exista. Hasta entonces, trata el nivel como una lista de comprobación estructural, no como una promesa.
