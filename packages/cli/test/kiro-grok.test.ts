import { describe, expect, it } from 'vitest';
import {
  collectCommands,
  collectRules,
  collectSkills,
  collectSubagents,
  detectHarnesses,
  mcpConfigPaths,
  readNormalizedHooks,
  toolDisplayName,
} from '../src/harness/index.js';
import { check, fakeContext } from './helpers.js';

const kiroHook = (trigger: string, action: Record<string, unknown>) =>
  JSON.stringify({ version: 'v1', hooks: [{ name: `${trigger} hook`, trigger, action }] });

describe('Kiro (#180)', () => {
  const ctx = fakeContext({
    '.kiro/steering/product.md': '# Product\nAlways on.\n',
    '.kiro/steering/api.md':
      '---\ninclusion: fileMatch\nfileMatchPattern: "src/api/**/*.ts"\n---\n# API conventions\n',
    '.kiro/skills/release/SKILL.md':
      '---\nname: release\ndescription: Use when cutting a release: bump, changelog, tag and publish.\n---\n',
    '.kiro/agents/reviewer.md': '---\ndescription: Reviews diffs for correctness.\n---\nYou review code.\n',
    '.kiro/agents/planner.json': JSON.stringify({ name: 'planner', description: 'Plans work.' }),
    '.kiro/workflows/ship.json': '{"steps":[]}',
    '.kiro/hooks/guard.json': kiroHook('PreToolUse', { type: 'command', command: 'scripts/guard.sh' }),
    '.kiro/settings/mcp.json': '{"mcpServers":{}}',
    '.kiro/specs/auth/requirements.md': '# Requirements\n',
    'scripts/guard.sh': '#!/bin/sh\n',
  });

  it('collects every documented scored surface', () => {
    expect(collectRules(ctx).map((a) => a.toolId)).toEqual(['kiro', 'kiro']);
    expect(collectSkills(ctx).map((a) => a.path)).toEqual(['.kiro/skills/release/SKILL.md']);
    expect(collectSubagents(ctx).map((a) => a.path)).toEqual([
      '.kiro/agents/planner.json',
      '.kiro/agents/reviewer.md',
    ]);
    expect(collectCommands(ctx).map((a) => a.path)).toEqual(['.kiro/workflows/ship.json']);
    expect(mcpConfigPaths(ctx)).toEqual(['.kiro/settings/mcp.json']);
    expect(detectHarnesses(ctx)).toEqual(['kiro']);
    expect(toolDisplayName('kiro')).toBe('Kiro');
  });

  it('scores steering front matter and scope', async () => {
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
    const scopes = (await check('CTX-05')).run(ctx);
    expect(scopes.passed).toBe(true);
    expect(scopes.evidence).toContain('1 path-scoped, 1 always-on');
  });

  it('accepts JSON and Markdown agents named by their path', async () => {
    expect((await check('AGT-01')).run(ctx).passed).toBe(true);
    expect((await check('AGT-02')).run(ctx).passed).toBe(true);
    const missing = fakeContext({ '.kiro/agents/bare.json': '{"name":"bare"}' });
    expect((await check('AGT-02')).run(missing).passed).toBe(false);
  });

  it('normalizes .kiro/hooks/*.json and resolves command paths', async () => {
    const hooks = readNormalizedHooks(ctx);
    expect(hooks).toMatchObject({ toolId: 'kiro', events: ['PreToolUse'], gateEvents: ['PreToolUse'] });
    expect(hooks?.structuralErrors).toEqual([]);
    for (const id of ['HKS-01', 'HKS-02', 'HKS-03', 'HKS-05']) {
      expect((await check(id)).run(ctx).passed, id).toBe(true);
    }
  });

  it('recognizes feedback hooks, agent actions and single-hook files', () => {
    const single = fakeContext({
      '.kiro/hooks/lint.json': JSON.stringify({
        version: 'v1',
        name: 'Lint on save',
        trigger: 'PostFileSave',
        action: { type: 'agent', prompt: 'Fix lint errors.' },
      }),
    });
    expect(readNormalizedHooks(single)).toMatchObject({
      feedbackEvents: ['PostFileSave'],
      handlerCount: 1,
      structuralErrors: [],
    });
  });

  it('flags hooks without a version or with a broken action', () => {
    const bad = fakeContext({
      '.kiro/hooks/bad.json': JSON.stringify({ hooks: [{ trigger: 'Stop', action: { type: 'command' } }] }),
    });
    const hooks = readNormalizedHooks(bad);
    expect(hooks?.versionRequirement).toBe('missing');
    expect(hooks?.structuralErrors).toEqual(['Stop contains an invalid action.']);
  });

  it('detects spec-only repositories without scoring them', () => {
    const specs = fakeContext({ '.kiro/specs/auth/design.md': '# Design\n' });
    expect(detectHarnesses(specs)).toEqual(['kiro']);
    expect(collectRules(specs)).toEqual([]);
  });
});

describe('Grok Build .grok/ (#180)', () => {
  const ctx = fakeContext({
    '.grok/rules/style.md': '---\nglobs: "*.ts"\n---\nUse tabs.\n',
    '.grok/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: Use when deploying.\n---\n',
    '.grok/config.toml': '[mcp_servers.docs]\ncommand = "docs-mcp"\n',
  });

  it('collects rules, skills and MCP servers', () => {
    expect(collectRules(ctx).map((a) => a.toolId)).toEqual(['grok-build']);
    expect(collectSkills(ctx).map((a) => a.toolId)).toEqual(['grok-build']);
    expect(mcpConfigPaths(ctx)).toEqual(['.grok/config.toml']);
    expect(detectHarnesses(ctx)).toEqual(['grok-build']);
  });

  it('treats rules as always-on because Grok strips front matter', async () => {
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
    expect((await check('CTX-05')).run(ctx).evidence).toContain('0 path-scoped, 1 always-on');
  });

  it('ignores config.toml without MCP servers for MCP checks but still detects the tool', () => {
    const permissions = fakeContext({
      '.grok/config.toml': '[permission]\ndefault = "ask"\n',
      '.grok/hooks/pre.json': '{}',
    });
    expect(mcpConfigPaths(permissions)).toEqual([]);
    expect(readNormalizedHooks(permissions)).toBeNull();
    expect(detectHarnesses(permissions)).toEqual(['grok-build']);
  });

  it('keeps .cursor/ attributed to Cursor / Grok Build', () => {
    expect(toolDisplayName('cursor')).toBe('Cursor / Grok Build');
    expect(toolDisplayName('grok-build')).toBe('Grok Build (.grok/)');
  });
});
