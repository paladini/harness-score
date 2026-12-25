import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  collectCommands,
  collectHookConfigs,
  collectMcpConfigs,
  collectRules,
  collectSkills,
  collectSubagents,
  detectHarnesses,
} from '../src/harness/collectors.js';
import { readNormalizedHooks } from '../src/harness/hooks.js';
import { mcpConfigPaths } from '../src/harness/mcp.js';
import { matchPathSpec, PATH_SPECS } from '../src/harness/registry.js';
import { createScanContext } from '../src/scan.js';
import type { ScanContext } from '../src/types.js';
import { check, fakeContext } from './helpers.js';

const tempRoots: string[] = [];

afterEach(() => {
  for (const root of tempRoots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function createNativeTree(nativeRoot: string, files: Record<string, string>): string {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-native-root-'));
  tempRoots.push(parent);
  const root = path.join(parent, nativeRoot);
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, ...relative.split('/'));
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content, 'utf8');
  }
  return root;
}

const canonicalExamples = [
  '.cursor/rules/example.mdc',
  '.windsurf/rules/example.md',
  '.clinerules/example.md',
  '.continue/rules/example.md',
  '.github/instructions/example.instructions.md',
  '.github/copilot-instructions.md',
  '.cline/rules/example.md',
  '.devin/rules/example.md',
  '.agents/rules/example',
  '.agent/rules/example',
  '.gemini/rules/example',
  '.claude/rules/example.md',
  '.commandcode/AGENTS.md',
  'packages/api/.commandcode/AGENTS.md',
  '.cursor/skills/example/SKILL.md',
  '.claude/skills/example/SKILL.md',
  '.commandcode/skills/group/example/SKILL.md',
  '.devin/skills/example/SKILL.md',
  '.github/skills/example/SKILL.md',
  '.cline/skills/example/SKILL.md',
  '.clinerules/skills/example/SKILL.md',
  '.opencode/skills/example/SKILL.md',
  '.opencode/skills/example.md',
  '.agents/skills/example/SKILL.md',
  '.windsurf/skills/example/SKILL.md',
  '.cursor/commands/example.md',
  '.claude/commands/example.md',
  '.commandcode/commands/group/example.md',
  '.windsurf/workflows/example.md',
  '.continue/prompts/example',
  '.github/prompts/example.prompt.md',
  '.opencode/commands/example.md',
  '.devin/workflows/example.md',
  '.zed/commands/example.md',
  '.cline/workflows/example.md',
  '.clinerules/workflows/example.md',
  '.agents/workflows/example',
  '.agent/workflows/example',
  '.cursor/agents/example.md',
  '.claude/agents/example.md',
  '.commandcode/agents/example.md',
  '.opencode/agents/example.md',
  '.devin/agents/example.md',
  '.codex/agents/example.toml',
  '.cursor/hooks.json',
  '.claude/settings.json',
  '.commandcode/settings.json',
  '.devin/hooks.v1.json',
  '.devin/config.json',
  '.github/hooks/example.json',
  '.codex/hooks.json',
  '.agents/hooks.json',
  '.windsurf/hooks.json',
  '.cline/hooks/PreToolUse',
  '.clinerules/hooks/PostToolUse.ps1',
  '.cursor/mcp.json',
  '.agents/mcp_config.json',
  '.agent/mcp_config.json',
  '.continue/mcpServers/example.json',
  '.vscode/mcp.json',
  '.devin/mcp_config.json',
  '.codex/config.toml',
  'opencode.json',
  '.gemini/skills/example/SKILL.md',
  '.gemini/commands/git/example.toml',
  '.gemini/agents/example.md',
  '.gemini/settings.json',
  '.kiro/steering/example.md',
  '.kiro/skills/example/SKILL.md',
  '.kiro/workflows/example.json',
  '.kiro/agents/example.md',
  '.kiro/hooks/example.json',
  '.kiro/settings/mcp.json',
  '.grok/rules/example.md',
  '.grok/skills/example/SKILL.md',
  '.grok/config.toml',
  '.junie/rules/example.md',
  '.junie/guidelines/example.md',
  '.junie/skills/example/SKILL.md',
  '.junie/commands/example.md',
  '.junie/agents/example.md',
  '.junie/mcp/mcp.json',
  '.kilo/rules/example.md',
  '.kilocode/rules/example.md',
  '.kilo/skills/example/SKILL.md',
  '.kilo/commands/example.md',
  '.kilocode/workflows/example.md',
  '.kilo/agents/example.md',
];

function checkOutcomes(ctx: ScanContext, ids: string[]): Promise<boolean[]> {
  return Promise.all(ids.map(async (id) => (await check(id)).run(ctx).passed));
}

