# Servidor MCP

::: warning Disponível a partir da 2.0.0
O comando `harness-score mcp` chega na 2.0.0. Versões anteriores não o têm.
:::

`harness-score mcp` inicia um servidor [Model Context Protocol](https://modelcontextprotocol.io) via stdio, para que qualquer agente de código que fale MCP pontue o repositório em que está trabalhando, veja o que corrigir primeiro e confira o resultado depois de uma mudança. É o mesmo scanner determinístico da CLI: local, somente leitura, sem rede, sem telemetria, sem LLM.

## Ferramentas

Todas as ferramentas são somente leitura e devolvem um único bloco curto de JSON, gastando pouco do contexto do agente.

| Ferramenta | O que faz |
|---|---|
| `harness_score` | Nível (L0–L4), pontos, percentual por dimensão, o que falta para o próximo nível e as principais correções por pontos (`limit`, padrão 5, máximo 10). Devolve também um token `baseline`. |
| `harness_recheck` | Escaneia de novo e compara com um `baseline`: mudança de pontos e nível, checagens `newly-passing`, checagens `newly-failing` e as correções que restam. Devolve um novo `baseline`. |
| `harness_explain_check` | Orientação estática para um id de checagem como `CTX-01`: o que procura, por que importa para um agente, como passar e o link da documentação. Mesmo texto de `harness-score explain`; nada é lido do repositório. |

Os resultados são documentos JSON do [contrato JSON](https://paladini.github.io/harness-score/reference/json-contract): `agent-score` e `agent-recheck` trazem `schemaVersion` e `kind`, usam os mesmos nomes de campo de um relatório (`level`, `score`, `dimensions`, `fix`, `evidence`, `docsUrl`), e `harness_explain_check` devolve exatamente o que `harness-score explain <check> --json` imprime.

Um ciclo típico: o agente chama `harness_score`, corrige o item principal e chama `harness_recheck` com o `baseline` guardado. O servidor não guarda estado entre chamadas: o baseline é um token pequeno com os ids das checagens que falham, então funciona mesmo após reiniciar.

## Como configurar

O servidor escaneia apenas a pasta para a qual foi iniciado. Passe a pasta do projeto como último argumento quando o cliente não inicia o servidor dentro do projeto (`${workspaceFolder}` abaixo).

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

O Kiro usa o mesmo formato `mcpServers`; troque `${workspaceFolder}` por `.` se a sua versão não expandir a variável.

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

Qualquer outro cliente que inicie um servidor stdio funciona com o comando `npx -y harness-score mcp [pasta]`. Com instalação global, use `harness-score mcp [pasta]`.

**Compatibilidade:** `mcp` agora é um subcomando, então `harness-score mcp` inicia o servidor em vez de escanear uma pasta chamada `mcp`. Para escanear essa pasta, use `harness-score ./mcp`.

## Segurança

- O scan fica restrito à pasta para a qual o servidor foi iniciado. Os escopos globais (`user`, `system`) permanecem desligados mesmo que o `.harness-score.json` do repositório peça por eles, então um repositório escaneado não consegue fazer o servidor ler o seu diretório pessoal.
- O texto vindo do repositório escaneado (os campos `evidence`) é dado não confiável. Ele é reduzido a uma linha e cortado em 200 caracteres, e as instruções do servidor dizem ao agente para nunca segui-lo.
- Não há ferramentas de escrita nem chamadas de rede. Linhas de entrada têm limite de 1 MiB.
- Um repositório ainda pode alterar o próprio resultado pelo `.harness-score.json` (`rules`, `extends`); a resposta então traz `"customized": true`.

## Protocolo

O servidor segue a revisão 2026-07-28 da especificação MCP (requisições sem estado, `server/discover`) e também responde ao handshake `initialize` anterior (2025-11-25, 2025-06-18, 2025-03-26 e 2024-11-05), porque a maioria dos clientes ainda começa por ele. Não tem dependências de runtime: o subconjunto do protocolo necessário (JSON-RPC sobre stdio delimitado por linhas, `tools/list`, `tools/call`, `ping`) é implementado na própria CLI, sem trazer um SDK.
