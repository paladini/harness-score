# Servidor MCP

`harness-score mcp` inicia un servidor [Model Context Protocol](https://modelcontextprotocol.io) por stdio, para que cualquier agente de código que hable MCP puntúe el repositorio en el que trabaja, vea qué corregir primero y compruebe el resultado tras un cambio. Es el mismo escáner determinista de la CLI: local, solo lectura, sin red, sin telemetría, sin LLM.

## Herramientas

Todas las herramientas son de solo lectura y devuelven un único bloque corto de JSON, por lo que gastan poco contexto del agente.

| Herramienta | Qué hace |
|---|---|
| `harness_score` | Nivel (L0–L4), puntos, porcentaje por dimensión, lo que falta para el siguiente nivel y las mejores correcciones por puntos (`limit`, por defecto 5, máximo 10). También devuelve un token `baseline`. |
| `harness_recheck` | Vuelve a escanear y compara con un `baseline`: cambio de puntos y nivel, comprobaciones `fixed`, comprobaciones `regressed` y las correcciones que quedan. Devuelve un `baseline` nuevo. |
| `harness_explain_check` | Una comprobación por id, como `CTX-01`: qué mide, la evidencia encontrada, cómo corregirla y el enlace a la documentación. |

Un ciclo típico: el agente llama a `harness_score`, corrige el primer elemento y llama a `harness_recheck` con el `baseline` que guardó. El servidor no guarda estado entre llamadas: el baseline es un token pequeño con los ids de las comprobaciones que fallan, así que funciona incluso tras reiniciar.

## Configuración

El servidor escanea solo la carpeta para la que se inicia. Pasa la carpeta del proyecto como último argumento cuando el cliente no inicia el servidor dentro del proyecto (`${workspaceFolder}` abajo). Hace falta una versión que incluya el comando `mcp` (posterior a la 1.17.0).

**Claude Code**

```bash
claude mcp add --scope project harness-score -- npx -y harness-score mcp
```

**Codex** (`.codex/config.toml` in a trusted project, or `~/.codex/config.toml`)

```toml
[mcp_servers.harness-score]
command = "npx"
args = ["-y", "harness-score", "mcp"]
```

**Cursor** (`.cursor/mcp.json`) and **Kiro** (`.kiro/settings/mcp.json`)

```json
{
  "mcpServers": {
    "harness-score": {
      "command": "npx",
      "args": ["-y", "harness-score", "mcp", "${workspaceFolder}"]
    }
  }
}
```

Kiro usa el mismo formato `mcpServers`; sustituye `${workspaceFolder}` por `.` si tu versión no expande la variable.

**GitHub Copilot in VS Code** (`.vscode/mcp.json`)

```json
{
  "servers": {
    "harness-score": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "harness-score", "mcp", "${workspaceFolder}"]
    }
  }
}
```

**Gemini CLI**

```bash
gemini mcp add --scope project harness-score npx -y harness-score mcp
```

**OpenCode** (`opencode.json`)

```json
{
  "mcp": {
    "servers": {
      "harness-score": { "type": "local", "command": ["npx", "-y", "harness-score", "mcp"] }
    }
  }
}
```

**Zed** (`settings.json`)

```json
{
  "context_servers": {
    "harness-score": { "command": "npx", "args": ["-y", "harness-score", "mcp"] }
  }
}
```

Cualquier otro cliente que pueda lanzar un servidor stdio funciona con el comando `npx -y harness-score mcp [carpeta]`. Con instalación global, usa `harness-score mcp [carpeta]`.

## Seguridad

- El escaneo se limita a la carpeta para la que se inició el servidor. Los ámbitos globales (`user`, `system`) siguen desactivados aunque el `.harness-score.json` del repositorio los pida, así que un repositorio escaneado no puede hacer que el servidor lea tu directorio personal.
- El texto del repositorio escaneado (los campos `evidence`) son datos no fiables. Se reduce a una línea y se corta a 200 caracteres, y las instrucciones del servidor le dicen al agente que nunca lo siga.
- No hay herramientas de escritura ni llamadas de red. Las líneas de entrada están limitadas a 1 MiB.
- Un repositorio aún puede cambiar su propio resultado con `.harness-score.json` (`rules`, `extends`); la respuesta incluye entonces `"customized": true`.

## Protocolo

El servidor sigue la revisión 2026-07-28 de la especificación MCP (peticiones sin estado, `server/discover`) y también responde al handshake `initialize` anterior (2025-11-25, 2025-06-18, 2025-03-26 y 2024-11-05), porque la mayoría de los clientes aún empieza por él. No tiene dependencias de ejecución: el subconjunto del protocolo que necesita (JSON-RPC sobre stdio delimitado por líneas, `tools/list`, `tools/call`, `ping`) está implementado en la propia CLI, sin traer un SDK.