describe('tool-native scan roots', () => {
  test('limits shared-skill detection in user overlays to documented global scopes', () => {
    const repository = fakeContext({ '.claude/skills/review/SKILL.md': '# Review' });
    expect(detectHarnesses(repository)).toEqual(['claude-code', 'cline', 'copilot', 'opencode']);

    const userOverlay = {
      ...repository,
      overlayFiles: new Set(repository.files),
    };
    expect(detectHarnesses(userOverlay)).toEqual(['claude-code', 'opencode']);

    const sharedGlobalSkills = fakeContext({ '.agents/skills/review/SKILL.md': '# Review' });
    const sharedOverlay = {
      ...sharedGlobalSkills,
      overlayFiles: new Set(sharedGlobalSkills.files),
    };
    expect(detectHarnesses(sharedOverlay)).toEqual([
      'antigravity',
      'codex',
      'copilot',
      'devin',
      'junie',
      'kilo',
      'kiro',
      'opencode',
      'zed',
    ]);
  });

  test('distinguishes shared skill detection from a tool-specific agent path', () => {
    expect(detectHarnesses(fakeContext({ '.claude/skills/review/SKILL.md': '# Review' }))).toEqual([
      'claude-code',
      'cline',
      'copilot',
      'opencode',
    ]);
    expect(detectHarnesses(fakeContext({ '.claude/agents/review.md': '# Review' }))).toEqual(['claude-code']);
  });

  test('recognizes current vendor paths and keeps lookalike MCP files out', () => {
    const ctx = fakeContext({
      '.github/copilot-instructions.md': '# Instructions',
      '.github/agents/reviewer.agent.md': '# Reviewer',
      '.github/skills/release/SKILL.md': '---\nname: release\ndescription: Release\n---',
      '.github/prompts/review.prompt.md': 'Review changes',
      '.github/hooks/policy.json': JSON.stringify({ version: 1, hooks: { preToolUse: [] } }),
      '.opencode/skills/release/SKILL.md': '---\nname: release\ndescription: Release\n---',
      '.opencode/commands/review.md': 'Review changes',
      '.cline/rules/testing.md': '# Testing',
      '.cline/skills/testing/SKILL.md': '---\nname: testing\ndescription: Test\n---',
      '.devin/rules/testing.md': '# Testing',
      '.devin/workflows/review.md': '# Review',
      '.devin/agents/reviewer.md': '# Reviewer',
      '.zed/README.md': 'not a recognized configuration',
      '.github/mcp.json': '{}',
      '.cline/mcp.json': '{}',
    });

    expect(collectRules(ctx).map((artifact) => artifact.path)).toEqual([
      '.cline/rules/testing.md',
      '.devin/rules/testing.md',
      '.github/copilot-instructions.md',
    ]);
    expect(collectSkills(ctx).map((artifact) => artifact.path)).toEqual([
      '.cline/skills/testing/SKILL.md',
      '.github/skills/release/SKILL.md',
      '.opencode/skills/release/SKILL.md',
    ]);
    expect(collectCommands(ctx).map((artifact) => artifact.path)).toEqual([
      '.devin/workflows/review.md',
      '.github/prompts/review.prompt.md',
      '.opencode/commands/review.md',
    ]);
    expect(collectSubagents(ctx).map((artifact) => artifact.path)).toEqual(['.devin/agents/reviewer.md']);
    expect(collectHookConfigs(ctx).map((artifact) => artifact.path)).toEqual(['.github/hooks/policy.json']);
    expect(collectMcpConfigs(ctx)).toEqual([]);
    expect(detectHarnesses(ctx)).toEqual(['cline', 'copilot', 'devin', 'opencode']);
  });

  test('preserves documented Windsurf and Cline legacy rule paths without matching lookalikes', () => {
    const ctx = fakeContext({
      '.windsurfrules': '# Legacy Cascade rules',
      '.windsurf/global_rules.md': '# Imported global Cascade rules',
      '.clinerules/legacy.md': '# Legacy Cline rule',
      '.windsurfrule': '# Similar name, not documented',
      '.windsurf/global-rule.md': '# Similar name, not documented',
    });
    expect(collectRules(ctx).map((artifact) => artifact.path)).toEqual([
      '.clinerules/legacy.md',
      '.windsurf/global_rules.md',
      '.windsurfrules',
    ]);
  });

  test('collects repository Devin hooks from the canonical path', () => {
    const ctx = fakeContext({ '.devin/hooks.v1.json': '{}' });
    expect(collectHookConfigs(ctx)).toEqual([
      {
        path: '.devin/hooks.v1.json',
        canonicalPath: '.devin/hooks.v1.json',
        nativeDepth: 0,
        toolId: 'devin',
        kind: 'hooks',
      },
    ]);
  });

  test.each(PATH_SPECS.filter((spec) => spec.nativeRoot))(
    '$toolId $kind recognizes its physical path when $nativeRoot is the scan root',
    (spec) => {
      const canonicalPath = canonicalExamples.find(
        (candidate) => candidate.startsWith(`${spec.nativeRoot}/`) && spec.pathRegex.test(candidate),
      );
      expect(canonicalPath).toBeDefined();
      const physicalPath = canonicalPath!.slice(spec.nativeRoot!.length + 1);
      const ctx = fakeContext({ [physicalPath]: 'content' }, `/repo/${spec.nativeRoot}`);
      expect(matchPathSpec(ctx, spec)).toEqual([{ path: physicalPath, canonicalPath, nativeDepth: 0 }]);
    },
  );

  test('does not treat generic config filenames as harness artifacts under an arbitrary root', () => {
    const ctx = fakeContext(
      {
        'settings.json': '{}',
        'hooks.json': '{}',
        'mcp.json': '{}',
        'skills/example/SKILL.md': 'content',
        'commands/example.md': 'content',
        'agents/example.md': 'content',
      },
      '/repo/arbitrary',
    );
    for (const spec of PATH_SPECS.filter((candidate) => candidate.nativeRoot)) {
      expect(matchPathSpec(ctx, spec)).toEqual([]);
    }
  });

  test('reads physical Claude artifacts when .claude is the real filesystem root', () => {
    const root = createNativeTree('.claude', {
      'settings.json': JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: './hooks/guard.js' }] }] },
      }),
      'hooks/guard.js': '// present',
      'skills/review/SKILL.md':
        '---\nname: review\ndescription: Review changes with deterministic project checks.\n---',
      'agents/reviewer.md': '---\nname: reviewer\ndescription: Review changes before merge.\n---',
    });
    const ctx = createScanContext(root);
    expect(collectHookConfigs(ctx)[0]).toMatchObject({
      path: 'settings.json',
      canonicalPath: '.claude/settings.json',
    });
    expect(collectSkills(ctx)[0]).toMatchObject({ path: 'skills/review/SKILL.md' });
    expect(collectSubagents(ctx)[0]).toMatchObject({ path: 'agents/reviewer.md' });
    expect(ctx.read(collectHookConfigs(ctx)[0]!.path)).toContain('PreToolUse');
  });

  test('reads physical Cursor artifacts when .cursor is the real filesystem root', () => {
    const root = createNativeTree('.cursor', {
      'hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: './hooks/guard.js' }] },
      }),
      'hooks/guard.js': '// present',
      'rules/project.mdc': '---\nalwaysApply: true\n---\nRule',
      'commands/review.md': '# Review',
      'mcp.json': '{}',
    });
    const ctx = createScanContext(root);
    expect(collectHookConfigs(ctx)[0]).toMatchObject({
      path: 'hooks.json',
      canonicalPath: '.cursor/hooks.json',
    });
    expect(collectRules(ctx)[0]).toMatchObject({ path: 'rules/project.mdc' });
    expect(collectCommands(ctx)[0]).toMatchObject({ path: 'commands/review.md' });
    expect(collectMcpConfigs(ctx)[0]).toMatchObject({ path: 'mcp.json' });
  });

  test('reads and scores a physical Devin skill when .devin is the filesystem root', async () => {
    const root = createNativeTree('.devin', {
      'skills/review/SKILL.md':
        '---\nname: review\ndescription: Use when reviewing changes with deterministic project checks.\n---',
    });
    const ctx = createScanContext(root);
    expect(collectSkills(ctx)).toEqual([
      {
        path: 'skills/review/SKILL.md',
        canonicalPath: '.devin/skills/review/SKILL.md',
        nativeDepth: 0,
        toolId: 'devin',
        kind: 'skills',
      },
    ]);
    expect(await checkOutcomes(ctx, ['SKL-01', 'SKL-02', 'SKL-03', 'SKL-04'])).toEqual([
      true,
      true,
      false,
      true,
    ]);
    expect(detectHarnesses(ctx)).toEqual(['devin']);
  });

  test('reads and scores physical Devin hooks when .devin is the filesystem root', async () => {
    const hooks = JSON.stringify({
      PreToolUse: [{ hooks: [{ type: 'command', command: 'python hooks/guard.py' }] }],
      PostCompaction: [{ hooks: [{ type: 'prompt', prompt: 'Restore the task context.' }] }],
    });
    const root = createNativeTree('.devin', {
      'hooks.v1.json': hooks,
      'hooks/guard.py': '# present',
    });
    const ctx = createScanContext(root);
    expect(collectHookConfigs(ctx)).toEqual([
      {
        path: 'hooks.v1.json',
        canonicalPath: '.devin/hooks.v1.json',
        nativeDepth: 0,
        toolId: 'devin',
        kind: 'hooks',
      },
    ]);
    expect(await checkOutcomes(ctx, ['HKS-01', 'HKS-02', 'HKS-03', 'HKS-04', 'HKS-05'])).toEqual([
      true,
      true,
      true,
      false,
      true,
    ]);
    expect(detectHarnesses(ctx)).toEqual(['devin']);
  });

  test('recognizes Command Code project artifacts without misclassifying its memory as Codex rules', async () => {
    const ctx = fakeContext({
      '.commandcode/AGENTS.md': `# Project memory\n\n## Guidance\n\n${'Project guidance.\n'.repeat(20)}`,
      '.commandcode/skills/group/release/SKILL.md':
        '---\nname: release\ndescription: Use when preparing a verified project release.\n---\n# Release',
      '.commandcode/commands/release/prepare.md': 'Prepare the release.',
      '.commandcode/agents/reviewer.md':
        '---\nname: reviewer\ndescription: Review changes for correctness and security.\n---\nReview the diff.',
      '.commandcode/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              matcher: 'shell|write|edit',
              hooks: [{ type: 'command', command: '${COMMANDCODE_PROJECT_DIR}/.commandcode/hooks/guard.sh' }],
            },
          ],
          PostToolUse: [{ hooks: [{ type: 'command', command: 'node .commandcode/hooks/audit.js' }] }],
          Stop: [
            { hooks: [{ type: 'command', command: '$COMMANDCODE_CWD/.commandcode/hooks/final-check.js' }] },
          ],
          SessionStart: [{ hooks: [{ type: 'command', command: 'node .commandcode/hooks/context.js' }] }],
        },
      }),
      '.commandcode/settings.local.json': JSON.stringify({ hooks: { PreToolUse: [] } }),
      '.commandcode/hooks/guard.sh': '# committed guard',
      '.commandcode/hooks/audit.js': '// audit',
      '.commandcode/hooks/final-check.js': '// final check',
      '.commandcode/hooks/context.js': '// context',
      'packages/api/.commandcode/AGENTS.md': '# Scoped API memory',
    });

    expect(collectRules(ctx).map((artifact) => [artifact.path, artifact.toolId])).toEqual([
      ['packages/api/.commandcode/AGENTS.md', 'commandcode'],
    ]);
    expect(collectSkills(ctx).map((artifact) => artifact.path)).toEqual([
      '.commandcode/skills/group/release/SKILL.md',
    ]);
    expect(collectCommands(ctx).map((artifact) => artifact.path)).toEqual([
      '.commandcode/commands/release/prepare.md',
    ]);
    expect(collectSubagents(ctx).map((artifact) => artifact.path)).toEqual([
      '.commandcode/agents/reviewer.md',
    ]);
    expect(collectHookConfigs(ctx).map((artifact) => artifact.path)).toEqual(['.commandcode/settings.json']);
    expect(detectHarnesses(ctx)).toEqual(['commandcode']);
    expect(
      await checkOutcomes(ctx, [
        'CTX-01',
        'CTX-02',
        'CTX-03',
        'SKL-01',
        'SKL-02',
        'SKL-03',
        'AGT-01',
        'AGT-02',
        'HKS-01',
        'HKS-02',
        'HKS-03',
        'HKS-04',
        'HKS-05',
      ]),
    ).toEqual([true, true, true, true, true, true, true, true, true, true, true, true, true]);
    expect(readNormalizedHooks(ctx)).toMatchObject({
      toolId: 'commandcode',
      versionRequirement: 'not-required',
      gateEvents: ['PreToolUse'],
      feedbackEvents: ['PostToolUse', 'Stop'],
    });

    const stopOnly = fakeContext({
      '.commandcode/settings.json': JSON.stringify({
        hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node .commandcode/hooks/quality.js' }] }] },
      }),
    });
    expect(readNormalizedHooks(stopOnly)).toMatchObject({ gateEvents: [], feedbackEvents: ['Stop'] });
  });

  test('keeps skill, agent, hook, and harness detection outcomes invariant', async () => {
    const settings = JSON.stringify({
      hooks: {
        PreToolUse: [
          {
            matcher: 'Bash',
            hooks: [
              {
                type: 'command',
                command: 'node',
                args: ['${CLAUDE_PROJECT_DIR}/.claude/hooks/guard.js'],
              },
            ],
          },
        ],
        PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'prompt', prompt: 'Review $ARGUMENTS' }] }],
      },
    });
    const skill = '---\nname: review\ndescription: Review changes with deterministic project checks.\n---';
    const agent = '---\nname: reviewer\ndescription: Review changes before merge.\n---';
    const canonical = fakeContext({
      '.claude/settings.json': settings,
      '.claude/hooks/guard.js': '// present',
      '.claude/skills/review/SKILL.md': skill,
      '.claude/agents/reviewer.md': agent,
    });
    const native = fakeContext(
      {
        'settings.json': settings,
        'hooks/guard.js': '// present',
        'skills/review/SKILL.md': skill,
        'agents/reviewer.md': agent,
      },
      '/repo/.claude',
    );
    const ids = ['SKL-01', 'SKL-02', 'AGT-01', 'AGT-02', 'HKS-01', 'HKS-02', 'HKS-03', 'HKS-04', 'HKS-05'];
    expect(await checkOutcomes(native, ids)).toEqual(await checkOutcomes(canonical, ids));
    expect(detectHarnesses(native)).toEqual(detectHarnesses(canonical));
  });

  test('keeps rule frontmatter and scope outcomes invariant under native roots', async () => {
    // Rules these tools auto-load without frontmatter must not start failing
    // CTX-04 just because the tool directory itself is the scan root, and a
    // path-scoped Claude rule must still count as scoped for CTX-05.
    const cases: Array<[string, Record<string, string>]> = [
      [
        '.claude',
        {
          'rules/style.md': '# Style',
          'rules/scoped.md': '---\npaths:\n  - src/**\n---\n# Scoped',
        },
      ],
      ['.continue', { 'rules/review.md': '# Review' }],
      ['.cline', { 'rules/style.md': '# Style' }],
      ['.github', { 'copilot-instructions.md': '# Instructions' }],
    ];
    for (const [nativeRoot, files] of cases) {
      const canonical = fakeContext(
        Object.fromEntries(
          Object.entries(files).map(([file, content]) => [`${nativeRoot}/${file}`, content]),
        ),
      );
      const native = fakeContext(files, `/repo/${nativeRoot}`);
      const ids = ['CTX-03', 'CTX-04', 'CTX-05'];
      expect(await checkOutcomes(canonical, ids)).toEqual([true, true, true]);
      expect(await checkOutcomes(native, ids)).toEqual(await checkOutcomes(canonical, ids));
    }
  });

  test('does not let two always-on Claude rules pass CTX-05 under a native root', async () => {
    const files = { 'rules/a.md': '# A', 'rules/b.md': '# B' };
    const canonical = fakeContext({
      '.claude/rules/a.md': '# A',
      '.claude/rules/b.md': '# B',
    });
    const native = fakeContext(files, '/repo/.claude');
    for (const ctx of [canonical, native]) {
      expect(await checkOutcomes(ctx, ['CTX-04', 'CTX-05'])).toEqual([true, false]);
      const ctx05 = await check('CTX-05');
      expect(ctx05.run(ctx).evidence).toBe('2 rule(s): 0 path-scoped, 2 always-on.');
    }
  });

  test('reports scoped and always-on counts identically under a native root', async () => {
    const scoped = '---\npaths:\n  - src/**\n---\n# Scoped';
    const canonical = fakeContext({
      '.claude/rules/style.md': '# Style',
      '.claude/rules/api.md': scoped,
      '.claude/rules/ui.md': scoped,
    });
    const native = fakeContext(
      { 'rules/style.md': '# Style', 'rules/api.md': scoped, 'rules/ui.md': scoped },
      '/repo/.claude',
    );
    const ctx05 = await check('CTX-05');
    expect(ctx05.run(canonical)).toEqual({
      passed: true,
      evidence: '3 rule(s): 2 path-scoped, 1 always-on.',
    });
    expect(ctx05.run(native)).toEqual(ctx05.run(canonical));
  });

  test('does not recognize rule shapes under ordinary or cross-tool roots', async () => {
    const ordinary = fakeContext(
      { 'rules/style.md': '# Style', 'copilot-instructions.md': '# Instructions' },
      '/repo/plain',
    );
    expect(collectRules(ordinary)).toEqual([]);
    expect(await checkOutcomes(ordinary, ['CTX-03', 'CTX-04', 'CTX-05'])).toEqual([false, false, false]);
    // A Claude-shaped path under a .github root (and vice versa) is not a
    // rule for either tool: canonicalization is keyed to the matching tool.
    const crossTool = fakeContext({ 'rules/style.md': '# Style' }, '/repo/.github');
    expect(collectRules(crossTool)).toEqual([]);
    const crossTool2 = fakeContext({ 'copilot-instructions.md': '# Instructions' }, '/repo/.claude');
    expect(collectRules(crossTool2)).toEqual([]);
  });

  test('CTX-04 evidence reports physical paths under a native root', async () => {
    const native = fakeContext(
      {
        'copilot-instructions.md': '# Instructions',
        'instructions/api.instructions.md': '# API',
      },
      '/repo/.github',
    );
    const ctx04 = await check('CTX-04');
    const result = ctx04.run(native);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('instructions/api.instructions.md');
    expect(result.evidence).not.toContain('.github/instructions');
  });
});

