import type { ScanContext } from '../types.js';
import { collectMcpConfigs } from './collectors.js';

export function mcpConfigPaths(ctx: ScanContext): string[] {
  return collectMcpConfigs(ctx)
    .filter((artifact) => {
      const content = ctx.read(artifact.path) ?? '';
      if (/\.(?:codex|grok)\/config\.toml$/.test(artifact.canonicalPath)) {
        return /^[^\S\r\n]*\[mcp_servers(?:\.|\])/m.test(content);
      }
      if (/(?:opencode|kilo)\.jsonc?$/.test(artifact.canonicalPath)) {
        return /["']mcp["']\s*:/.test(content);
      }
      if (/\.gemini\/settings\.json$/.test(artifact.canonicalPath)) {
        return /"mcpServers"\s*:/.test(content);
      }
      return true;
    })
    .map((artifact) => artifact.path);
}
