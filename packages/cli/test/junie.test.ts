import { describe, expect, it } from 'vitest';
import {
  collectCommands,
  collectMcpConfigs,
  collectRules,
  collectSkills,
  collectSubagents,
  detectHarnesses,
} from '../src/harness/index.js';
import { check, fakeContext } from './helpers.js';

describe('JetBrains Junie', () => {
  it('counts .junie/AGENTS.md as a nested rule only, as in 1.15', async () => {
    const ctx = fakeContext({ '.junie/AGENTS.md': '# Project\n\nBuild with npm test.\n' });
    expect((await (await check('CTX-01')).run(ctx)).passed).toBe(false);
    expect(collectRules(ctx).map((a) => a.path)).toEqual(['.junie/AGENTS.md']);
    expect(detectHarnesses(ctx)).toEqual(['junie']);
  });

  it('detects Junie from a nested .junie/AGENTS.md, never leaving no tool detected', () => {
    const ctx = fakeContext({ 'pkg/.junie/AGENTS.md': '# Junie\n' });
    expect(detectHarnesses(ctx)).toEqual(['junie']);
  });

  it('still detects Codex and Devin from a nested AGENTS.md outside .junie/', () => {
    const ctx = fakeContext({ '.junie/AGENTS.md': '# Junie\n', 'src/AGENTS.md': '# Src\n' });
    expect(detectHarnesses(ctx)).toEqual(expect.arrayContaining(['codex', 'devin', 'junie']));
  });

  it('takes CTX-01 from a root AGENTS.md and a rule from .junie/AGENTS.md', async () => {
    const ctx = fakeContext({
      'AGENTS.md': '# Project\n',
      '.junie/AGENTS.md': '# Junie\n\nBuild with npm test.\n',
    });
    const result = await (await check('CTX-01')).run(ctx);
    expect(result.evidence).toBe('Found AGENTS.md at repository root.');
    expect(collectRules(ctx).map((a) => a.path)).toEqual(['.junie/AGENTS.md']);
  });

  it('counts the legacy .junie/guidelines.md as a context guide', async () => {
    const ctx = fakeContext({ '.junie/guidelines.md': '# Guidelines\n' });
    const result = await (await check('CTX-01')).run(ctx);
    expect(result.passed).toBe(true);
    expect(result.evidence).toBe('Found .junie/guidelines.md.');
    expect(detectHarnesses(ctx)).toContain('junie');
  });

  it('reads rules, skills, commands, subagents and MCP from .junie/', () => {
    const ctx = fakeContext({
      '.junie/rules/style.md': 'Use tabs.\n',
      '.junie/guidelines/testing.md': 'Write tests.\n',
      '.junie/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: Deploy\n---\n',
      '.junie/commands/review.md': 'Review the diff.\n',
      '.junie/commands/git/sync.md': 'Sync.\n',
      '.junie/agents/reviewer.md': '---\ndescription: Reviews diffs\n---\nReview.\n',
      '.junie/mcp/mcp.json': JSON.stringify({ mcpServers: {} }),
    });
    expect(collectRules(ctx).map((a) => a.path)).toEqual([
      '.junie/guidelines/testing.md',
      '.junie/rules/style.md',
    ]);
    expect(collectSkills(ctx).map((a) => a.toolId)).toEqual(['junie']);
    expect(collectCommands(ctx).map((a) => a.path)).toEqual([
      '.junie/commands/git/sync.md',
      '.junie/commands/review.md',
    ]);
    expect(collectSubagents(ctx).map((a) => a.path)).toEqual(['.junie/agents/reviewer.md']);
    expect(collectMcpConfigs(ctx).map((a) => a.path)).toEqual(['.junie/mcp/mcp.json']);
  });

  it('passes CTX-04 for Junie rules without front matter', async () => {
    const ctx = fakeContext({ '.junie/rules/style.md': 'Use tabs.\n' });
    expect((await (await check('CTX-04')).run(ctx)).passed).toBe(true);
  });

  it('takes the subagent name from the file name (AGT-02 needs only a description)', async () => {
    const ok = fakeContext({ '.junie/agents/reviewer.md': '---\ndescription: Reviews diffs\n---\n' });
    expect((await (await check('AGT-02')).run(ok)).passed).toBe(true);
    const missing = fakeContext({ '.junie/agents/reviewer.md': 'Review.\n' });
    expect((await (await check('AGT-02')).run(missing)).passed).toBe(false);
  });

  it('does not treat .junie/agents/skills/ files as subagents', () => {
    const ctx = fakeContext({ '.junie/agents/skills/x.md': 'x' });
    expect(collectSubagents(ctx)).toEqual([]);
  });
});