describe('deterministic hook normalization', () => {
  test('prefers a gate-only config over a feedback-only one with more events', () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo gate' }] }] },
      }),
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: {
          afterFileEdit: [{ command: 'echo fmt' }],
          afterShellExecution: [{ command: 'echo log' }],
        },
      }),
    });
    const normalized = readNormalizedHooks(ctx);
    expect(normalized?.source).toBe('.claude/settings.json');
    expect(normalized?.gateEvents.length).toBeGreaterThan(0);
  });

  test('at equal coverage, prefers the config whose scripts exist over one with more events', () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'bash .claude/hooks/g.sh' }] }],
          PostToolUse: [{ hooks: [{ type: 'command', command: 'bash .claude/hooks/g.sh' }] }],
        },
      }),
      '.claude/hooks/g.sh': 'exit 0\n',
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: {
          beforeShellExecution: [{ command: 'python3 .cursor/hooks/guard.py' }],
          beforeReadFile: [{ command: 'python3 .cursor/hooks/guard.py' }],
          afterFileEdit: [{ command: 'python3 .cursor/hooks/fmt.py' }],
        },
      }),
    });
    expect(readNormalizedHooks(ctx)?.source).toBe('.claude/settings.json');
  });

  test('prefers a root configuration over a richer nested scratch configuration', () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'echo root' }] }] },
      }),
      'scratch/.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: {
          beforeShellExecution: [{ command: 'echo nested' }],
          afterFileEdit: [{ command: 'echo nested' }],
          stop: [{ command: 'echo nested' }],
        },
      }),
    });
    const normalized = readNormalizedHooks(ctx);
    expect(normalized?.source).toBe('.claude/settings.json');
    expect(normalized?.selectionWarnings).toEqual([
      expect.objectContaining({ source: 'scratch/.cursor/hooks.json', code: 'ignored-hook-config' }),
    ]);
  });

  test('does not let an empty or invalid root configuration shadow a valid alternative', () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({ permissions: { allow: ['Bash(npm test)'] } }),
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'echo valid' }] },
      }),
      'scratch/.claude/settings.json': '{ invalid json',
    });
    const normalized = readNormalizedHooks(ctx);
    expect(normalized?.source).toBe('.cursor/hooks.json');
    expect(normalized?.selectionWarnings.map((warning) => warning.source)).toEqual([
      '.claude/settings.json',
      'scratch/.claude/settings.json',
    ]);
  });

  test('does not let an invalid Claude configuration shadow valid Devin hooks', () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({ hooks: { PreToolUse: [{ hooks: [] }] } }),
      '.devin/hooks.v1.json': JSON.stringify({
        PreToolUse: [{ hooks: [{ type: 'command', command: 'echo valid' }] }],
      }),
    });
    const normalized = readNormalizedHooks(ctx);
    expect(normalized?.source).toBe('.devin/hooks.v1.json');
    expect(normalized?.toolId).toBe('devin');
    expect(normalized?.selectionWarnings).toEqual([
      expect.objectContaining({ source: '.claude/settings.json', code: 'ignored-hook-config' }),
    ]);
  });

  test('uses event count and lexical path only after native depth', () => {
    const ctx = fakeContext({
      'packages/z/.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'echo z' }] },
      }),
      'packages/a/.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'echo a' }] },
      }),
    });
    expect(readNormalizedHooks(ctx)?.source).toBe('packages/a/.cursor/hooks.json');
  });
});

