import { describe, expect, it } from 'vitest';
import {
  collectCommands,
  collectRules,
  collectSkills,
  collectSubagents,
  detectHarnesses,
  mcpConfigPaths,
} from '../src/harness/index.js';
import { check, fakeContext } from './helpers.js';

describe('Kilo Code', () => {
  it('reads rules, skills, commands and subagents from .kilo/ and legacy .kilocode/', () => {
    const ctx = fakeContext({
      '.kilo/rules/style.md': 'Use tabs.\n',
      '.kilocode/rules/old.md': 'Old rule.\n',
      '.kilo/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: Deploy\n---\n',
      '.kilo/commands/review.md': 'Review the diff.\n',
      '.kilocode/workflows/release.md': 'Release.\n',
      '.kilo/agents/reviewer.md': '---\ndescription: Reviews diffs\n---\n',
    });
    expect(collectRules(ctx).map((a) => a.path)).toEqual(['.kilo/rules/style.md', '.kilocode/rules/old.md']);
    expect(collectSkills(ctx).map((a) => a.toolId)).toEqual(['kilo']);
    expect(collectCommands(ctx).map((a) => a.path)).toEqual([
      '.kilo/commands/review.md',
      '.kilocode/workflows/release.md',
    ]);
    expect(collectSubagents(ctx).map((a) => a.path)).toEqual(['.kilo/agents/reviewer.md']);
    expect(detectHarnesses(ctx)).toContain('kilo');
  });

  it('counts kilo.jsonc as MCP config only when it has an mcp key', () => {
    const withMcp = fakeContext({
      'kilo.jsonc': '{ "mcp": { "docs": { "type": "remote", "url": "https://x" } } }',
    });
    expect(mcpConfigPaths(withMcp)).toEqual(['kilo.jsonc']);
    const nested = fakeContext({ '.kilo/kilo.json': '{ "mcp": {} }' });
    expect(mcpConfigPaths(nested)).toEqual(['.kilo/kilo.json']);
    const withoutMcp = fakeContext({ 'kilo.jsonc': '{ "instructions": [".kilo/rules/*.md"] }' });
    expect(mcpConfigPaths(withoutMcp)).toEqual([]);
  });

  it('passes CTX-04 for Kilo rules without front matter', async () => {
    const ctx = fakeContext({ '.kilo/rules/style.md': 'Use tabs.\n' });
    expect((await (await check('CTX-04')).run(ctx)).passed).toBe(true);
  });

  it('names a subagent after its file (AGT-02 needs only a description)', async () => {
    const ok = fakeContext({ '.kilo/agents/reviewer.md': '---\ndescription: Reviews diffs\n---\n' });
    expect((await (await check('AGT-02')).run(ok)).passed).toBe(true);
    const missing = fakeContext({ '.kilo/agents/reviewer.md': 'Review.\n' });
    expect((await (await check('AGT-02')).run(missing)).passed).toBe(false);
  });

  it('detects plugins without scoring them as hooks', async () => {
    const ctx = fakeContext({ '.kilo/plugin/guard.ts': 'export default {}' });
    expect(detectHarnesses(ctx)).toContain('kilo');
    expect((await (await check('HKS-01')).run(ctx)).passed).toBe(false);
  });
});
