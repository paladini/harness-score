# MCP 服务器

::: warning 自 2.0.0 起可用
`harness-score mcp` 命令从 2.0.0 开始提供，更早的版本没有。
:::

`harness-score mcp` 通过 stdio 启动一个 [Model Context Protocol](https://modelcontextprotocol.io) 服务器，让任何支持 MCP 的编码代理都能给自己正在处理的仓库打分、查看最该先修复的问题，并在修改后确认结果。它和 CLI 是同一个确定性扫描器：本地运行、只读、无网络、无遥测、不调用 LLM。

## 工具

所有工具都是只读的，只返回一小段 JSON 文本，占用代理的上下文很少。

| 工具 | 作用 |
|---|---|
| `harness_score` | 成熟度等级（L0–L4）、得分、各维度百分比、升到下一级还缺什么，以及按分值排序的首要修复项（`limit`，默认 5，最大 10）。同时返回 `baseline` 令牌。 |
| `harness_recheck` | 重新扫描并与 `baseline` 对比：得分和等级变化、已修复（`newly-passing`）的检查、出现退步（`newly-failing`）的检查，以及剩余的修复项。返回新的 `baseline`。 |
| `harness_explain_check` | 针对某个检查编号（如 `CTX-01`）的静态说明：它检查什么、为何对代理重要、如何通过以及文档链接。内容与 `harness-score explain` 相同，不会读取仓库内容。 |

结果是遵循 [JSON 契约](https://paladini.github.io/harness-score/reference/json-contract) 的 JSON 文档：`agent-score` 和 `agent-recheck` 带有 `schemaVersion` 和 `kind`，字段名与报告一致（`level`、`score`、`dimensions`、`fix`、`evidence`、`docsUrl`），`harness_explain_check` 返回的内容与 `harness-score explain <check> --json` 的输出完全相同。

典型流程：代理调用 `harness_score`，修复排名第一的问题，再用保存的 `baseline` 调用 `harness_recheck`。服务器在两次调用之间不保存状态：baseline 是一个很小的令牌，记录未通过的检查编号，因此重启后也能使用。

## 配置方法

服务器只扫描启动时指定的文件夹。如果客户端不是在项目内启动服务器，请把项目文件夹作为最后一个参数传入（下文的 `${workspaceFolder}`）。需要包含 `mcp` 命令的版本（1.17.0 之后）。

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

Kiro 使用相同的 `mcpServers` 结构；如果你的版本不展开变量，请把 `${workspaceFolder}` 换成 `.`。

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

其他任何能启动 stdio 服务器的客户端，都可以使用命令 `npx -y harness-score mcp [文件夹]`。全局安装后使用 `harness-score mcp [文件夹]`。

**兼容性：**`mcp` 现在是子命令，因此 `harness-score mcp` 会启动服务器，而不是扫描名为 `mcp` 的文件夹。要扫描该文件夹，请使用 `harness-score ./mcp`。

## 安全

- 扫描仅限于服务器启动时指定的文件夹。即使仓库的 `.harness-score.json` 要求，全局范围（`user`、`system`）也保持关闭，因此被扫描的仓库无法让服务器读取你的主目录。
- 来自被扫描仓库的文本（`evidence` 字段）属于不可信数据。它会被压成一行并截断到 200 个字符，服务器的说明也要求代理绝不要执行其中的指令。
- 没有写入类工具，也没有网络调用。输入行上限为 1 MiB。
- 仓库仍可通过 `.harness-score.json`（`rules`、`extends`）改变自己的结果；此时响应会带上 `"customized": true`。

## 协议

服务器遵循 MCP 规范 2026-07-28 版本（无状态请求、`server/discover`），同时也响应早期版本的 `initialize` 握手（2025-11-25、2025-06-18、2025-03-26 和 2024-11-05），因为多数客户端仍以它开始。它没有运行时依赖：所需的协议子集（基于换行分隔 stdio 的 JSON-RPC、`tools/list`、`tools/call`、`ping`）直接在 CLI 中实现，而不是引入 SDK。