const claudeEvents = [
  'SessionStart',
  'Setup',
  'InstructionsLoaded',
  'UserPromptSubmit',
  'UserPromptExpansion',
  'MessageDisplay',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'PostToolBatch',
  'PermissionDenied',
  'Notification',
  'SubagentStart',
  'SubagentStop',
  'TaskCreated',
  'TaskCompleted',
  'Stop',
  'StopFailure',
  'TeammateIdle',
  'ConfigChange',
  'CwdChanged',
  'DirectoryAdded',
  'FileChanged',
  'WorktreeCreate',
  'WorktreeRemove',
  'PreCompact',
  'PostCompact',
  'SessionEnd',
  'Elicitation',
  'ElicitationResult',
] as const;

describe('Gemini CLI', () => {
  const settings = JSON.stringify({
    mcpServers: { github: { command: 'npx', args: ['-y', 'github-mcp'], env: { TOKEN: '$GITHUB_TOKEN' } } },
    hooks: {
      BeforeTool: [
        {
          matcher: 'run_shell_command',
          hooks: [{ type: 'command', command: '$GEMINI_PROJECT_DIR/.gemini/hooks/guard.sh', name: 'guard' }],
        },
      ],
      AfterTool: [{ matcher: 'write_file|replace', hooks: [{ type: 'command', command: 'npm run lint' }] }],
      SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }],
    },
  });

  test('collects documented project paths as gemini-cli artifacts', () => {
    const ctx = fakeContext({
      'GEMINI.md': '# Project',
      'packages/api/GEMINI.md': '# API',
      '.gemini/settings.json': settings,
      '.gemini/hooks/guard.sh': '#!/bin/sh',
      '.gemini/agents/security-auditor.md': '---\nname: security-auditor\ndescription: Audits code\n---',
      '.gemini/commands/git/commit.toml': 'prompt = "Write a commit message"',
      '.gemini/skills/release/SKILL.md': '---\nname: release\ndescription: Release\n---',
    });
    expect(detectHarnesses(ctx)).toEqual(['antigravity', 'gemini-cli']);
    expect(collectRules(ctx).map((a) => [a.path, a.toolId])).toEqual([
      ['packages/api/GEMINI.md', 'gemini-cli'],
    ]);
    expect(collectSubagents(ctx).map((a) => a.toolId)).toEqual(['gemini-cli']);
    expect(collectCommands(ctx).map((a) => a.path)).toEqual(['.gemini/commands/git/commit.toml']);
    expect(collectSkills(ctx).map((a) => a.toolId)).toEqual(['gemini-cli']);
    expect(collectMcpConfigs(ctx).map((a) => a.path)).toEqual(['.gemini/settings.json']);
  });

  test('normalizes hooks: BeforeTool gates, AfterTool gives feedback, $GEMINI_PROJECT_DIR resolves', async () => {
    const ctx = fakeContext({ '.gemini/settings.json': settings, '.gemini/hooks/guard.sh': '#!/bin/sh' });
    expect(readNormalizedHooks(ctx)).toMatchObject({
      toolId: 'gemini-cli',
      versionRequirement: 'not-required',
      events: ['BeforeTool', 'AfterTool', 'SessionStart'],
      gateEvents: ['BeforeTool'],
      feedbackEvents: ['AfterTool'],
      handlerCount: 3,
      structuralErrors: [],
      eventWarnings: [],
    });
    expect(await checkOutcomes(ctx, ['HKS-01', 'HKS-02', 'HKS-03', 'HKS-04', 'HKS-05'])).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  test('ignores settings.json without hooks or MCP servers, but still detects the tool', () => {
    const ctx = fakeContext({ '.gemini/settings.json': JSON.stringify({ model: { name: 'gemini-3-pro' } }) });
    expect(collectHookConfigs(ctx)).toEqual([]);
    expect(readNormalizedHooks(ctx)).toBeNull();
    expect(mcpConfigPaths(ctx)).toEqual([]);
    expect(detectHarnesses(ctx)).toEqual(['gemini-cli']);
  });

  test('rejects handler types Gemini CLI does not support', () => {
    const ctx = fakeContext({
      '.gemini/settings.json': JSON.stringify({
        hooks: { BeforeTool: [{ hooks: [{ type: 'http', url: 'https://example.test' }] }] },
      }),
    });
    expect(readNormalizedHooks(ctx)?.structuralErrors).toEqual([
      'BeforeTool contains a handler with an unknown or missing type.',
    ]);
  });
});

describe('modern hook contract', () => {
  test('normalizes Copilot and Codex hook schemas with gate and feedback events', async () => {
    const copilot = fakeContext({
      '.github/hooks/policy.json': JSON.stringify({
        version: 1,
        hooks: {
          preToolUse: [{ type: 'command', bash: 'echo gate' }],
          postToolUse: [{ type: 'command', command: 'echo feedback' }],
        },
      }),
    });
    const copilotHooks = readNormalizedHooks(copilot);
    expect(copilotHooks).toMatchObject({
      toolId: 'copilot',
      gateEvents: ['preToolUse'],
      feedbackEvents: ['postToolUse'],
      handlerCount: 2,
      structuralErrors: [],
    });
    expect((await check('HKS-03')).run(copilot).passed).toBe(true);
    expect((await check('HKS-04')).run(copilot).passed).toBe(true);

    const codex = fakeContext({
      '.codex/hooks.json': JSON.stringify({
        hooks: {
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo gate' }] }],
          PostToolUse: [{ hooks: [{ type: 'command', command: 'echo feedback' }] }],
        },
      }),
    });
    expect(readNormalizedHooks(codex)).toMatchObject({
      toolId: 'codex',
      gateEvents: ['PreToolUse'],
      feedbackEvents: ['PostToolUse'],
      structuralErrors: [],
    });

    const codexToml = fakeContext({
      '.codex/config.toml': [
        'model = "gpt-5-codex"',
        '[[hooks.PreToolUse]]',
        'matcher = "^Bash$"',
        '[[hooks.PreToolUse.hooks]]',
        'type = "command"',
        "command = '/usr/bin/policy-check'",
        '[[hooks.PostToolUse]]',
        '[[hooks.PostToolUse.hooks]]',
        'type = "command"',
        'command = "echo feedback"',
      ].join('\n'),
    });
    expect(readNormalizedHooks(codexToml)).toMatchObject({
      toolId: 'codex',
      gateEvents: ['PreToolUse'],
      feedbackEvents: ['PostToolUse'],
      commands: [
        { command: '/usr/bin/policy-check', args: [] },
        { command: 'echo feedback', args: [] },
      ],
      structuralErrors: [],
    });

    const codexWithoutHooks = fakeContext({ '.codex/config.toml': 'model = "gpt-5-codex"\n' });
    expect(collectHookConfigs(codexWithoutHooks)).toEqual([]);
  });

  test('validates Copilot command, HTTP, prompt, and malformed hook handlers', () => {
    const ctx = fakeContext({
      '.github/hooks/handlers.json': JSON.stringify({
        version: 1,
        hooks: {
          preToolUse: [
            { exec: 'run-exec' },
            { powershell: 'run-powershell' },
            { type: 'http', url: 'https://example.test/hook' },
            { type: 'prompt', prompt: 'Review the change' },
            { type: 'http' },
            { type: 'prompt' },
            { type: 'command', args: 'invalid' },
            { type: 'unsupported' },
            null,
          ],
          postToolUse: [],
        },
      }),
    });
    expect(readNormalizedHooks(ctx)).toMatchObject({
      toolId: 'copilot',
      handlerCount: 4,
      commands: [
        { command: 'run-exec', args: [] },
        { command: 'run-powershell', args: [] },
      ],
      structuralErrors: [
        'preToolUse contains an HTTP handler without a URL.',
        'preToolUse contains a prompt handler without a prompt.',
        'preToolUse contains an invalid command handler.',
        'preToolUse contains an unsupported hook type.',
        'preToolUse contains a non-object handler.',
        'postToolUse handlers must be a non-empty array.',
      ],
    });
  });

  test('handles Codex TOML values, comments, repeated groups, and invalid lines', () => {
    const ctx = fakeContext({
      '.codex/config.toml': [
        '# before the hook tables',
        'invalid line',
        '[[hooks.Notification.hooks]]',
        'type = "command" # trailing comment outside string',
        'command = "echo \\"quoted\\" # literal"',
        'args = ["one", "two"]',
        'matcher = ["*.ts", "*.tsx"]',
        'enabled = true',
        'disabled = false',
        'timeout = 2.5',
        'unknown = bareword',
        '[[hooks.Notification]]',
        "matcher = 'Bash'",
        '[[hooks.Notification.hooks]]',
        'type = "prompt"',
        'prompt = "Explain the change"',
      ].join('\n'),
    });
    expect(readNormalizedHooks(ctx)).toMatchObject({
      toolId: 'codex',
      events: ['Notification'],
      handlerCount: 2,
      commands: [{ command: 'echo "quoted" # literal', args: ['one', 'two'] }],
      structuralErrors: [],
    });
  });

  test('accepts all 31 documented Claude Code events', async () => {
    expect(claudeEvents).toHaveLength(31);
    const hooks = Object.fromEntries(
      claudeEvents.map((event) => [event, [{ hooks: [{ type: 'command', command: 'echo ok' }] }]]),
    );
    const outcome = (await check('HKS-02')).run(
      fakeContext({ '.claude/settings.json': JSON.stringify({ hooks }) }),
    );
    expect(outcome.passed).toBe(true);
    expect(outcome.warnings).toEqual([]);
  });

  test('accepts command, http, mcp_tool, prompt, and agent handlers', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              hooks: [
                { type: 'command', command: 'node', args: [] },
                { type: 'http', url: 'https://example.test/hook' },
                { type: 'mcp_tool', server: 'security', tool: 'scan' },
                { type: 'prompt', prompt: 'Review $ARGUMENTS' },
                { type: 'agent', prompt: 'Verify $ARGUMENTS' },
              ],
            },
          ],
        },
      }),
    });
    expect((await check('HKS-02')).run(ctx).passed).toBe(true);
  });

  test('rejects empty events and handlers missing required fields', async () => {
    const empty = fakeContext({
      '.claude/settings.json': JSON.stringify({ hooks: { PreToolUse: [] } }),
    });
    expect((await check('HKS-02')).run(empty).passed).toBe(false);

    const invalidHandlers = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              hooks: [
                { type: 'command' },
                { type: 'http' },
                { type: 'mcp_tool', server: 'security' },
                { type: 'prompt' },
                { type: 'agent' },
              ],
            },
          ],
        },
      }),
    });
    expect((await check('HKS-02')).run(invalidHandlers).passed).toBe(false);
  });

  test('HKS-05 passes when only valid non-command handlers are selected', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: 'http', url: 'https://example.test/hook' }] }] },
      }),
    });
    const outcome = (await check('HKS-05')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('no repository scripts');
  });

  test('HKS-05 validates executable and every path-bearing argument', async () => {
    const settings = (secondArg: string) =>
      JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              hooks: [
                {
                  type: 'command',
                  command: '${CLAUDE_PROJECT_DIR}/.claude/hooks/runner.js',
                  args: ['.claude/hooks/policy.json', `--config=${secondArg}`],
                },
              ],
            },
          ],
        },
      });
    const files = {
      '.claude/hooks/runner.js': '// present',
      '.claude/hooks/policy.json': '{}',
      '.claude/hooks/extra.json': '{}',
    };
    const passing = fakeContext({ '.claude/settings.json': settings('.claude/hooks/extra.json'), ...files });
    expect((await check('HKS-05')).run(passing).passed).toBe(true);

    const failing = fakeContext({
      '.claude/settings.json': settings('.claude/hooks/missing.json'),
      ...files,
    });
    const outcome = (await check('HKS-05')).run(failing);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).toContain('.claude/hooks/missing.json');
  });

  test.each([
    [
      'one leading environment assignment',
      'HOOK_CONF=./.cursor/hooks/guard.js node .cursor/hooks/guard.js',
      true,
    ],
    [
      'multiple leading environment assignments',
      'HOOK_CONF=./.cursor/hooks/guard.js DEBUG=1 node .cursor/hooks/guard.js',
      true,
    ],
    [
      'a missing script after environment assignments',
      'HOOK_CONF=./.cursor/hooks/guard.js node .cursor/hooks/missing.js',
      false,
    ],
  ])('HKS-05 ignores %s while checking the actual command', async (_label, command, expected) => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command }] },
      }),
      '.cursor/hooks/guard.js': '// present',
    });

    expect((await check('HKS-05')).run(ctx).passed).toBe(expected);
  });

  test('HKS-05 does not treat a declared output file as a missing input script', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              hooks: [
                {
                  type: 'command',
                  command: 'node',
                  args: ['.cursor/hooks/guard.js', '--output', './reports/result.json'],
                },
              ],
            },
          ],
        },
      }),
      '.cursor/hooks/guard.js': '// present',
    });

    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test('HKS-05 still validates a missing script with a separate output option', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              hooks: [
                {
                  type: 'command',
                  command: 'node',
                  args: ['.cursor/hooks/missing.js', '--output', './reports/result.json'],
                },
              ],
            },
          ],
        },
      }),
    });

    expect((await check('HKS-05')).run(ctx).passed).toBe(false);
  });

  test('resolves project-prefixed paths to physical files under a native root', async () => {
    const ctx = fakeContext(
      {
        'settings.json': JSON.stringify({
          hooks: {
            PreToolUse: [
              {
                hooks: [
                  {
                    type: 'command',
                    command: 'node',
                    args: ['${CLAUDE_PROJECT_DIR}/.claude/hooks/guard.js'],
                  },
                ],
              },
            ],
          },
        }),
        'hooks/guard.js': '// present',
      },
      '/repo/.claude',
    );
    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test('does not require external plugin-root scripts to be committed in the repository', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              hooks: [
                {
                  type: 'command',
                  command: '${CLAUDE_PLUGIN_ROOT}/scripts/check.sh',
                  args: ['$HOME/shared/policy.json'],
                },
              ],
            },
          ],
        },
      }),
    });
    const outcome = (await check('HKS-05')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('nothing to resolve');
  });
});

describe('vendor path coverage (#179)', () => {
  test('nested Cursor rule folders count as rules', () => {
    const ctx = fakeContext({
      '.cursor/rules/root.mdc': '---\ndescription: root\n---\n',
      '.cursor/rules/frontend/components.mdc': '---\ndescription: ui\n---\n',
      '.cursor/rules/frontend/notes.md': 'not a rule',
    });
    expect(collectRules(ctx).map((a) => [a.path, a.toolId])).toEqual([
      ['.cursor/rules/frontend/components.mdc', 'cursor'],
      ['.cursor/rules/root.mdc', 'cursor'],
    ]);
  });

  test('nested OpenCode agents count as subagents', () => {
    const ctx = fakeContext({ '.opencode/agents/team/reviewer.md': '# Reviewer' });
    expect(collectSubagents(ctx).map((a) => [a.path, a.toolId])).toEqual([
      ['.opencode/agents/team/reviewer.md', 'opencode'],
    ]);
  });

  test('Cline workflows count as commands, not rules', () => {
    const ctx = fakeContext({
      '.cline/workflows/release.md': '# Release',
      '.clinerules/workflows/deploy.md': '# Deploy',
      '.clinerules/style.md': '# Style',
    });
    expect(collectCommands(ctx).map((a) => [a.path, a.toolId])).toEqual([
      ['.cline/workflows/release.md', 'cline'],
      ['.clinerules/workflows/deploy.md', 'cline'],
    ]);
    expect(collectRules(ctx).map((a) => a.path)).toEqual(['.clinerules/style.md']);
  });

  test('shared .agents/skills is attributed to Cline too', () => {
    const tools = detectHarnesses(fakeContext({ '.agents/skills/review/SKILL.md': '# Review' }));
    expect(tools).toContain('cline');
  });

  test('legacy .windsurf/skills counts as a Devin Local skill', () => {
    const ctx = fakeContext({ '.windsurf/skills/review/SKILL.md': '# Review' });
    expect(collectSkills(ctx).map((a) => [a.path, a.toolId])).toEqual([
      ['.windsurf/skills/review/SKILL.md', 'devin'],
    ]);
    expect(detectHarnesses(ctx)).toEqual(['devin']);
  });

  test('Continue PR checks identify Continue without counting as artifacts', () => {
    for (const file of ['.continue/checks/security.md', '.agents/checks/security.md']) {
      const ctx = fakeContext({ [file]: '---\nname: Security\ndescription: x\n---\n' });
      expect(detectHarnesses(ctx)).toEqual(['continue']);
      expect(collectCommands(ctx)).toEqual([]);
      expect(collectRules(ctx)).toEqual([]);
    }
    expect(detectHarnesses(fakeContext({ '.continue/checks/nested/x.md': '' }))).toEqual([]);
  });
});

describe('Command Code hook matchers', () => {
  test('warns when Stop or SessionStart sets a matcher, because Command Code never fires those hooks', () => {
    const ctx = fakeContext({
      '.commandcode/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [{ matcher: 'shell', hooks: [{ type: 'command', command: 'echo gate' }] }],
          Stop: [{ matcher: 'shell', hooks: [{ type: 'command', command: 'echo stop' }] }],
        },
      }),
    });
    const hooks = readNormalizedHooks(ctx);
    expect(hooks?.eventWarnings.map((w) => w.code)).toEqual(['hook-matcher-never-fires']);
    expect(hooks?.gateEvents).toEqual(['PreToolUse']);
  });
});
