import { describe, expect, test } from 'vitest';
import { ALL_CHECKS } from '../src/checks/index.js';
import { detectEcosystems } from '../src/checks/sensors.js';
import { detectHarnesses, type HarnessArtifact } from '../src/harness/collectors.js';
import { countRuleScopes, ruleHasValidFrontmatter, ruleIsScoped } from '../src/harness/frontmatter.js';
import { readNormalizedHooks } from '../src/harness/hooks.js';
import type { ToolId } from '../src/harness/registry.js';
import { buildReportFromScanContext } from '../src/score.js';
import { check, fakeContext } from './helpers.js';

const ruleFrontmatter = (body: string) => `---\n${body}\n---\n`;

describe('rule activation metadata', () => {
  test.each([
    ['.continue/rules/review.md', 'continue', null, true],
    ['.claude/rules/review.md', 'claude-code', null, true],
    ['docs/AGENTS.md', 'cursor', null, true],
    ['.cursor/rules/review.mdc', 'cursor', ruleFrontmatter('globs: src/**'), true],
    ['.windsurf/rules/review.md', 'windsurf', ruleFrontmatter('trigger: glob'), true],
    ['.clinerules/review.md', 'cline', ruleFrontmatter('paths: src/**'), true],
    ['.cline/rules/review.md', 'cline', null, true],
    ['.github/copilot-instructions.md', 'copilot', null, true],
    ['.rules', 'zed', null, true],
    ['.devin/global_rules.md', 'devin', null, true],
    ['.devin/rules/review.md', 'devin', ruleFrontmatter('globs: src/**'), true],
    ['.github/instructions/review.md', 'copilot', ruleFrontmatter('applyTo: src/**'), true],
    ['.continue/rules/custom.md', 'continue', ruleFrontmatter('description: applies'), true],
    ['.agent/rules/review.md', 'antigravity', ruleFrontmatter('globs: src/**'), true],
    ['.codex/rules/review.md', 'codex', ruleFrontmatter('description: applies'), true],
    ['.cursor/rules/review.mdc', 'cursor', 'plain text', false],
    ['.clinerules/review.md', 'cline', ruleFrontmatter('paths: ""'), false],
    ['.github/instructions/review.md', 'copilot', ruleFrontmatter('applyTo: ""'), false],
    ['.codex/rules/review.md', 'codex', ruleFrontmatter('name: review'), false],
  ] as const)('validates activation metadata for %s (%s)', (path, tool, content, expected) => {
    expect(ruleHasValidFrontmatter(path, tool, content)).toBe(expected);
  });

  test.each([
    ['.cursor/rules/review.mdc', 'cursor', ruleFrontmatter('globs: src/**'), [], true],
    ['.windsurf/rules/review.md', 'windsurf', ruleFrontmatter('trigger: src/**'), [], true],
    ['.windsurf/rules/review.md', 'windsurf', ruleFrontmatter('trigger: always-on'), [], false],
    ['.clinerules/review.md', 'cline', ruleFrontmatter('paths: src/**'), [], true],
    ['.clinerules/review.md', 'cline', ruleFrontmatter('paths: x'), [], false],
    ['.devin/rules/review.md', 'devin', ruleFrontmatter('trigger: glob'), [], true],
    ['.devin/rules/review.md', 'devin', ruleFrontmatter('trigger: always-on'), [], false],
    ['.github/instructions/review.md', 'copilot', ruleFrontmatter('applyTo: src/**'), [], true],
    ['.claude/rules/review.md', 'claude-code', ruleFrontmatter('paths:\n  - src/**'), [], true],
    ['.claude/rules/review.md', 'claude-code', ruleFrontmatter('description: always'), [], false],
    ['.continue/rules/a.md', 'continue', null, [{ toolId: 'continue' }], false],
    ['.continue/rules/a.md', 'continue', null, [{ toolId: 'continue' }, { toolId: 'continue' }], true],
    ['.agent/rules/review.md', 'antigravity', ruleFrontmatter('trigger: src/**'), [], true],
    ['.agent/rules/review.md', 'antigravity', ruleFrontmatter('trigger: always on'), [], false],
    ['.zed/rules/review.md', 'zed', ruleFrontmatter('description: rule'), [], false],
    ['docs/AGENTS.md', 'cursor', null, [], true],
  ] as const)('counts scope for %s (%s)', (path, tool, content, rules, expected) => {
    expect(ruleIsScoped(path, tool, content, rules as HarnessArtifact[])).toBe(expected);
  });

  test('counts scoped, always-on, and auto-loaded rules', () => {
    const rules = [
      '.cursor/rules/scoped.mdc',
      '.cursor/rules/always.mdc',
      '.claude/rules/implicit.md',
      '.continue/rules/one.md',
      '.continue/rules/two.md',
    ].map((path, i) => ({
      path,
      canonicalPath: path,
      nativeDepth: 0,
      toolId: (i < 2 ? 'cursor' : i === 2 ? 'claude-code' : 'continue') as ToolId,
      kind: 'rules' as const,
    }));
    const contents = new Map([
      [rules[0]!.path, ruleFrontmatter('globs: src/**')],
      [rules[1]!.path, ruleFrontmatter('alwaysApply: true')],
      [rules[3]!.path, null],
      [rules[4]!.path, null],
    ]);

    expect(countRuleScopes(rules, (path) => contents.get(path) ?? null)).toEqual({ scoped: 3, alwaysOn: 2 });
  });
});

describe('context checks', () => {
  test('CTX-01 fails with no AGENTS.md or CLAUDE.md', async () => {
    const ctx = fakeContext({});
    expect((await check('CTX-01')).run(ctx).passed).toBe(false);
  });

  test('CTX-01 passes when AGENTS.md exists', async () => {
    const ctx = fakeContext({ 'AGENTS.md': '# Hi' });
    expect((await check('CTX-01')).run(ctx).passed).toBe(true);
  });

  test('CTX-02 does not count # comments inside code fences as headings', async () => {
    const filler = Array.from({ length: 20 }, (_, i) => `Line ${i}`).join('\n');
    const fenced = `Notes\n\n\`\`\`bash\n# install\nnpm ci\n# test\nnpm test\n\`\`\`\n\n~~~sh\n# lint\n~~~\n${filler}\n`;
    const result = (await check('CTX-02')).run(fakeContext({ 'AGENTS.md': fenced }));
    expect(result).toMatchObject({ passed: false, evidence: expect.stringContaining('0 headings') });

    const real = `# Setup\n\n\`\`\`bash\n# install\nnpm ci\n\`\`\`\n\n## Test\n${filler}\n`;
    expect((await check('CTX-02')).run(fakeContext({ 'AGENTS.md': real }))).toMatchObject({
      passed: true,
      evidence: expect.stringContaining('2 headings'),
    });
  });

  test('CTX-02 fails on a thin AGENTS.md', async () => {
    const ctx = fakeContext({ 'AGENTS.md': '# Hi\nuse good code\n' });
    expect((await check('CTX-02')).run(ctx).passed).toBe(false);
  });

  describe('CTX-02 follows a file that only points to another instruction file', () => {
    const body = `# Guide\n\n## Commands\n${Array.from({ length: 20 }, (_, i) => `- step ${i}`).join('\n')}\n`;
    const pointers: Array<[string, Record<string, string>]> = [
      [
        'AGENTS.md linking to CLAUDE.md',
        { 'AGENTS.md': 'See [CLAUDE.md](./CLAUDE.md).\n', 'CLAUDE.md': body },
      ],
      [
        'AGENTS.md with a bare name',
        { 'AGENTS.md': '# Agents\n\nInstructions live in CLAUDE.md.\n', 'CLAUDE.md': body },
      ],
      ['AGENTS.md importing with @', { 'AGENTS.md': '@CLAUDE.md\n', 'CLAUDE.md': body }],
      ['CLAUDE.md importing AGENTS.md', { 'AGENTS.md': body, 'CLAUDE.md': '@AGENTS.md\n' }],
    ];
    for (const [name, files] of pointers) {
      test(name, async () => {
        const ctx = fakeContext(files);
        expect((await check('CTX-02')).run(ctx).passed).toBe(true);
      });
    }

    test('a thin AGENTS.md that points nowhere still fails', async () => {
      const ctx = fakeContext({ 'AGENTS.md': '# Hi\nuse good code\n', 'CLAUDE.md': body });
      expect((await check('CTX-02')).run(ctx).passed).toBe(false);
    });

    test('a pointer to a missing file or to itself is not followed', async () => {
      expect((await check('CTX-02')).run(fakeContext({ 'AGENTS.md': 'See CLAUDE.md\n' })).passed).toBe(false);
      expect((await check('CTX-02')).run(fakeContext({ 'AGENTS.md': 'This is AGENTS.md\n' })).passed).toBe(
        false,
      );
    });

    test('pointer cycles end', async () => {
      const ctx = fakeContext({ 'AGENTS.md': '@CLAUDE.md\n', 'CLAUDE.md': '@AGENTS.md\n' });
      expect((await check('CTX-02')).run(ctx).passed).toBe(false);
    });

    test('evidence names the pointer and its target', async () => {
      const ctx = fakeContext({ 'AGENTS.md': '@CLAUDE.md\n', 'CLAUDE.md': body });
      expect((await check('CTX-02')).run(ctx).evidence).toContain('AGENTS.md points to CLAUDE.md');
    });
  });

  test('CTX-03 fails with no rules under .cursor/rules/', async () => {
    const ctx = fakeContext({});
    expect((await check('CTX-03')).run(ctx).passed).toBe(false);
  });

  test('CTX-03 passes with at least one .mdc rule', async () => {
    const ctx = fakeContext({ '.cursor/rules/style.mdc': '---\ndescription: x\n---\nbody' });
    expect((await check('CTX-03')).run(ctx).passed).toBe(true);
  });

  test('CTX-03 passes with a Windsurf rule file', async () => {
    const ctx = fakeContext({
      '.windsurf/rules/style.md': '---\ndescription: x\ntrigger: src/**\n---\nbody',
    });
    expect((await check('CTX-03')).run(ctx).passed).toBe(true);
  });

  test('CTX-04 passes with Windsurf trigger frontmatter', async () => {
    const ctx = fakeContext({
      '.windsurf/rules/api.md': '---\ndescription: API\ntrigger: src/api/**\n---\nbody',
    });
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
  });

  test('CTX-05 passes when a Cline rule uses paths scoping', async () => {
    const ctx = fakeContext({
      '.clinerules/core.md': '---\npaths: ["**"]\n---\ncore',
      '.clinerules/http.md': '---\npaths: ["src/app.js"]\n---\nhttp',
    });
    expect((await check('CTX-05')).run(ctx).passed).toBe(true);
  });

  test('CTX-08 passes when .cursorrules exists alongside modern rules', async () => {
    const ctx = fakeContext({
      '.cursorrules': 'legacy',
      '.windsurf/rules/modern.md': '---\ndescription: x\ntrigger: src/**\n---\nbody',
    });
    expect((await check('CTX-08')).run(ctx).passed).toBe(true);
  });

  test('CTX-04 rejects rules without frontmatter', async () => {
    const ctx = fakeContext({ '.cursor/rules/naked.mdc': 'Just some prose, no frontmatter.' });
    expect((await check('CTX-04')).run(ctx).passed).toBe(false);
  });

  test('CTX-05 fails when every rule is always-on with none scoped', async () => {
    const ctx = fakeContext({
      '.cursor/rules/a.mdc': '---\nalwaysApply: true\n---\na',
      '.cursor/rules/b.mdc': '---\nalwaysApply: true\n---\nb',
    });
    expect((await check('CTX-05')).run(ctx).passed).toBe(false);
  });

  test('CTX-05 passes when at least one rule is glob-scoped', async () => {
    const ctx = fakeContext({
      '.cursor/rules/a.mdc': '---\nalwaysApply: true\n---\na',
      '.cursor/rules/b.mdc': '---\nglobs: src/**\n---\nb',
    });
    expect((await check('CTX-05')).run(ctx).passed).toBe(true);
  });

  test('CTX-06 flags a 600-line rule', async () => {
    const ctx = fakeContext({
      '.cursor/rules/huge.mdc': `---\ndescription: x\n---\n${'line\n'.repeat(600)}`,
    });
    expect((await check('CTX-06')).run(ctx).passed).toBe(false);
  });

  test('CTX-07 fails with no README.md', async () => {
    const ctx = fakeContext({});
    expect((await check('CTX-07')).run(ctx).passed).toBe(false);
  });

  test('CTX-07 passes when README.md exists', async () => {
    const ctx = fakeContext({ 'README.md': '# Project' });
    expect((await check('CTX-07')).run(ctx).passed).toBe(true);
  });

  test('CTX-08 flags legacy .cursorrules', async () => {
    const ctx = fakeContext({ '.cursorrules': 'old style' });
    expect((await check('CTX-08')).run(ctx).passed).toBe(false);
  });
});

describe('skills checks', () => {
  test('SKL-01 fails with no SKILL.md anywhere', async () => {
    const ctx = fakeContext({});
    expect((await check('SKL-01')).run(ctx).passed).toBe(false);
  });

  test('SKL-01 passes with at least one SKILL.md', async () => {
    const ctx = fakeContext({
      '.cursor/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: short\n---\n',
    });
    expect((await check('SKL-01')).run(ctx).passed).toBe(true);
  });

  test('SKL-01 passes with a Claude Code skill', async () => {
    const ctx = fakeContext({
      '.claude/skills/release/SKILL.md': '---\nname: release\ndescription: x\n---\n',
    });
    expect((await check('SKL-01')).run(ctx).passed).toBe(true);
  });

  test('Devin skills pass SKL-01/02/04 without counting as SKL-03 commands', async () => {
    const ctx = fakeContext({
      '.devin/skills/review/SKILL.md':
        '---\nname: review\ndescription: Use when reviewing changes with deterministic project checks.\n---\nbody',
    });
    const outcomes = await Promise.all(
      ['SKL-01', 'SKL-02', 'SKL-03', 'SKL-04'].map(async (id) => (await check(id)).run(ctx)),
    );
    expect(outcomes.map((outcome) => outcome.passed)).toEqual([true, true, false, true]);
    expect(outcomes[0]?.evidence).toContain('(devin)');
  });

  test('Devin skills without frontmatter still fail metadata checks', async () => {
    const ctx = fakeContext({ '.devin/skills/review/SKILL.md': '# Review\nNo frontmatter.' });
    expect((await check('SKL-01')).run(ctx).passed).toBe(true);
    expect((await check('SKL-02')).run(ctx).passed).toBe(false);
    expect((await check('SKL-04')).run(ctx).passed).toBe(false);
  });

  test('SKL-02 fails when a skill is missing name/description frontmatter', async () => {
    const ctx = fakeContext({ '.cursor/skills/deploy/SKILL.md': '# Deploy\nNo frontmatter.' });
    expect((await check('SKL-02')).run(ctx).passed).toBe(false);
  });

  test('SKL-02 passes when every skill declares name and description', async () => {
    const ctx = fakeContext({
      '.cursor/skills/deploy/SKILL.md':
        '---\nname: deploy\ndescription: Use when deploying the app to production.\n---\nbody',
    });
    expect((await check('SKL-02')).run(ctx).passed).toBe(true);
  });

  test('SKL-02, SKL-04 and AGT-02 read a description written over several lines', async () => {
    const wrapped =
      '---\nname: deploy\ndescription:\n  Use when deploying the app\n  to production.\n---\nbody';
    const ctx = fakeContext({
      '.claude/skills/deploy/SKILL.md': wrapped,
      '.claude/agents/deployer.md': wrapped,
    });
    expect((await check('SKL-02')).run(ctx).passed).toBe(true);
    expect((await check('SKL-04')).run(ctx).passed).toBe(true);
    expect((await check('AGT-02')).run(ctx).passed).toBe(true);
  });

  test('SKL-04 does not count an indented YAML comment toward a description', async () => {
    const ctx = fakeContext({
      '.claude/skills/deploy/SKILL.md':
        '---\nname: deploy\ndescription: Deploy\n  # Internal clarification about the release checklist.\n---\nbody',
    });
    expect((await check('SKL-02')).run(ctx).passed).toBe(true);
    expect((await check('SKL-04')).run(ctx).passed).toBe(false);
  });

  test('SKL-03 fails with no .cursor/commands/*.md', async () => {
    const ctx = fakeContext({});
    expect((await check('SKL-03')).run(ctx).passed).toBe(false);
  });

  test('SKL-03 passes with at least one slash command', async () => {
    const ctx = fakeContext({ '.cursor/commands/release.md': '# /release' });
    expect((await check('SKL-03')).run(ctx).passed).toBe(true);
  });

  test('SKL-03 passes with a Windsurf workflow', async () => {
    const ctx = fakeContext({ '.windsurf/workflows/audit.md': '# /audit' });
    expect((await check('SKL-03')).run(ctx).passed).toBe(true);
  });

  test('SKL-04 fails when a skill description is under 40 characters', async () => {
    const ctx = fakeContext({
      '.cursor/skills/deploy/SKILL.md': '---\nname: deploy\ndescription: short\n---\n',
    });
    expect((await check('SKL-04')).run(ctx).passed).toBe(false);
  });

  test('SKL-04 passes when every skill description is 40+ characters', async () => {
    const ctx = fakeContext({
      '.cursor/skills/deploy/SKILL.md':
        '---\nname: deploy\ndescription: Use when deploying the app to production.\n---\nbody',
    });
    expect((await check('SKL-04')).run(ctx).passed).toBe(true);
  });
});

describe('hook checks', () => {
  const devinCommand = (command = 'echo ok') => [{ hooks: [{ type: 'command', command }] }];
  const devinPythonCommand = (script: string) =>
    `python -c "import os, runpy; runpy.run_path(os.path.join(os.environ['DEVIN_PROJECT_DIR'], '.devin', 'hooks', '${script}'), run_name='__main__')"`;

  test('HKS-01 and HKS-02 accept standalone Devin events without a wrapper or version', async () => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({ PreToolUse: devinCommand() }),
    });
    expect((await check('HKS-01')).run(ctx).passed).toBe(true);
    expect((await check('HKS-02')).run(ctx).passed).toBe(true);
    expect(readNormalizedHooks(ctx)?.versionRequirement).toBe('not-required');
  });

  test('HKS-01 accepts Devin hooks nested under .devin/config.json', async () => {
    const ctxWithoutHooks = fakeContext({
      '.devin/config.json': JSON.stringify({ model: 'default' }),
    });
    expect((await check('HKS-01')).run(ctxWithoutHooks).passed).toBe(false);
    const ctxWithHooks = fakeContext({
      '.devin/config.json': JSON.stringify({ hooks: { PreToolUse: devinCommand() } }),
    });
    expect((await check('HKS-01')).run(ctxWithHooks).passed).toBe(true);
    expect(readNormalizedHooks(ctxWithHooks)?.source).toBe('.devin/config.json');
  });

  test('HKS-01 preserves Devin ownership and version policy for invalid JSON', async () => {
    const ctx = fakeContext({ '.devin/hooks.v1.json': '{ not json' });
    const normalized = readNormalizedHooks(ctx);
    expect(normalized?.toolId).toBe('devin');
    expect(normalized?.versionRequirement).toBe('not-required');
    expect(normalized?.structuralErrors).toEqual(['Hook configuration is not valid JSON.']);
    expect((await check('HKS-01')).run(ctx).passed).toBe(false);
  });

  test('HKS-01 treats a valid non-object Devin root as a structural error', async () => {
    const ctx = fakeContext({ '.devin/hooks.v1.json': 'null' });
    const normalized = readNormalizedHooks(ctx);
    expect(normalized?.versionRequirement).toBe('not-required');
    expect(normalized?.structuralErrors).toEqual(['The root value must be an event map object.']);
    expect((await check('HKS-01')).run(ctx).passed).toBe(false);
  });

  test('HKS-02 accepts every documented Devin event without warnings', async () => {
    const events = [
      'PreToolUse',
      'PostToolUse',
      'PermissionRequest',
      'UserPromptSubmit',
      'Stop',
      'PostCompaction',
      'SessionStart',
      'SessionEnd',
    ];
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify(
        Object.fromEntries(events.map((event) => [event, devinCommand()])),
      ),
    });
    const outcome = (await check('HKS-02')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.warnings).toEqual([]);
  });

  test('HKS-02 preserves points for a structurally valid future Devin event and emits a warning', async () => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({ FutureLifecycleEvent: devinCommand() }),
    });
    const outcome = (await check('HKS-02')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('FutureLifecycleEvent');
    expect(outcome.warnings).toEqual([
      expect.objectContaining({ code: 'unknown-hook-event', source: '.devin/hooks.v1.json' }),
    ]);
  });

  test.each([
    ['empty matcher groups', { PreToolUse: [] }],
    ['non-object matcher groups', { PreToolUse: [null] }],
    ['empty hooks arrays', { PreToolUse: [{ hooks: [] }] }],
    ['non-object handlers', { PreToolUse: [{ hooks: [null] }] }],
    ['handlers without a type', { PreToolUse: [{ hooks: [{ command: 'echo invalid' }] }] }],
    ['unknown handler types', { PreToolUse: [{ hooks: [{ type: 'http', url: 'https://example.test' }] }] }],
    ['command handlers without command', { PreToolUse: [{ hooks: [{ type: 'command' }] }] }],
    ['prompt handlers without prompt', { PreToolUse: [{ hooks: [{ type: 'prompt' }] }] }],
  ])('HKS-02 rejects Devin %s', async (_label, hooks) => {
    const ctx = fakeContext({ '.devin/hooks.v1.json': JSON.stringify(hooks) });
    expect((await check('HKS-02')).run(ctx).passed).toBe(false);
  });

  test('HKS-02 accepts documented optional Devin matcher and timeout fields', async () => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({
        PreToolUse: [
          {
            matcher: '^exec$',
            hooks: [
              { type: 'command', command: 'echo ok', timeout: 5 },
              { type: 'prompt', prompt: 'Review this operation.', timeout: 10 },
            ],
          },
        ],
      }),
    });
    expect((await check('HKS-02')).run(ctx).passed).toBe(true);
  });

  test('HKS-05 does not invent a script path for a Devin prompt handler', async () => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({
        UserPromptSubmit: [{ hooks: [{ type: 'prompt', prompt: 'Review the prompt.' }] }],
      }),
    });
    const outcome = (await check('HKS-05')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('no repository scripts');
  });

  test('HKS-01 fails on invalid JSON', async () => {
    const ctx = fakeContext({ '.cursor/hooks.json': '{ not json' });
    const outcome = (await check('HKS-01')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.warnings).toEqual([
      expect.objectContaining({ code: 'invalid-hook-config', source: '.cursor/hooks.json' }),
    ]);
  });

  test('HKS-02 preserves points for structurally valid future events and emits a warning', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({ version: 1, hooks: { onFileSave: [{ command: 'x' }] } }),
    });
    const outcome = (await check('HKS-02')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('onFileSave');
    expect(outcome.warnings).toEqual([
      expect.objectContaining({ code: 'unknown-hook-event', source: '.cursor/hooks.json' }),
    ]);
  });

  test('HKS-05 flags hook scripts that do not exist', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: './.cursor/hooks/missing.sh' }] },
      }),
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(false);
  });

  test('HKS-05 resolves backslash-style Windows paths when the script exists', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'node .cursor\\hooks\\guard.js' }] },
      }),
      '.cursor/hooks/guard.js': '// present',
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test('HKS-05 flags backslash-style paths when the script is actually missing', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'node .cursor\\hooks\\missing.js' }] },
      }),
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(false);
  });

  test('HKS-05 resolves a quoted path with trailing arguments', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: '"./.cursor/hooks/guard.sh" --arg' }] },
      }),
      '.cursor/hooks/guard.sh': '#!/bin/sh',
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test('HKS-05 resolves the unbraced $VAR form (Claude Code) when the script exists', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          SessionStart: [
            { hooks: [{ type: 'command', command: '$CLAUDE_PROJECT_DIR/.claude/hooks/setup.sh' }] },
          ],
        },
      }),
      '.claude/hooks/setup.sh': '#!/bin/sh',
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test('HKS-05 flags the unbraced $VAR form when the script is actually missing', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          SessionStart: [
            { hooks: [{ type: 'command', command: '$CLAUDE_PROJECT_DIR/.claude/hooks/missing.sh' }] },
          ],
        },
      }),
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(false);
  });

  test('HKS-05 treats a node_modules/.bin/ command as resolved without requiring it committed', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              matcher: 'Bash',
              hooks: [
                { type: 'command', command: '${CLAUDE_PROJECT_DIR}/node_modules/.bin/block-no-verify' },
              ],
            },
          ],
        },
      }),
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test.each([
    '${DEVIN_PROJECT_DIR}/.devin/hooks/guard.py',
    '$DEVIN_PROJECT_DIR/.devin/hooks/guard.py',
    '$DEVIN_PROJECT_DIR\\.devin\\hooks\\guard.py',
  ])('HKS-05 resolves a Devin project path when the script exists: %s', async (command) => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({ PreToolUse: devinCommand(command) }),
      '.devin/hooks/guard.py': '# present',
    });
    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test('HKS-05 resolves canonical Devin os.path.join commands without executing Python', async () => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({
        PreToolUse: devinCommand(devinPythonCommand('guard.py')),
      }),
      '.devin/hooks/guard.py': '# present',
    });
    const outcome = (await check('HKS-05')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('1 repository path reference');
  });

  test('HKS-05 fails when a canonical Devin os.path.join script is absent', async () => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({
        PreToolUse: devinCommand(devinPythonCommand('missing.py')),
      }),
    });
    const outcome = (await check('HKS-05')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).toContain('.devin/hooks/missing.py');
  });

  test('HKS-05 ignores lookalike Devin os.path.join identifiers', async () => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({
        PreToolUse: devinCommand(
          `python -c "not_os.path.join(os.environ['DEVIN_PROJECT_DIR'], '.devin', 'hooks', 'missing.py')"`,
        ),
      }),
    });
    const outcome = (await check('HKS-05')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('nothing to resolve');
  });

  test.each(['PreToolUse', 'PermissionRequest'])('HKS-03 treats Devin %s as a gate', async (event) => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({ [event]: devinCommand() }),
    });
    expect((await check('HKS-03')).run(ctx).passed).toBe(true);
  });

  test.each(['PostToolUse', 'Stop'])('HKS-04 treats Devin %s as feedback', async (event) => {
    const ctx = fakeContext({
      '.devin/hooks.v1.json': JSON.stringify({ [event]: devinCommand() }),
    });
    expect((await check('HKS-04')).run(ctx).passed).toBe(true);
  });

  test.each(['PostCompaction', 'UserPromptSubmit', 'SessionStart', 'SessionEnd'])(
    'does not treat Devin %s as a gate or feedback event',
    async (event) => {
      const ctx = fakeContext({
        '.devin/hooks.v1.json': JSON.stringify({ [event]: devinCommand() }),
      });
      expect((await check('HKS-03')).run(ctx).passed).toBe(false);
      expect((await check('HKS-04')).run(ctx).passed).toBe(false);
    },
  );

  test('HKS-03 fails with no gate hook registered', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({ version: 1, hooks: { afterFileEdit: [{ command: 'x' }] } }),
    });
    expect((await check('HKS-03')).run(ctx).passed).toBe(false);
  });

  test('HKS-03 passes with a beforeShellExecution gate hook', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'x' }] },
      }),
    });
    expect((await check('HKS-03')).run(ctx).passed).toBe(true);
  });

  describe('HKS-03 declarative guardrails (#181)', () => {
    const run = async (files: Record<string, string>) => (await check('HKS-03')).run(fakeContext(files));

    test('passes on Claude Code permissions.deny without any hooks', async () => {
      const result = await run({
        '.claude/settings.json': JSON.stringify({
          permissions: { deny: ['Bash(rm -rf *)', 'Read(./.env)'] },
        }),
      });
      expect(result.passed).toBe(true);
      expect(result.evidence).toContain('.claude/settings.json: 2 permissions.deny rule(s)');
    });

    test('passes on Claude Code permissions.ask and on sandbox.enabled', async () => {
      expect(
        (await run({ '.claude/settings.json': '{"permissions":{"ask":["Bash(git push *)"]}}' })).passed,
      ).toBe(true);
      expect((await run({ '.claude/settings.json': '{"sandbox":{"enabled":true}}' })).passed).toBe(true);
    });

    test('ignores allow-only rules, empty lists and a disabled sandbox', async () => {
      const result = await run({
        '.claude/settings.json': JSON.stringify({
          permissions: { allow: ['Bash(npm test)'], deny: [], ask: [''] },
          sandbox: { enabled: false },
        }),
      });
      expect(result.passed).toBe(false);
      expect(result.evidence).toContain('no declarative permission or sandbox rules found');
    });

    test('ignores settings.local.json, which is personal and untracked', async () => {
      expect(
        (await run({ '.claude/settings.local.json': '{"permissions":{"deny":["Bash(rm *)"]}}' })).passed,
      ).toBe(false);
    });

    test('passes on a Codex forbidden or prompt prefix_rule, not on allow', async () => {
      const rule = (decision: string) =>
        `# guard\nprefix_rule(\n    pattern = ["git", "push"],\n    decision = "${decision}",\n)\n`;
      expect((await run({ '.codex/rules/default.rules': rule('forbidden') })).passed).toBe(true);
      expect((await run({ '.codex/rules/default.rules': rule('prompt') })).passed).toBe(true);
      expect((await run({ '.codex/rules/default.rules': rule('allow') })).passed).toBe(false);
      expect((await run({ '.codex/rules/default.rules': '# decision = "forbidden"\n' })).passed).toBe(false);
      const trailing = 'prefix_rule(pattern = ["ls"], decision = "allow")  # was decision = "forbidden"\n';
      expect((await run({ '.codex/rules/default.rules': trailing })).passed).toBe(false);
      const hashInString = 'prefix_rule(pattern = ["echo", "#x"], decision = "forbidden")\n';
      expect((await run({ '.codex/rules/default.rules': hashInString })).passed).toBe(true);
    });

    test('passes on OpenCode V2 permissions and V1 permission, including JSONC and agents', async () => {
      expect(
        (
          await run({
            'opencode.json': '{"permissions":[{"action":"shell","resource":"git push *","effect":"deny"}]}',
          })
        ).passed,
      ).toBe(true);
      expect(
        (
          await run({
            'opencode.jsonc':
              '{\n  // team rules\n  "permission": { "bash": { "rm *": "ask", "*": "allow" } },\n}',
          })
        ).passed,
      ).toBe(true);
      expect(
        (
          await run({
            'opencode.json':
              '{"agents":{"review":{"permissions":[{"action":"edit","resource":"*","effect":"deny"}]}}}',
          })
        ).passed,
      ).toBe(true);
      expect((await run({ 'opencode.json': '{"permission":{"edit":"allow"},"mcp":{}}' })).passed).toBe(false);
    });

    test('passes on Kiro project sandbox only when enabled', async () => {
      expect((await run({ '.kiro/settings/sandbox.json': '{"enabled":true}' })).passed).toBe(true);
      expect(
        (await run({ '.kiro/settings/sandbox.json': '{"networkAccess":"DEFAULT_BLOCKED"}' })).passed,
      ).toBe(false);
    });

    test('a gate hook wins the evidence; guardrails fill in when hooks have no gate', async () => {
      const hooks = JSON.stringify({ version: 1, hooks: { afterFileEdit: [{ command: 'x' }] } });
      const result = await run({
        '.cursor/hooks.json': hooks,
        '.claude/settings.json': '{"permissions":{"deny":["Bash(rm *)"]}}',
      });
      expect(result.passed).toBe(true);
      expect(result.evidence).toMatch(/^Declarative guardrail in \.claude\/settings\.json/);
    });

    test('recognizes guardrails when the tool-native directory is the scan root (#46)', async () => {
      const runAt = async (files: Record<string, string>, root: string) =>
        (await check('HKS-03')).run(fakeContext(files, root));

      const claude = await runAt(
        { 'settings.json': '{"permissions":{"deny":["Bash(rm *)"]}}' },
        '/repo/.claude',
      );
      expect(claude.passed).toBe(true);
      expect(claude.evidence).toContain('settings.json: 1 permissions.deny rule(s)');

      const codex = await runAt(
        { 'rules/default.rules': 'prefix_rule(pattern = ["git"], decision = "forbidden")\n' },
        '/repo/.codex',
      );
      expect(codex.passed).toBe(true);
      expect(codex.evidence).toContain('rules/default.rules');

      const kiro = await runAt({ 'settings/sandbox.json': '{"enabled":true}' }, '/repo/.kiro');
      expect(kiro.passed).toBe(true);
      expect(kiro.evidence).toContain('settings/sandbox.json');
    });

    test('does not treat a generic settings.json as a guardrail under an arbitrary root', async () => {
      const result = (await check('HKS-03')).run(
        fakeContext({ 'settings.json': '{"permissions":{"deny":["Bash(rm *)"]}}' }, '/repo/arbitrary'),
      );
      expect(result.passed).toBe(false);
    });

    test('malformed files never pass', async () => {
      expect((await run({ '.claude/settings.json': '{"permissions":{"deny":["x"]' })).passed).toBe(false);
      expect((await run({ 'opencode.json': 'not json' })).passed).toBe(false);
    });
  });

  test('HKS-04 fails with no feedback hook registered', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'x' }] },
      }),
    });
    expect((await check('HKS-04')).run(ctx).passed).toBe(false);
  });

  test('HKS-04 passes with an afterFileEdit feedback hook', async () => {
    const ctx = fakeContext({
      '.cursor/hooks.json': JSON.stringify({ version: 1, hooks: { afterFileEdit: [{ command: 'x' }] } }),
    });
    expect((await check('HKS-04')).run(ctx).passed).toBe(true);
  });

  test('HKS-01 passes with Claude Code settings.json hooks', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'x' }] }] },
      }),
    });
    expect((await check('HKS-01')).run(ctx).passed).toBe(true);
  });

  test('HKS-03 passes with Claude Code PreToolUse gate hook', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'x' }] }] },
      }),
    });
    expect((await check('HKS-03')).run(ctx).passed).toBe(true);
  });

  test('HKS-04 passes with Claude Code PostToolUse feedback hook', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'x' }] }],
          PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'y' }] }],
        },
      }),
    });
    expect((await check('HKS-04')).run(ctx).passed).toBe(true);
  });
});

describe('Antigravity, Cline and OpenCode hooks (#178)', () => {
  const runAll = async (ctx: ReturnType<typeof fakeContext>) =>
    Object.fromEntries(
      await Promise.all(
        ['HKS-01', 'HKS-02', 'HKS-03', 'HKS-04', 'HKS-05'].map(async (id) => [
          id,
          (await check(id)).run(ctx).passed,
        ]),
      ),
    );

  test('Antigravity named hooks score gate, feedback and scripts', async () => {
    const ctx = fakeContext({
      '.agents/hooks.json': JSON.stringify({
        'guard-shell': {
          PreToolUse: [
            {
              matcher: 'run_command',
              hooks: [{ type: 'command', command: './scripts/guard.sh', timeout: 10 }],
            },
          ],
        },
        'lint-after': {
          enabled: true,
          PostToolUse: [{ matcher: '*', hooks: [{ command: './scripts/lint.sh' }] }],
          Stop: [{ command: './scripts/lint.sh' }],
        },
      }),
      'scripts/guard.sh': '#!/bin/sh',
      'scripts/lint.sh': '#!/bin/sh',
    });
    expect(await runAll(ctx)).toEqual({
      'HKS-01': true,
      'HKS-02': true,
      'HKS-03': true,
      'HKS-04': true,
      'HKS-05': true,
    });
    const hooks = readNormalizedHooks(ctx);
    expect(hooks?.toolId).toBe('antigravity');
    expect(hooks?.gateEvents).toEqual(['PreToolUse']);
    expect(hooks?.feedbackEvents).toEqual(['PostToolUse', 'Stop']);
  });

  test('Antigravity disabled hooks register no events', async () => {
    const ctx = fakeContext({
      '.agents/hooks.json': JSON.stringify({
        off: { enabled: false, PreToolUse: [{ matcher: '', hooks: [{ command: 'echo' }] }] },
      }),
    });
    expect((await check('HKS-01')).run(ctx).passed).toBe(true);
    expect((await check('HKS-02')).run(ctx).passed).toBe(false);
    expect((await check('HKS-03')).run(ctx).passed).toBe(false);
  });

  test('Antigravity requires matcher groups on tool events, rejects bad handlers and warns on unknown events', () => {
    const wrapped = readNormalizedHooks(
      fakeContext({ '.agents/hooks.json': JSON.stringify({ g: { PreToolUse: [{ command: 'x' }] } }) }),
    );
    expect(wrapped?.structuralErrors.length).toBeGreaterThan(0);
    const badType = readNormalizedHooks(
      fakeContext({ '.agents/hooks.json': JSON.stringify({ g: { Stop: [{ type: 'http', url: 'x' }] } }) }),
    );
    expect(badType?.structuralErrors).toEqual(['Stop contains a handler with an unsupported type.']);
    const future = readNormalizedHooks(
      fakeContext({ '.agents/hooks.json': JSON.stringify({ g: { FutureEvent: [{ command: 'x' }] } }) }),
    );
    expect(future?.eventWarnings.map((warning) => warning.code)).toEqual(['unknown-hook-event']);
  });

  test('Cline hook files are events named after the file, in either hooks directory', async () => {
    for (const root of ['.cline', '.clinerules']) {
      const ctx = fakeContext({
        [`${root}/hooks/PreToolUse`]: '#!/bin/sh',
        [`${root}/hooks/PreToolUse.ps1`]: 'exit 0',
        [`${root}/hooks/TaskComplete`]: '#!/bin/sh',
        [`${root}/hooks/helper.sh`]: '#!/bin/sh',
      });
      expect(await runAll(ctx)).toEqual({
        'HKS-01': true,
        'HKS-02': true,
        'HKS-03': true,
        'HKS-04': true,
        'HKS-05': true,
      });
      const hooks = readNormalizedHooks(ctx);
      expect(hooks?.toolId).toBe('cline');
      expect(hooks?.source).toBe(`${root}/hooks/`);
      expect(hooks?.events).toEqual(['PreToolUse', 'TaskComplete']);
    }
  });

  test('Cline helper scripts alone are not hooks', () => {
    expect(readNormalizedHooks(fakeContext({ '.cline/hooks/README.md': '# hooks' }))).toBeNull();
  });

  test('OpenCode plugins identify OpenCode without scoring hooks', async () => {
    const ctx = fakeContext({
      '.opencode/plugins/guard.ts':
        'export const Guard = async () => ({ "tool.execute.before": async () => {} })',
    });
    expect(detectHarnesses(ctx)).toContain('opencode');
    expect((await check('HKS-01')).run(ctx).passed).toBe(false);
  });
});

describe('ci checks', () => {
  test('CI-01 fails with no CI configuration', async () => {
    const ctx = fakeContext({});
    const outcome = (await check('CI-01')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).toContain('Buildkite');
  });

  test('CI-01 passes with a GitHub Actions workflow', async () => {
    const ctx = fakeContext({ '.github/workflows/ci.yml': 'run: npm test' });
    expect((await check('CI-01')).run(ctx).passed).toBe(true);
  });

  test('CI-01, CI-02, and CI-03 recognize a Forgejo Actions workflow', async () => {
    const file = '.forgejo/workflows/verify.yaml';
    const ctx = fakeContext({ [file]: 'run: pnpm test\nrun: pnpm lint' });

    expect((await check('CI-01')).run(ctx)).toMatchObject({
      passed: true,
      evidence: `Found: ${file}.`,
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test.each([
    '.gitlab-ci/build.yaml',
    '.semaphore/semaphore.yml',
    'appveyor.yml',
    '.appveyor.yml',
    '.cirrus.yml',
    'codefresh.yml',
    'services/api/.gitlab-ci/lint.yml',
  ])('CI-01 detects a pipeline file at %s', async (file) => {
    const outcome = (await check('CI-01')).run(fakeContext({ [file]: 'x: 1' }));
    expect(outcome.passed, file).toBe(true);
    expect(outcome.evidence).toContain(file);
  });

  test('CI-01 ignores look-alike files', async () => {
    const ctx = fakeContext({
      'docs/Jenkinsfile.md': 'x',
      '.gitlab/issue_templates/bug.md': 'x',
      '.circleci/README.md': 'x',
    });
    expect((await check('CI-01')).run(ctx).passed).toBe(false);
  });

  test('CI-02 and CI-03 read commands from GitLab includes, Semaphore, AppVeyor, Cirrus and Codefresh', async () => {
    const cases: Record<string, string> = {
      '.gitlab-ci/test.yml': 'test:\n  script:\n    - pytest\n    - ruff check .',
      '.semaphore/semaphore.yml':
        'blocks:\n  - task:\n      jobs:\n        - commands:\n            - pytest\n            - ruff check .',
      'appveyor.yml': 'test_script:\n  - pytest\n  - ruff check .',
      '.cirrus.yml': 'task:\n  test_script: pytest\n  lint_script: ruff check .',
      'codefresh.yml': 'steps:\n  t:\n    commands:\n      - pytest\n      - ruff check .',
      Jenkinsfile: "pipeline { stages { stage('t') { steps { sh 'pytest' ; sh 'ruff check .' } } } }",
    };
    for (const [file, content] of Object.entries(cases)) {
      const ctx = fakeContext({ [file]: content });
      expect((await check('CI-02')).run(ctx).passed, file).toBe(true);
      expect((await check('CI-03')).run(ctx).passed, file).toBe(true);
    }
  });

  test('CI-01 passes with a root Jenkinsfile', async () => {
    const ctx = fakeContext({ Jenkinsfile: 'pipeline { agent any }' });
    expect((await check('CI-01')).run(ctx).passed).toBe(true);
  });

  test.each([
    'buildkite.yml',
    'buildkite.yaml',
    '.buildkite/pipeline.yml',
    '.buildkite/pipeline.yaml',
    'buildkite/pipeline.yml',
    'buildkite/pipeline.yaml',
    'services/api/.buildkite/pipeline.yml',
    'services/api/buildkite.yml',
  ])('CI-01 detects a Buildkite pipeline at %s', async (file) => {
    const ctx = fakeContext({ [file]: 'steps: []' });
    const outcome = (await check('CI-01')).run(ctx);
    expect(outcome.passed, file).toBe(true);
    expect(outcome.evidence).toContain(file);
  });

  test('CI-01 does not detect Buildkite JSON pipeline files', async () => {
    const ctx = fakeContext({
      'buildkite.json': '{"steps": []}',
      '.buildkite/pipeline.json': '{"steps": []}',
      'buildkite/pipeline.json': '{"steps": []}',
    });
    expect((await check('CI-01')).run(ctx).passed).toBe(false);
  });

  test('CI-02 and CI-03 inspect Buildkite command strings and command lists at nested paths', async () => {
    const stringCommands = fakeContext({
      'buildkite.yml':
        'steps:\n  - label: Test\n    command: npm test\n  - label: Lint\n    commands: npm run lint',
    });
    expect((await check('CI-02')).run(stringCommands).passed).toBe(true);
    expect((await check('CI-03')).run(stringCommands).passed).toBe(true);

    const listCommands = fakeContext({
      'services/api/.buildkite/pipeline.yaml':
        'steps:\n  - label: Test\n    command:\n      - npm ci\n      - npm test\n  - label: Lint\n    commands:\n      - npm run lint\n      - npm run typecheck',
    });
    expect((await check('CI-02')).run(listCommands).passed).toBe(true);
    expect((await check('CI-03')).run(listCommands).passed).toBe(true);
  });

  test('CI-01 de-duplicates files that match multiple provider patterns', async () => {
    const file = '.github/workflows/bitbucket-pipelines.yml';
    const ctx = fakeContext({ [file]: 'run: npm test' });
    const outcome = (await check('CI-01')).run(ctx);

    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toBe(`Found: ${file}.`);
  });

  // Workspace layout: the harness lives in a control repo at the root and each
  // code repo is a subfolder with its own pipeline file. GitHub Actions already
  // matched at depth; the other providers did not.
  test('CI-01 detects non-GitHub CI files below the scan root', async () => {
    for (const file of [
      'backend/Jenkinsfile',
      'services/api/.gitlab-ci.yml',
      'apps/web/azure-pipelines.yml',
      'packages/cli/.circleci/config.yml',
      'infra/bitbucket-pipelines.yml',
    ]) {
      const ctx = fakeContext({ [file]: 'sh "npm test"' });
      expect((await check('CI-01')).run(ctx).passed, file).toBe(true);
    }
  });

  test('CI-02 and CI-03 inspect a nested pipeline file', async () => {
    const ctx = fakeContext({ 'backend/Jenkinsfile': 'bat "npm test"\npowershell(script: "npm run lint")' });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-02 and CI-03 ignore workflow labels and inspect only executed commands', async () => {
    const testLabel = fakeContext({
      '.github/workflows/ci.yml':
        'name: Test\njobs:\n  check:\n    steps:\n      - name: Test\n        run: echo preparing the release',
    });
    expect((await check('CI-02')).run(testLabel).passed).toBe(false);

    const lintLabel = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml':
        'jobs:\n  check:\n    steps:\n      - name: Lint\n        run: composer teste',
    });
    expect((await check('CI-02')).run(lintLabel).passed).toBe(true);
    expect((await check('CI-03')).run(lintLabel).passed).toBe(false);
  });

  test.each([
    ['.gitlab-ci.yml', 'check:\n  stage: test\n  script:\n  - npm test\n  - npm run lint\n'],
    ['.buildkite/pipeline.yml', 'steps:\n  - label: x\n    commands:\n    - npm test\n    - npm run lint\n'],
    [
      'bitbucket-pipelines.yml',
      'pipelines:\n  default:\n  - step:\n      script:\n      - npm test\n      - npm run lint\n',
    ],
  ])('CI-02 and CI-03 read a command list at its key indent (%s)', async (file, content) => {
    const ctx = fakeContext({ [file]: content });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test.each([
    ['at the key indent', 'check:\n  script:\n  # unit tests\n  - npm test\n  # static\n  - npm run lint\n'],
    [
      'below the key indent',
      'check:\n  script:\n# unit tests\n    - npm test\n# static\n    - npm run lint\n',
    ],
  ])('CI-02 and CI-03 read past a comment %s in a command list', async (_name, content) => {
    const ctx = fakeContext({ '.gitlab-ci.yml': content });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-02 and CI-03 do not read sibling keys or list items as commands', async () => {
    for (const [file, content] of [
      ['.github/workflows/ci.yml', 'steps:\n  - run:\n  - name: npm test and npm run lint\n'],
      ['.gitlab-ci.yml', 'check:\n  script:\n  - echo ok\n  environment: npm test and npm run lint\n'],
    ] as const) {
      const ctx = fakeContext({ [file]: content });
      expect((await check('CI-02')).run(ctx).passed, file).toBe(false);
      expect((await check('CI-03')).run(ctx).passed, file).toBe(false);
    }
  });

  test.each([
    [
      '.gitea/workflows/ci.yaml',
      'jobs:\n  a:\n    steps:\n      - run: npm test\n      - run: npm run lint\n',
    ],
    ['.travis.yml', 'language: node_js\nscript:\n- npm test\n- npm run lint\n'],
    [
      '.woodpecker/check.yaml',
      'steps:\n  - name: check\n    image: node\n    commands:\n      - npm test\n      - npm run lint\n',
    ],
    [
      '.woodpecker.yml',
      'steps:\n  - name: check\n    image: node\n    commands:\n      - npm test\n      - npm run lint\n',
    ],
    ['.drone.yml', 'kind: pipeline\nsteps:\n- name: check\n  commands:\n  - npm test\n  - npm run lint\n'],
    [
      'cloudbuild.yaml',
      'steps:\n- name: node\n  entrypoint: npm\n  args: ["test"]\n- name: node\n  entrypoint: npm\n  args: ["run", "lint"]\n',
    ],
  ])('CI-01..03 recognize %s', async (file, content) => {
    const ctx = fakeContext({ [file]: content });
    expect((await check('CI-01')).run(ctx).evidence).toBe(`Found: ${file}.`);
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-01 ignores Woodpecker subfolders, which Woodpecker does not read', async () => {
    const ctx = fakeContext({ '.woodpecker/shared/check.yaml': 'steps: []' });
    expect((await check('CI-01')).run(ctx).passed).toBe(false);
  });

  test('CI-02 and CI-03 do not count tools a Travis install phase only installs', async () => {
    const ctx = fakeContext({
      '.travis.yml':
        'before_install: pip install flake8\ninstall:\n  - pip install pytest\nscript: make build\n',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(false);
    expect((await check('CI-03')).run(ctx).passed).toBe(false);
  });

  test('CI-02 ignores Travis phases that cannot fail the build', async () => {
    const ctx = fakeContext({ '.travis.yml': 'script: make build\nafter_success:\n  - npm test\n' });
    expect((await check('CI-01')).run(ctx).passed).toBe(true);
    expect((await check('CI-02')).run(ctx).passed).toBe(false);
  });

  test('CI-02 and CI-03 ignore commented-out commands', async () => {
    const blockComment = fakeContext({
      '.github/workflows/ci.yml':
        'jobs:\n  check:\n    steps:\n      - run: |\n          # npm test\n          # npm run lint\n          echo building',
    });
    expect((await check('CI-02')).run(blockComment).passed).toBe(false);
    expect((await check('CI-03')).run(blockComment).passed).toBe(false);

    const trailingComment = fakeContext({
      '.gitlab-ci.yml':
        'build:\n  script:\n    - echo building # npm test\n    - echo checking # npm run lint',
    });
    expect((await check('CI-02')).run(trailingComment).passed).toBe(false);
    expect((await check('CI-03')).run(trailingComment).passed).toBe(false);

    const commentedComposer = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml':
        'jobs:\n  check:\n    steps:\n      - run: |\n          # composer teste\n          echo building',
    });
    expect((await check('CI-02')).run(commentedComposer).passed).toBe(false);
  });

  test('CI-02 and CI-03 still match real commands around comments and quoted #', async () => {
    const ctx = fakeContext({
      '.github/workflows/ci.yml':
        'jobs:\n  check:\n    steps:\n      - run: echo "release #1" && npm test # test suite\n      - run: curl -fsSL https://example.com/#anchor && npm run lint',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-02 and CI-03 continue to match executed commands across supported YAML providers', async () => {
    const cases = [
      ['.gitlab-ci.yml', 'test:\n  script:\n    - npm test\nlint:\n  script:\n    - npm run lint'],
      ['azure-pipelines.yml', 'steps:\n  - script: npm test\n  - bash: npm run lint'],
      [
        '.circleci/config.yml',
        'jobs:\n  test:\n    steps:\n      - run:\n          command: npm test\n      - run: npm run lint',
      ],
      [
        'bitbucket-pipelines.yml',
        'pipelines:\n  default:\n    - step:\n        script:\n          - npm test\n          - npm run lint',
      ],
    ] as const;

    for (const [file, content] of cases) {
      const ctx = fakeContext({ [file]: content });
      expect((await check('CI-02')).run(ctx).passed, file).toBe(true);
      expect((await check('CI-03')).run(ctx).passed, file).toBe(true);
    }
  });

  // A test/lint step whose failure cannot turn CI red is not a sensor:
  // continue-on-error (GitHub/Forgejo), allow_failure (GitLab) and
  // soft_fail (Buildkite) neutralise the step/job they belong to.
  test('CI-02 and CI-03 ignore commands neutralised by continue-on-error / allow_failure / soft_fail', async () => {
    const cases = [
      // GitHub Actions, step level
      [
        '.github/workflows/ci.yml',
        'jobs:\n  check:\n    steps:\n      - run: npm test\n        continue-on-error: true\n      - run: npm run lint\n        continue-on-error: true',
      ],
      // GitHub Actions, job level
      [
        '.github/workflows/ci.yml',
        'jobs:\n  check:\n    continue-on-error: true\n    steps:\n      - run: npm test\n      - run: npm run lint',
      ],
      // GitLab CI, job level (script list form)
      [
        '.gitlab-ci.yml',
        'test:\n  script:\n    - npm test\n  allow_failure: true\nlint:\n  script: npm run lint\n  allow_failure: true',
      ],
      // GitLab CI, default block inherited by every job
      [
        '.gitlab-ci.yml',
        'default:\n  allow_failure: true\ntest:\n  script: npm test\nlint:\n  script: npm run lint',
      ],
      // Buildkite, step level
      [
        'buildkite.yml',
        'steps:\n  - command: go test ./...\n    soft_fail: true\n  - command: npm run lint\n    soft_fail: true',
      ],
    ] as const;

    for (const [file, content] of cases) {
      const ctx = fakeContext({ [file]: content });
      expect((await check('CI-02')).run(ctx).passed, file).toBe(false);
      expect((await check('CI-03')).run(ctx).passed, file).toBe(false);
    }
  });

  test('CI-02 and CI-03 still count non-neutralised commands beside neutralised ones', async () => {
    const cases = [
      // Neutralised step plus a gating step in the same job
      [
        '.github/workflows/ci.yml',
        'jobs:\n  check:\n    steps:\n      - run: npm test\n        continue-on-error: true\n      - run: npm test\n      - run: npm run lint',
      ],
      // Explicit false and expression values do not neutralise
      [
        '.github/workflows/ci.yml',
        'jobs:\n  check:\n    steps:\n      - run: npm test\n        continue-on-error: false\n      - run: npm run lint\n        continue-on-error: ${{ matrix.experimental }}',
      ],
      // GitLab job opts back out of a neutralising default
      [
        '.gitlab-ci.yml',
        'default:\n  allow_failure: true\ntest:\n  script: npm test\n  allow_failure: false\nlint:\n  script: npm run lint\n  allow_failure: false',
      ],
      // Buildkite gating step beside a soft-fail step
      [
        'buildkite.yml',
        'steps:\n  - command: go test ./...\n    soft_fail: true\n  - command: go test ./...\n  - command: npm run lint',
      ],
    ] as const;

    for (const [file, content] of cases) {
      const ctx = fakeContext({ [file]: content });
      expect((await check('CI-02')).run(ctx).passed, file).toBe(true);
      expect((await check('CI-03')).run(ctx).passed, file).toBe(true);
    }
  });

  test('CI-02 recognizes an Azure DotNetCoreCLI test task', async () => {
    const ctx = fakeContext({
      'azure-pipelines.yml': 'steps:\n  - task: DotNetCoreCLI@2\n    inputs:\n      command: test',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
  });

  test('CI-03 ignores the CircleCI run step name when its command does not lint', async () => {
    const ctx = fakeContext({
      '.circleci/config.yml':
        'jobs:\n  check:\n    steps:\n      - run:\n          name: Lint\n          command: echo preparing',
    });
    expect((await check('CI-03')).run(ctx).passed).toBe(false);
  });

  test('CI-02 and CI-03 still inspect nested workflow files', async () => {
    const ctx = fakeContext({
      'backend/.github/workflows/ci.yml':
        'name: Build\njobs:\n  check:\n    steps:\n      - name: Run tests\n        run: npm test\n      - name: Static checks\n        run: npm run lint',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-01 detects cloudbuild/**/*.yml and reports its path', async () => {
    const file = 'cloudbuild/test/test.yml';
    const ctx = fakeContext({ [file]: 'steps:\n  - name: node:20\n    args: ["test"]' });
    const outcome = (await check('CI-01')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toBe(`Found: ${file}.`);
  });

  test('CI-01 detects cloudbuild/**/*.yaml only (not arbitrary YAML)', async () => {
    const cloudbuild = fakeContext({ 'cloudbuild/prod/pipeline.yaml': 'steps: []' });
    expect((await check('CI-01')).run(cloudbuild).passed).toBe(true);

    const nonCiYaml = fakeContext({ 'docs/cloudbuild.yaml': 'steps: []' });
    expect((await check('CI-01')).run(nonCiYaml).passed).toBe(false);
  });

  test('CI-02 recognizes npm test and npm run test in Cloud Build', async () => {
    const npmTest = fakeContext({
      'cloudbuild/test/test.yml': 'steps:\n  - args: ["test"]\n    entrypoint: npm',
    });
    expect((await check('CI-02')).run(npmTest).passed).toBe(true);

    const npmRunTest = fakeContext({
      'cloudbuild/test/test.yml': 'steps:\n  - args: ["run", "test"]\n    entrypoint: npm',
    });
    expect((await check('CI-02')).run(npmRunTest).passed).toBe(true);
  });

  test('CI-03 recognizes npm run lint and npm run type-check in Cloud Build', async () => {
    const ctx = fakeContext({
      'cloudbuild/test/test.yml':
        'steps:\n  - args: ["run", "lint"]\n    entrypoint: npm\n  - args: ["run", "type-check"]\n    entrypoint: npm',
    });
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-02 and CI-03 recognize Cloud Build script fields', async () => {
    const ctx = fakeContext({
      'cloudbuild/test/test.yml': 'steps:\n  - name: node:20\n    script: npm test && npm run lint',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-02 and CI-03 inspect Cloud Build configs nested below a sub-repository', async () => {
    const ctx = fakeContext({
      'backend/cloudbuild/test/test.yml':
        'steps:\n  - args: ["run", "test"]\n    entrypoint: npm\n  - args: ["run", "lint"]\n    entrypoint: npm',
    });
    expect((await check('CI-01')).run(ctx).passed).toBe(true);
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  // A project merely named "cloudbuild" must not shadow the provider-specific
  // config inside it: the broad Cloud Build pattern also matches these paths,
  // but their commands live under run/command/bash, not args/entrypoint.
  test('CI-02 and CI-03 prefer provider-specific configs inside a cloudbuild directory', async () => {
    const cases = [
      [
        'services/cloudbuild/.github/workflows/ci.yml',
        'jobs:\n  check:\n    steps:\n      - run: npm test\n      - run: npm run lint',
      ],
      [
        'services/cloudbuild/.circleci/config.yml',
        'jobs:\n  test:\n    steps:\n      - run:\n          command: npm test\n      - run: npm run lint',
      ],
      ['services/cloudbuild/azure-pipelines.yml', 'steps:\n  - bash: npm test\n  - bash: npm run lint'],
      [
        'services/cloudbuild/.gitlab-ci.yml',
        'test:\n  before_script:\n    - npm test\nlint:\n  after_script:\n    - npm run lint',
      ],
      [
        'services/cloudbuild/bitbucket-pipelines.yml',
        'pipelines:\n  default:\n    - step:\n        after-script:\n          - npm test\n          - npm run lint',
      ],
      [
        'services/cloudbuild/.buildkite/pipeline.yml',
        'steps:\n  - command: npm test\n  - command: npm run lint',
      ],
    ] as const;

    for (const [file, content] of cases) {
      const ctx = fakeContext({ [file]: content });
      expect((await check('CI-02')).run(ctx).passed, file).toBe(true);
      expect((await check('CI-03')).run(ctx).passed, file).toBe(true);
    }
  });

  test('CI-01 does not match a filename that merely ends with a CI file name', async () => {
    const ctx = fakeContext({ 'docs/not-a-Jenkinsfile': 'x', 'docs/Jenkinsfile.md': 'x' });
    expect((await check('CI-01')).run(ctx).passed).toBe(false);
  });

  test('CI-02 recognizes turbo/nx/pnpm-filter monorepo test invocations', async () => {
    const turbo = fakeContext({ '.github/workflows/ci.yml': 'run: turbo run test' });
    expect((await check('CI-02')).run(turbo).passed).toBe(true);

    const pnpmFilter = fakeContext({ '.github/workflows/ci.yml': 'run: pnpm --filter api test' });
    expect((await check('CI-02')).run(pnpmFilter).passed).toBe(true);
  });

  test('CI-02 does not match "test" inside unrelated words', async () => {
    const ctx = fakeContext({ '.github/workflows/ci.yml': 'run: echo "latest build attestation"' });
    expect((await check('CI-02')).run(ctx).passed).toBe(false);
  });

  test('CI-02 does not treat the shell test builtin as a test run', async () => {
    for (const run of [
      'run: test -f dist/index.js',
      'run: |\n  make build\n  if test -n "$CI"; then echo ok; fi',
      'run: go build ./... && test -z "$(gofmt -l .)"',
      'run: "! test -d node_modules"',
    ]) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': run });
      expect((await check('CI-02')).run(ctx).passed, run).toBe(false);
    }
  });

  test('CI-02 still matches test commands next to the shell test builtin', async () => {
    const npm = fakeContext({ '.github/workflows/ci.yml': 'run: test -f package.json && npm test' });
    expect((await check('CI-02')).run(npm).evidence).toBe('CI invokes tests ("npm test").');

    for (const run of ['run: make test', 'run: ./scripts/test.sh', 'run: just test']) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': run });
      expect((await check('CI-02')).run(ctx).passed, run).toBe(true);
    }
  });

  test('CI-02 recognizes RSpec, tox, nox, unittest, CTest and nextest runs', async () => {
    for (const [run, evidence] of [
      ['run: bundle exec rspec', 'rspec'],
      ['run: bin/rspec --format progress', 'rspec'],
      ['run: bundle exec rake spec', 'rake spec'],
      ['run: tox -e py312', 'tox'],
      ['run: uv run --group dev tox run', 'tox'],
      ['run: nox -s tests', 'nox'],
      ['run: python -m unittest discover -s tests', '-m unittest'],
      ['run: coverage run -m unittest', '-m unittest'],
      ['run: ctest -C Release --output-on-failure', 'ctest'],
      ['run: cargo nextest run --workspace', 'cargo nextest run'],
    ]) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': run! });
      expect((await check('CI-02')).run(ctx).evidence, run).toBe(`CI invokes tests ("${evidence}").`);
    }
  });

  test('CI-02 does not count .rspec, .tox or tox.ini paths, or cargo nextest archive', async () => {
    for (const run of [
      'run: cp .rspec.example .rspec',
      'run: rm -rf .tox .nox',
      'run: cat tox.ini',
      'run: cargo nextest archive --archive-file tests.tar.zst',
    ]) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': run });
      expect((await check('CI-02')).run(ctx).passed, run).toBe(false);
    }
  });

  test('CI-03 fails when CI does not run lint/typecheck', async () => {
    const ctx = fakeContext({ '.github/workflows/ci.yml': 'run: npm test' });
    expect((await check('CI-03')).run(ctx).passed).toBe(false);
  });

  test('CI-03 does not read "directory" as a Rector run', async () => {
    for (const run of [
      'run: dotnet test --results-directory TestResults',
      'run: uv run --directory api pytest',
      'run: tar -xzf build.tgz --directory dist',
    ]) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': run });
      expect((await check('CI-03')).run(ctx).passed, run).toBe(false);
    }
  });

  test('CI-03 still recognizes Rector commands', async () => {
    for (const run of ['run: vendor/bin/rector process --dry-run', 'run: rector --dry-run']) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': run });
      expect((await check('CI-03')).run(ctx).evidence, run).toBe('CI invokes static checks ("rector").');
    }
  });

  test('CI-03 passes when CI runs eslint/tsc', async () => {
    const ctx = fakeContext({ '.github/workflows/ci.yml': 'run: npx eslint .' });
    expect((await check('CI-03')).run(ctx).passed).toBe(true);
  });

  test('CI-03 recognizes Astral ty check, including uv runners and quotes', async () => {
    for (const run of ['ty check', 'uv run ty check', 'uvx ty check', 'uvx ty@0.0.18 check', '"ty check"']) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': `run: ${run}` });
      expect((await check('CI-03')).run(ctx).passed, run).toBe(true);
    }
  });

  test('CI-03 does not pass when CI only mentions ty without running it', async () => {
    const ctx = fakeContext({ '.github/workflows/ci.yml': 'run: echo "install ty later"' });
    expect((await check('CI-03')).run(ctx).passed).toBe(false);
  });

  test('CI-03 resolves Portuguese composer script names to phpstan/pint commands', async () => {
    const composer = JSON.stringify({
      scripts: {
        analise: 'vendor/bin/phpstan analyse',
        estilo: 'vendor/bin/pint',
        teste: 'vendor/bin/pest',
      },
    });
    const ciPhpstan = fakeContext({
      'composer.json': composer,
      '.github/workflows/ci.yml': 'run: composer analise',
    });
    expect((await check('CI-03')).run(ciPhpstan).passed).toBe(true);

    const ciPint = fakeContext({
      'composer.json': composer,
      '.github/workflows/ci.yml': 'run: composer estilo',
    });
    expect((await check('CI-03')).run(ciPint).passed).toBe(true);
  });

  test('CI-02 resolves composer teste script to pest', async () => {
    const ctx = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml': 'run: composer teste',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
  });

  test('CI-03 does not pass when CI only invokes a pest composer script', async () => {
    const ctx = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml': 'run: composer teste',
    });
    expect((await check('CI-03')).run(ctx).passed).toBe(false);
  });

  test.each(['npm test || true', 'npm test || :', 'pytest || echo "tests failed"', 'npm test; exit 0'])(
    'CI-02 does not pass when the test command cannot fail CI: %s',
    async (run) => {
      const ctx = fakeContext({ '.github/workflows/ci.yml': `run: ${run}` });
      expect((await check('CI-02')).run(ctx).passed).toBe(false);
    },
  );

  test('CI-03 does not pass when the lint command cannot fail CI', async () => {
    const ctx = fakeContext({ '.github/workflows/ci.yml': 'run: npm run lint || true' });
    expect((await check('CI-03')).run(ctx).passed).toBe(false);
  });

  test('CI-02 still passes when a swallowed invocation is followed by a real one', async () => {
    const ctx = fakeContext({
      '.github/workflows/ci.yml': 'steps:\n  - run: npm test || true\n  - run: npm test',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
  });

  test('CI-02 still passes for a retry and for a failure handler that exits non-zero', async () => {
    for (const run of ['npm test || npm test', 'npm test || (echo failed; exit 1)']) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': `run: ${run}` });
      expect((await check('CI-02')).run(ctx).passed, run).toBe(true);
    }
  });

  test('CI-02 does not expand a composer script whose failure is swallowed', async () => {
    const ctx = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml': 'run: composer teste || true',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(false);
  });

  test('CI-02/CI-03 keep a gating invocation next to a swallowed segment on the same line', async () => {
    const testCtx = fakeContext({
      '.github/workflows/ci.yml': 'run: npm test || exit 1; echo telemetry || true',
    });
    expect((await check('CI-02')).run(testCtx).passed).toBe(true);

    const lintCtx = fakeContext({
      '.github/workflows/ci.yml': 'run: npm run lint || exit 1; echo telemetry || true',
    });
    expect((await check('CI-03')).run(lintCtx).passed).toBe(true);

    const reversedCtx = fakeContext({
      '.github/workflows/ci.yml': 'run: echo telemetry || true; npm test',
    });
    expect((await check('CI-02')).run(reversedCtx).passed).toBe(true);
  });

  test('CI-02 does not pass when only the swallowed segment invokes tests', async () => {
    const ctx = fakeContext({
      '.github/workflows/ci.yml': 'run: npm test || true; echo telemetry',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(false);
  });

  test('CI-02 expands a composer script next to a swallowed segment on the same line', async () => {
    const ctx = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml': 'run: composer teste || exit 1; echo telemetry || true',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);
  });

  test('CI-02 classifies a line with a long whitespace run', async () => {
    const ctx = fakeContext({
      '.github/workflows/ci.yml': `run: echo${' '.repeat(5000)}done; npm test || true`,
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(false);
  });

  test('CI-02/CI-03 keep a fail-fast invocation before a standalone exit 0', async () => {
    const testCtx = fakeContext({
      '.github/workflows/ci.yml': 'run: set -e; npm test; exit 0',
    });
    expect((await check('CI-02')).run(testCtx).passed).toBe(true);

    const lintCtx = fakeContext({
      '.github/workflows/ci.yml': 'run: set -euo pipefail; npm run lint; exit 0',
    });
    expect((await check('CI-03')).run(lintCtx).passed).toBe(true);

    const disabledCtx = fakeContext({
      '.github/workflows/ci.yml': 'run: set -e; set +e; npm test; exit 0',
    });
    expect((await check('CI-02')).run(disabledCtx).passed).toBe(false);
  });

  test('CI-02 ignores a quoted success fallback passed as an argument', async () => {
    for (const run of ["npm test -- '|| true'", 'npm test -- "|| true"']) {
      const ctx = fakeContext({ '.github/workflows/ci.yml': `run: ${run}` });
      expect((await check('CI-02')).run(ctx).passed, run).toBe(true);
    }

    const yamlQuotedCtx = fakeContext({
      '.github/workflows/ci.yml': "run: 'npm test || true'",
    });
    expect((await check('CI-02')).run(yamlQuotedCtx).passed).toBe(false);
  });

  test('CI-02 expands a composer script in a folded YAML command', async () => {
    const ctx = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml': 'steps:\n  - run: >-\n      composer run\n      teste',
    });
    expect((await check('CI-02')).run(ctx).passed).toBe(true);

    const swallowedCtx = fakeContext({
      'composer.json': JSON.stringify({ scripts: { teste: 'vendor/bin/pest' } }),
      '.github/workflows/ci.yml': 'steps:\n  - run: >-\n      composer run\n      teste || true',
    });
    expect((await check('CI-02')).run(swallowedCtx).passed).toBe(false);
  });

  test('CI-04 fails with no pre-commit tooling', async () => {
    const ctx = fakeContext({ 'package.json': JSON.stringify({}) });
    expect((await check('CI-04')).run(ctx).passed).toBe(false);
  });

  test('CI-04 recommends the existing Node test script and declared package manager', async () => {
    const ctx = fakeContext({
      'package.json': JSON.stringify({
        packageManager: 'pnpm@9.0.0',
        scripts: { test: 'vitest run' },
      }),
    });
    const outcome = (await check('CI-04')).run(ctx);
    expect(outcome).toMatchObject({
      passed: false,
      remediation: expect.stringContaining('pnpm run test'),
    });
  });

  test('CI-04 infers a Node package manager only from one unambiguous lockfile', async () => {
    const scripts = JSON.stringify({ scripts: { test: 'vitest run' } });
    const npm = (await check('CI-04')).run(
      fakeContext({ 'package.json': scripts, 'package-lock.json': '{}' }),
    );
    expect(npm.remediation).toContain('npm run test');

    const ambiguous = (await check('CI-04')).run(
      fakeContext({ 'package.json': scripts, 'package-lock.json': '{}', 'pnpm-lock.yaml': '' }),
    );
    expect(ambiguous.remediation).toContain('package manager your team uses');
    expect(ambiguous.remediation).not.toContain('npm run test');
  });

  test('CI-04 keeps the general guidance for unknown stacks and leaves scoring unchanged', async () => {
    const unknownStack = fakeContext({ 'pyproject.toml': '[tool.pytest.ini_options]' });
    const outcome = (await check('CI-04')).run(unknownStack);
    expect(outcome.remediation).toBeUndefined();
    expect((await check('CI-04')).remediation).toContain('Add pre-commit tooling');

    const genericReport = buildReportFromScanContext(unknownStack);
    const nodeReport = buildReportFromScanContext(
      fakeContext({
        'package.json': JSON.stringify({
          packageManager: 'pnpm@9.0.0',
          scripts: { test: 'vitest run' },
        }),
      }),
    );
    expect(nodeReport.score).toEqual(genericReport.score);
    expect(nodeReport.level).toEqual(genericReport.level);
    expect(nodeReport.checks.find((item) => item.id === 'CI-04')?.remediation).toContain('pnpm run test');
  });

  test('CI-04 passes with a .husky/ directory', async () => {
    const ctx = fakeContext({ '.husky/pre-commit': 'npm test' });
    expect((await check('CI-04')).run(ctx).passed).toBe(true);
  });

  test('CI-04 recognizes .githooks and nested pre-commit configuration', async () => {
    const gitHook = fakeContext({ '.githooks/pre-commit': 'make precommit' });
    expect((await check('CI-04')).run(gitHook)).toMatchObject({
      passed: true,
      evidence: expect.stringContaining('.githooks/pre-commit'),
    });

    const nestedConfig = fakeContext({ 'build/ci/.pre-commit-config.yaml': 'repos: []' });
    expect((await check('CI-04')).run(nestedConfig)).toMatchObject({
      passed: true,
      evidence: expect.stringContaining('build/ci/.pre-commit-config.yaml'),
    });
  });

  test.each([
    'lefthook.yml',
    '.lefthook.yml',
    'lefthook.yaml',
    '.lefthook.yaml',
    'lefthook.toml',
    'lefthook.json',
    '.lefthook.jsonc',
    '.config/lefthook.yml',
    '.config/lefthook.toml',
  ])('CI-04 recognizes the lefthook config %s', async (file) => {
    const ctx = fakeContext({ [file]: 'pre-commit:\n' });
    expect((await check('CI-04')).run(ctx)).toMatchObject({
      passed: true,
      evidence: expect.stringContaining(file),
    });
  });

  test('CI-04 ignores a lefthook config outside the root or .config/', async () => {
    const ctx = fakeContext({ 'docs/lefthook.yml': 'pre-commit:\n' });
    expect((await check('CI-04')).run(ctx).passed).toBe(false);
  });

  test.each(['.config/.lefthook.yml', '.config/.lefthook.toml', '.config/.lefthook.jsonc'])(
    'CI-04 ignores the dotted lefthook name %s, which lefthook only reads at the root',
    async (file) => {
      const ctx = fakeContext({ [file]: 'pre-commit:\n' });
      expect((await check('CI-04')).run(ctx).passed).toBe(false);
    },
  );
});

describe('hygiene checks', () => {
  test('HYG-01 fails with no .gitignore', async () => {
    const ctx = fakeContext({});
    expect((await check('HYG-01')).run(ctx).passed).toBe(false);
  });

  test('HYG-01 passes with a .gitignore', async () => {
    const ctx = fakeContext({ '.gitignore': 'node_modules/\n' });
    expect((await check('HYG-01')).run(ctx).passed).toBe(true);
  });

  test('HYG-02 fails when .gitignore has no .env pattern', async () => {
    const ctx = fakeContext({ '.gitignore': 'node_modules/\n' });
    expect((await check('HYG-02')).run(ctx).passed).toBe(false);
  });

  test('HYG-02 passes when .gitignore covers .env', async () => {
    const ctx = fakeContext({ '.gitignore': 'node_modules/\n.env\n.env.*\n' });
    expect((await check('HYG-02')).run(ctx).passed).toBe(true);
  });

  test('HYG-02 fails when .gitignore covers .env but not env variants', async () => {
    const ctx = fakeContext({ '.gitignore': '.env\n' });
    const result = (await check('HYG-02')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('.env.*');
  });

  // Naming individual variants is not variant coverage: .env.production
  // stays stageable however many specific names are listed.
  test('HYG-02 fails when .gitignore names .env and .env.local only', async () => {
    const ctx = fakeContext({ '.gitignore': '.env\n.env.local\n' });
    const result = (await check('HYG-02')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('.env.*');
  });

  // A negation after the wildcard re-exposes that variant, so the
  // wildcard no longer proves full coverage.
  test('HYG-02 fails when a negation re-includes an env variant', async () => {
    const ctx = fakeContext({ '.gitignore': '.env\n.env.*\n!.env.production\n' });
    const result = (await check('HYG-02')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('!.env.production');
  });

  test.each([
    '.env*',
    '.env\n.env.*\n!.env.example',
    '.env\n.env.*\n!.env.sample\n!.env.template\n!.env.dist',
    '**/.env\n**/.env.*',
    // A negation a later wildcard overrides, and one a later rule
    // re-ignores, leave no variant stageable.
    '!.env.production\n.env\n.env.*',
    '.env\n.env.*\n!.env.production\n.env.production',
    // `!.env?` re-includes only one-character suffixes (.envX), never a
    // .env.<variant> name, so it exposes nothing.
    '.env\n.env.*\n!.env?',
    // A later rule covering the whole range a partial-wildcard negation
    // exposed re-ignores it.
    '.env\n.env.*\n!.env.p*\n.env.p*',
    // A character-class rule re-ignores what a named negation exposed.
    '.env\n.env.*\n!.env.production\n.env.[a-z]*',
    // Escaped wildcards are literals: `!.env.\*` re-includes only the
    // file literally named .env.*, and re-ignoring that name covers it.
    '.env\n.env.*\n!.env.\\*\n.env.\\*',
    '.env\n.env.*\n!.env.\\[x\\]\n.env.\\[x\\]',
    // A digit-class negation re-ignored by the same digit class, and
    // digit / non-digit classes whose union covers every variant.
    '.env\n.env.*\n!.env.[0-9]*\n.env.[0-9]*',
    '.env\n.env.[0-9]*\n.env.[!0-9]*',
    // An unknown POSIX class name matches nothing in git — even
    // negated, and even a name like constructor / toString / __proto__
    // that an object-literal lookup would resolve through
    // Object.prototype (crashing the search on the inherited member).
    '.env\n.env.*\n!.env.[[:constructor:]]*',
    '.env\n.env.*\n!.env.[[:toString:]]*',
    '.env\n.env.*\n!.env.[[:__proto__:]]*',
    '.env\n.env.*\n!.env.[![:bogus:]]*',
    // `?` matches one byte, as in git: re-ignoring with the variant's
    // byte length covers it (é is two UTF-8 bytes, an emoji four).
    '.env\n.env.*\n!.env.é\n.env.??',
    '.env\n.env.*\n!.env.😀\n.env.????',
    // Git's wildmatch implementation (unlike the gitignore docs, which
    // reserve `**` for whole path components) treats a star run of two
    // or more followed by `/` as zero or more directories when only
    // plain literals precede it: `***/.env.*` covers the root
    // variants. A security check follows the implementation, not the
    // docs, so it cannot pass a .gitignore git itself would not honour.
    '.env\n***/.env.*',
    // Component-internal star runs still span a variant suffix.
    '.env\n.env**',
    '.env\n.env.**',
    '.env***',
    '.env\n.env.***',
    '.env\n**/.env.*',
  ])('HYG-02 passes when .gitignore line %j covers .env and its variants', async (pattern) => {
    const ctx = fakeContext({ '.gitignore': `${pattern}\n` });
    expect((await check('HYG-02')).run(ctx).passed).toBe(true);
  });

  test.each([
    '.env.*',
    '*.env',
    '.env\n.env.*\n!.env.local',
    '.env.local',
    '.env\n.env.local\n.env.production\n.env.development',
    '.env\n.env.*\n!.env.p*',
    '.env\n.env.*\n!.env.*',
    // A later rule narrower than the negation it follows cannot undo it:
    // .env.p… variants other than .env.production stay exposed.
    '.env\n.env.*\n!.env.p*\n.env.production',
    // Character classes are gitignore syntax, not literal brackets:
    // each of these negations re-includes .env.production.
    '.env\n.env.*\n!.en[v].production',
    '.env\n.env.*\n!.en[!x].production',
    '.env\n.env.*\n!.env.[a-z]*',
    '.env\n.env.*\n!.env.[[:alpha:]]*',
    // Digit variants are variants: a negation over [0-9] re-includes
    // .env.1, and covering only non-digit suffixes leaves it stageable.
    '.env\n.env.*\n!.env.[0-9]*',
    '.env\n.env.[!0-9]*',
    // The symbolic alphabet must contain a digit representative even
    // when no rule names one: [!0-8] re-includes .env.9, which the
    // letter / punctuation / space / control re-ignores do not cover.
    '.env\n.env.*\n!.env.[!0-8]*\n.env.[[:alpha:]]*\n.env.[[:punct:]]*\n.env.[[:space:]]*\n.env.[[:cntrl:]]*',
    // Escaped wildcards are literals, not coverage: `.env.\*` ignores
    // only the file named .env.*, so .env itself (first two) and the
    // other variants (third) stay stageable.
    '.env.\\*\n.env.*',
    '.env\\?\n.env.*',
    '.env\n.env.\\*',
    // An unknown POSIX class is not coverage either: it matches
    // nothing, so every variant stays stageable.
    '.env\n.env.[[:constructor:]]*',
    // `?` is one byte, not one character: `!.env.??` re-includes
    // .env.é, which a following `.env.?` does not re-ignore, and
    // re-ignoring an é / emoji negation takes two / four `?`.
    '.env\n.env.*\n!.env.??\n.env.?',
    '.env\n.env.*\n!.env.é\n.env.?',
    '.env\n.env.*\n!.env.😀\n.env.??',
    // `.env.**/production` does ignore `.env.production` (the `**/`
    // matches zero directories in git's implementation), but it covers
    // only that one variant, so it is still not variant coverage; the
    // same holds for a longer run. `.env/**` matches only paths inside
    // a `.env` directory.
    '.env\n.env.**/production',
    '.env\n.env.***/production',
    '.env\n.env/**',
    // A negation whose `**/` follows other characters still
    // re-includes the root variant in git's implementation, whatever
    // the run length, so both of these expose `.env.production`.
    '.env\n.env.*\n!.env.**/production',
    '.env\n.env.*\n!***/.env.production',
    '.env\n.env.*\n!**/.env.production',
  ])('HYG-02 fails when .gitignore line %j leaves an env file stageable', async (pattern) => {
    const ctx = fakeContext({ '.gitignore': `${pattern}\n` });
    expect((await check('HYG-02')).run(ctx).passed).toBe(false);
  });

  test('HYG-02 evidence names a character-class negation', async () => {
    const ctx = fakeContext({ '.gitignore': '.env\n.env.*\n!.en[v].production\n' });
    const result = (await check('HYG-02')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('!.en[v].production');
  });

  // Star runs that span the whole suffix are wildcard coverage for the
  // evidence wording too, so the negation that undoes them is named.
  test.each(['.env**', '.env\n.env.***', '***', '**/.env**', '.env\n***/.env.*'])(
    'HYG-02 evidence names the negation undoing %j coverage',
    async (pattern) => {
      const ctx = fakeContext({ '.gitignore': `${pattern}\n!.env.production\n` });
      const result = (await check('HYG-02')).run(ctx);
      expect(result.passed).toBe(false);
      expect(result.evidence).toContain('!.env.production');
    },
  );

  // No rule here names a digit, but [![:alpha:]] re-includes .env.1 and
  // the punctuation / space / control re-ignores do not cover it. The
  // coverage search needs a digit representative to find that witness.
  test('HYG-02 fails when a non-letter negation exposes a digit variant', async () => {
    const ctx = fakeContext({
      '.gitignore':
        '.env\n.env.*\n!.env.[![:alpha:]]*\n.env.[[:punct:]]*\n.env.[[:space:]]*\n.env.[[:cntrl:]]*\n',
    });
    const result = (await check('HYG-02')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('!.env.[![:alpha:]]*');
  });

  // A character class full of `[:` with no `:]` must be scanned once:
  // rescanning for the terminator at every sequence is quadratic in
  // the .gitignore size and stalls the synchronous scan. The class
  // matches nothing, so coverage still passes.
  test('HYG-02 handles a long unterminated POSIX-class lookalike', async () => {
    const ctx = fakeContext({
      '.gitignore': `.env\n.env.*\n![${'[:'.repeat(60000)}\n`,
    });
    expect((await check('HYG-02')).run(ctx).passed).toBe(true);
  });

  // Escaped wildcards match literally in HYG-03 too: `.env.\*` ignores
  // the file named .env.* and nothing else, and `.env.\**` (literal
  // star, then a wildcard) does not ignore .env.production.
  test.each([
    ['.env.*', '.env.\\*\n', true],
    ['.env.?', '.env.\\?\n', true],
    ['.env.[x]', '.env.\\[x\\]\n', true],
    ['.env.production', '.env.\\**\n', false],
    ['.env.x', '.env.\\[x\\]\n', false],
  ] as const)(
    'HYG-03 for %s with escaped-wildcard .gitignore %j passes=%s',
    async (file, gitignore, passed) => {
      const ctx = fakeContext({ [file]: 'API_KEY=<redacted>', '.gitignore': gitignore });
      expect((await check('HYG-03')).run(ctx).passed).toBe(passed);
    },
  );

  // `?` and a character class match one UTF-8 byte in git, not one
  // character: .env.é needs two `?`, an emoji four, and `[é]` is the
  // two bytes of é as separate class members.
  test.each([
    ['.env.é', '.env.?\n', false],
    ['.env.é', '.env.??\n', true],
    ['.env.中', '.env.???\n', true],
    ['.env.😀', '.env.??\n', false],
    ['.env.😀', '.env.????\n', true],
    ['.env.é', '.env.[é]\n', false],
    ['.env.é', '.env.[é][é]\n', true],
    ['.env.a', '.env.[[:constructor:]]\n', false],
  ] as const)(
    'HYG-03 for %s with byte-semantics .gitignore %j passes=%s',
    async (file, gitignore, passed) => {
      const ctx = fakeContext({ [file]: 'API_KEY=<redacted>', '.gitignore': gitignore });
      expect((await check('HYG-03')).run(ctx).passed).toBe(passed);
    },
  );

  // Git's wildmatch implementation, verified with
  // `git check-ignore --no-index`: a star run of two or more followed
  // by `/` matches zero or more directories only when everything
  // before it is a plain literal (`.env.**/production` ignores
  // `.env.production`, `x**/y` crosses directories); an earlier `?`,
  // class, star or escape makes it an ordinary `*`
  // (`[a-z]**/.env.production` does not reach `app/child/`). A
  // trailing run of two or more crosses `/` wherever it sits
  // (`x/***`, `x***`), without `.env/**` ignoring `.env` itself.
  // This check follows the implementation so it never passes a file
  // git would stage.
  test.each([
    ['.env.production', '.env.**/production\n', true],
    ['.env.production', '.env.***/production\n', true],
    ['.env.x/.env.production', '.env.**/.env.production\n', true],
    ['.env.production', '.env**\n', true],
    ['x/.env.production', '.env**\n', true],
    ['.env.production', '.env.***\n', true],
    ['.env.production', '***\n', true],
    ['.env.production', '**/.env.*\n', true],
    ['x/y/.env.production', '**/.env.*\n', true],
    ['.env.production', '.env/**\n', false],
    ['x/.env.production', 'x/**\n', true],
    ['x/y/.env.production', 'x/**\n', true],
    ['x/.env.production', 'x/**/.env.production\n', true],
    ['x/y/z/.env.production', 'x/**/.env.production\n', true],
    ['x/.env.production', 'x/***/.env.production\n', true],
    ['x/y/.env.production', 'x/***/.env.production\n', true],
    ['x/y/z/.env.production', 'x/***/.env.production\n', true],
    ['xz/.env.production', 'x**/.env.production\n', true],
    ['x/z/.env.production', 'x**/.env.production\n', true],
    ['xy/.env.production', 'x****/y/.env.production\n', true],
    ['zx/.env.production', '**x/.env.production\n', true],
    ['z/x/.env.production', '**x/.env.production\n', false],
    ['x*/.env.production', '**\\*/.env.production\n', true],
    ['x/y*/.env.production', '**\\*/.env.production\n', false],
    ['*x/.env.production', '[*]**/.env.production\n', true],
    // A class before the run makes it an ordinary star: it cannot
    // cross the directory, so the nested file stays stageable.
    ['*/y/.env.production', '[*]**/.env.production\n', false],
    ['app/.env.production', '[a-z]**/.env.production\n', true],
    ['app/child/.env.production', '[a-z]**/.env.production\n', false],
    // A trailing run of three or more stars is recursive too, so
    // this negation re-includes the nested env file.
    ['x/y/.env.production', 'x/***\n', true],
    ['x/y/.env.production', 'x/**\n!x/*/\n!x/***\n', false],
    ['**/.env.production', '[*][*]/.env.production\n', true],
    ['x/.env.production', '[*][*]/.env.production\n', false],
  ] as const)('HYG-03 for %s with **-component .gitignore %j passes=%s', async (file, gitignore, passed) => {
    const ctx = fakeContext({ [file]: 'API_KEY=<redacted>', '.gitignore': gitignore });
    expect((await check('HYG-03')).run(ctx).passed).toBe(passed);
  });

  // Rules counting occurrences of six different letters make the
  // coverage search's product automaton exceed its state cap. The
  // variants are covered by .env.* and no exposed variant exists, so
  // an exhausted search must not deduct: it proves nothing either way.
  test('HYG-02 does not deduct when variant coverage search is inconclusive', async () => {
    const counting = ['a', 'b', 'c', 'd', 'e', 'f']
      .map((letter) => `.env.${`*${letter}`.repeat(6)}*`)
      .join('\n');
    const ctx = fakeContext({ '.gitignore': `.env\n.env.*\n${counting}\n` });
    const result = (await check('HYG-02')).run(ctx);
    expect(result.passed).toBe(true);
    expect(result.evidence).toContain('too complex to verify');
  });

  test('HYG-03 fails on an unignored .env', async () => {
    const ctx = fakeContext({ '.env': 'API_KEY=oops', '.gitignore': 'node_modules/\n' });
    expect((await check('HYG-03')).run(ctx).passed).toBe(false);
  });

  test('HYG-03 accepts .env.example', async () => {
    const ctx = fakeContext({ '.env.example': 'API_KEY=' });
    expect((await check('HYG-03')).run(ctx).passed).toBe(true);
  });

  test.each(['.envrc', '.env.local', '.env.example', '.env*\n!.env'])(
    'HYG-02 and HYG-03 fail when .gitignore line %j does not ignore .env',
    async (pattern) => {
      const ctx = fakeContext({ '.env': 'API_KEY=oops', '.gitignore': `node_modules/\n${pattern}\n` });
      expect((await check('HYG-02')).run(ctx).passed).toBe(false);
      expect((await check('HYG-03')).run(ctx).passed).toBe(false);
    },
  );

  test.each(['.env\n.env.*', '/.env\n/.env.*', '**/.env\n**/.env.*', '.env*', '.env\n.env.*\n!.env.example'])(
    'HYG-02 and HYG-03 pass when .gitignore line %j ignores .env',
    async (pattern) => {
      const ctx = fakeContext({ '.env': 'API_KEY=oops', '.gitignore': `${pattern}\n` });
      expect((await check('HYG-02')).run(ctx).passed).toBe(true);
      expect((await check('HYG-03')).run(ctx).passed).toBe(true);
    },
  );

  test('HYG-03 fails on an env file the .gitignore patterns do not match', async () => {
    const ctx = fakeContext({ '.env.local': 'API_KEY=oops', '.gitignore': '.env\n' });
    const result = (await check('HYG-03')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('.env.local');
  });

  test('HYG-03 fails on a tracked .env even when .gitignore matches it', async () => {
    const ctx = {
      ...fakeContext({ '.env': 'API_KEY=oops', '.gitignore': '.env\n' }),
      isTracked: (p: string) => p === '.env',
    };
    const result = (await check('HYG-03')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('tracked by git: .env');
  });

  test('HYG-03 fails when tracking state is unknown even if .gitignore matches', async () => {
    const ctx = {
      ...fakeContext({ '.env': 'API_KEY=oops', '.gitignore': '.env\n' }),
      isTracked: () => undefined,
    };
    const result = (await check('HYG-03')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('Could not read the git index');
  });

  test('HYG-03 passes on an untracked .env that .gitignore matches', async () => {
    const ctx = {
      ...fakeContext({ '.env': 'API_KEY=oops', '.gitignore': '.env\n' }),
      isTracked: () => false,
    };
    expect((await check('HYG-03')).run(ctx).passed).toBe(true);
  });

  test('HYG-03 treats a root-anchored pattern as root only', async () => {
    const ctx = fakeContext({ 'apps/web/.env': 'API_KEY=oops', '.gitignore': '/.env\n' });
    expect((await check('HYG-03')).run(ctx).passed).toBe(false);
  });

  test('HYG-03 passes on nested env files covered by a name or directory pattern', async () => {
    const ctx = fakeContext({
      'apps/web/.env': 'API_KEY=oops',
      'secrets/.env.production': 'API_KEY=oops',
      '.gitignore': '.env\nsecrets/\n',
    });
    expect((await check('HYG-03')).run(ctx).passed).toBe(true);
  });

  test('HYG-04 detects an inlined API key in mcp.json', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { API_KEY: 'sk-abcdefghijklmnopqrstuvwx1234' } } },
      }),
    });
    const outcome = (await check('HYG-04')).run(ctx);
    expect(outcome.passed).toBe(false);
  });

  test('HYG-04 accepts env interpolation', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { API_KEY: '${MY_API_KEY}' } } },
      }),
    });
    expect((await check('HYG-04')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 is not applicable when there is no mcp.json', async () => {
    const ctx = fakeContext({});
    const outcome = (await check('HYG-08')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.applicable).toBe(false);
    expect(outcome.evidence).toContain('does not apply');
  });

  test('HYG-08 fails on a literal credential-shaped value', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { API_TOKEN: 'literal-value-not-interpolated' } } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test.each([
    ['Authorization', 'Bearer literal-token-value'],
    ['Cookie', 'session=literal-session-value'],
  ])('HYG-08 fails on a literal %s header value', async (header, value) => {
    const ctx = fakeContext({
      '.mcp.json': JSON.stringify({
        mcpServers: {
          svc: { type: 'http', url: 'https://api.example.com/mcp', headers: { [header]: value } },
        },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test.each([
    'Bearer <YOUR_TOKEN>',
    'Bearer <token>',
    'Bearer your-token-here',
    'Bearer example-token',
    'Bearer changeme',
    'Bearer xxxxxxxx',
    'Bearer ********',
    'Basic <base64-credentials>',
    'bearer YOUR_API_KEY',
  ])('HYG-08 passes with an obvious placeholder Authorization value (%s)', async (value) => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: {
          svc: { url: 'http://svc:8931/mcp', headers: { Authorization: value } },
        },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test.each([
    'Bearer my-token',
    'Bearer insert-your-token-here',
    'Bearer placeholder-token',
    'Bearer replace-me',
    'Bearer your_token',
  ])('HYG-08 passes with a recognizable placeholder identifier (%s)', async (value) => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: {
          svc: { url: 'http://svc:8931/mcp', headers: { Authorization: value } },
        },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test.each([
    'Bearer my-7dc5b1bf88e04bf08a62f0c9a427d617',
    'Bearer your-7dc5b1bf88e04bf08a62f0c9a427d617',
    'Bearer example-7dc5b1bf88e04bf08a62f0c9a427d617',
    'Bearer 7dc5b1bf88e04bf08a62f0c9a427d617-example',
    'Bearer insert-7dc5b1bf88e04bf08a62f0c9a427d617',
    'Bearer my-${API_TOKEN:-literal-secret}',
  ])('HYG-08 fails when a placeholder prefix hides a literal token (%s)', async (value) => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: {
          svc: { url: 'http://svc:8931/mcp', headers: { Authorization: value } },
        },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test.each([
    'Bearer yourTokenHere',
    'Bearer example-token-1',
    'Bearer your-token-xx',
    'Bearer token-goes-here',
    'Bearer this-is-not-a-real-token',
    'Bearer placeholder',
  ])('HYG-08 passes with a cued placeholder phrase (%s)', async (value) => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: {
          svc: { url: 'http://svc:8931/mcp', headers: { Authorization: value } },
        },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 passes with a bare <…> placeholder outside an Authorization header', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { API_TOKEN: '<YOUR_TOKEN>' } } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test.each([
    // Generic credential names are filler, not a placeholder cue.
    'Bearer access-token',
    'Bearer api-key',
    'Bearer secret',
    'Bearer password-123',
    'Bearer private-key',
    'Bearer valid-token',
    'Bearer real-token',
    // A bare pronoun or verb is not a placeholder phrase.
    'Bearer my',
    'Bearer your',
    'Bearer insert',
    'Bearer replace',
    // At most one short numeric segment may ride along with a cue.
    'Bearer your-token-123-456',
    'Bearer example-123-456-789',
    'Bearer your-token-1234',
  ])('HYG-08 fails without a placeholder cue in context (%s)', async (value) => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: {
          svc: { url: 'http://svc:8931/mcp', headers: { Authorization: value } },
        },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test.each([
    ['userinfo password', 'https://svc:literal-password@api.example.com/mcp'],
    ['credential query parameter', 'https://api.example.com/mcp?api_key=literal-value'],
    ['access-token query parameter', 'https://api.example.com/mcp?access_token=literal-value'],
  ])('HYG-08 fails on a literal credential embedded in a URL (%s)', async (_name, url) => {
    const ctx = fakeContext({
      '.mcp.json': JSON.stringify({ mcpServers: { svc: { type: 'http', url } } }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test.each([
    'https://svc:${SVC_PASSWORD}@api.example.com/mcp',
    'https://api.example.com/mcp?api_key=${SVC_API_KEY}',
    'https://api.example.com/mcp?version=1',
  ])('HYG-08 passes with a credential-free or interpolated URL (%s)', async (url) => {
    const ctx = fakeContext({
      '.mcp.json': JSON.stringify({ mcpServers: { svc: { type: 'http', url } } }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 passes when credential-shaped values use ${VAR} interpolation', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { API_TOKEN: '${SVC_API_TOKEN}' } } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 passes with Claude Code .mcp.json path', async () => {
    const ctx = fakeContext({
      '.mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { API_TOKEN: '${SVC_API_TOKEN}' } } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 passes when mcp.json has no credential-shaped fields at all', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { command: 'npx', args: ['-y', '@example/mcp-server'] } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 fails on a literal secret hidden inside an array under a credential-shaped key', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { apiKeys: ['literal-one', 'literal-two'] } } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test('HYG-08 fails on a numeric/boolean credential-shaped value', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { env: { password: 123456 } } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test('HYG-08 does not flag benign fields that merely contain "key"/"auth" as substrings', async () => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({
        mcpServers: { svc: { authorName: 'Jane Doe', keyword: 'search', command: 'npx' } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 reports invalid JSON only for content that actually fails to parse', async () => {
    const invalid = fakeContext({ '.cursor/mcp.json': '{ not json' });
    const outcome = (await check('HYG-08')).run(invalid);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).toContain('not valid JSON');
  });

  test('HYG-08 handles Continue YAML and Codex TOML MCP configuration', async () => {
    const continueCtx = fakeContext({
      '.continue/mcpServers/tool.yaml':
        'name: Tool\nversion: 1.0.0\nschema: v1\nmcpServers:\n  - name: Service\n    env:\n      API_TOKEN: ${API_TOKEN}\n',
    });
    expect((await check('HYG-08')).run(continueCtx).passed).toBe(true);

    const codexCtx = fakeContext({
      '.codex/config.toml': '[mcp_servers.docs]\ncommand = "node"\napi_key = "${DOCS_TOKEN}"\n',
    });
    expect((await check('HYG-08')).run(codexCtx).passed).toBe(true);

    const codexWithoutMcp = fakeContext({ '.codex/config.toml': 'model = "gpt-5-codex"\n' });
    expect((await check('HYG-08')).run(codexWithoutMcp).applicable).toBe(false);

    const opencode = fakeContext({
      'opencode.jsonc':
        '{\n  // MCP servers\n  "mcp": {\n    "docs": {\n      "env": { "API_TOKEN": "${DOCS_TOKEN}" },\n    },\n  },\n}\n',
    });
    expect((await check('HYG-08')).run(opencode).passed).toBe(true);
  });

  test.each([
    ['Cursor ${env:NAME}', '.cursor/mcp.json', '${env:GITHUB_TOKEN}'],
    ['Claude Code ${VAR:-}', '.mcp.json', '${API_TOKEN:-}'],
    ['VS Code ${input:id}', '.vscode/mcp.json', '${input:api-token}'],
    ['VS Code ${env:NAME}', '.vscode/mcp.json', '${env:API_TOKEN}'],
    ['OpenCode {env:VAR}', 'opencode.json', '{env:API_TOKEN}'],
    ['a reference inside a header value', '.mcp.json', 'Bearer ${env:API_TOKEN}'],
  ])('HYG-08 passes with %s', async (_name, file, value) => {
    const config = file.startsWith('opencode')
      ? { mcp: { svc: { type: 'local', command: ['npx'], environment: { API_TOKEN: value } } } }
      : { mcpServers: { svc: { command: 'npx', env: { API_TOKEN: value } } } };
    const ctx = fakeContext({ [file]: JSON.stringify(config) });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test.each([
    ['a literal fallback', '${API_TOKEN:-literal-value-not-interpolated}'],
    ['a literal fallback next to another reference', '${API_TOKEN:-literal-value}${OTHER_TOKEN}'],
  ])('HYG-08 fails on a credential reference with %s', async (_name, value) => {
    const ctx = fakeContext({
      '.mcp.json': JSON.stringify({ mcpServers: { svc: { env: { API_TOKEN: value } } } }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test('HYG-08 allows a fallback on a field that is not credential-shaped', async () => {
    const ctx = fakeContext({
      '.mcp.json': JSON.stringify({
        mcpServers: {
          svc: {
            type: 'http',
            url: '${API_BASE_URL:-https://api.example.com}/mcp',
            headers: { Authorization: 'Bearer ${API_KEY}' },
          },
        },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 ignores VS Code input declarations such as "password": true', async () => {
    const ctx = fakeContext({
      '.vscode/mcp.json': JSON.stringify({
        inputs: [{ type: 'promptString', id: 'api-key', description: 'API Key', password: true }],
        servers: { svc: { command: 'npx', env: { API_KEY: '${input:api-key}' } } },
      }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 passes with a Continue ${{ secrets.NAME }} reference', async () => {
    const ctx = fakeContext({
      '.continue/mcpServers/tool.yaml':
        'name: Tool\nversion: 1.0.0\nschema: v1\nmcpServers:\n  - name: Service\n    command: npx\n    env:\n      API_TOKEN: ${{ secrets.API_TOKEN }}\n',
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 treats Codex *_env_var keys as variable names, not credentials', async () => {
    const ctx = fakeContext({
      '.codex/config.toml':
        '[mcp_servers.docs]\nurl = "https://example.com/mcp"\nbearer_token_env_var = "DOCS_TOKEN"\n',
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(true);
  });

  test('HYG-08 reads Codex env_http_headers values as variable names', async () => {
    const run = async (toml: string) =>
      (await check('HYG-08')).run(fakeContext({ '.codex/config.toml': toml })).passed;
    const server = '[mcp_servers.svc]\nurl = "https://example.com/mcp"\n';
    const envHeaders = '[mcp_servers.svc.env_http_headers]\nX-Api-Key = "SVC_KEY"\n';
    const literalHeaders = '[mcp_servers.svc.http_headers]\nX-Api-Key = "literal-value"\n';

    expect(await run(server + envHeaders)).toBe(true);
    expect(await run('[mcp_servers."my.svc".env_http_headers] # from env\n"X-Api-Key" = "SVC_KEY"\n')).toBe(
      true,
    );
    expect(await run(server + literalHeaders)).toBe(false);
    // The exemption ends with its table.
    expect(await run(server + envHeaders + literalHeaders)).toBe(false);
  });

  test.each([
    ['a value that cannot be a variable name', 'X-Api-Key = "9f3c-77ab-literal"\n'],
    [
      'a next table whose quoted id holds "="',
      'X-Api-Key = "SVC_KEY"\n[mcp_servers."team=b".http_headers]\nX-Api-Key = "literal"\n',
    ],
    [
      'a next table whose quoted id holds "]"',
      'X-Api-Key = "SVC_KEY"\r\n[mcp_servers."b]".http_headers]\r\nX-Api-Key = "literal"\r\n',
    ],
    ['a next array of tables', 'X-Api-Key = "SVC_KEY"\n[[other]]\napi_key = "literal"\n'],
  ])('HYG-08 still fails after an env_http_headers table with %s', async (_label, rest) => {
    const toml = `[mcp_servers.svc.env_http_headers]\n${rest}`;
    expect((await check('HYG-08')).run(fakeContext({ '.codex/config.toml': toml })).passed).toBe(false);
  });

  test('HYG-08 does not exempt a server that is itself named env_http_headers', async () => {
    for (const id of ['env_http_headers', '"x.env_http_headers"']) {
      const toml = `[mcp_servers.${id}]\napi_key = "literal"\n`;
      expect((await check('HYG-08')).run(fakeContext({ '.codex/config.toml': toml })).passed).toBe(false);
    }
  });

  test.each([
    ['an unknown ${prefix:NAME} form', '${foo:API_TOKEN}'],
    ['an unterminated reference', '${env:API_TOKEN'],
    ['a literal that only mentions env:', 'env:API_TOKEN'],
  ])('HYG-08 still fails on %s', async (_name, value) => {
    const ctx = fakeContext({
      '.cursor/mcp.json': JSON.stringify({ mcpServers: { svc: { env: { API_TOKEN: value } } } }),
    });
    expect((await check('HYG-08')).run(ctx).passed).toBe(false);
  });

  test('HYG-05 fails with no LICENSE file', async () => {
    const ctx = fakeContext({});
    const outcome = (await check('HYG-05')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.applicable).not.toBe(false);
  });

  test.each([
    'LICENSE-MIT',
    'LICENSE-APACHE-2.0',
    'LICENSE-APACHE.txt',
    'LICENSE-BSD-3-Clause',
    'LICENSE-GPLv3.md',
    'LICENSE-GPL-2.0-or-later',
    'LICENSE-CC-BY-4.0',
    'LICENSE.rst',
    'LICENCE',
    'license.md',
    'UNLICENSE',
    'COPYING',
  ])('HYG-05 passes with a root %s', async (file) => {
    const outcome = (await check('HYG-05')).run(fakeContext({ [file]: 'text' }));
    expect(outcome).toEqual({ passed: true, evidence: `Found ${file}.` });
  });

  test.each([
    'license.ts',
    'license-checker.js',
    'license-checker',
    'LICENSE-THIRD-PARTY.txt',
    'LICENSE-HEADER.txt',
    'license-template.md',
    'license-mitigation.md',
    'LICENSE-MIT.ts',
    'packages/a/LICENSE',
    'LICENSES/MIT.txt',
    'LICENSES.csv',
  ])('HYG-05 does not count %s as the repository license', async (file) => {
    expect((await check('HYG-05')).run(fakeContext({ [file]: 'text' })).passed).toBe(false);
  });

  test('HYG-05 passes with a LICENSE file', async () => {
    const ctx = fakeContext({ LICENSE: 'MIT' });
    expect((await check('HYG-05')).run(ctx).passed).toBe(true);
  });

  test.each([
    ['composer.json', { license: 'proprietary' }, 'composer.json declares license "proprietary"'],
    ['composer.json', { license: 'UNLICENSED' }, 'composer.json declares license "UNLICENSED"'],
    [
      'composer.json',
      { license: ['proprietary', 'UNLICENSED'] },
      'composer.json declares license ["proprietary","UNLICENSED"]',
    ],
    ['package.json', { license: 'UNLICENSED' }, 'package.json declares license "UNLICENSED"'],
    ['package.json', { license: 'Proprietary' }, 'package.json declares license "Proprietary"'],
  ])(
    'HYG-05 is not applicable when root %s declares a closed-source license',
    async (file, manifest, evidence) => {
      const ctx = fakeContext({ [file]: JSON.stringify(manifest) });
      const outcome = (await check('HYG-05')).run(ctx);
      expect(outcome.passed).toBe(false);
      expect(outcome.applicable).toBe(false);
      expect(outcome.evidence).toBe(`${evidence}; HYG-05 does not apply.`);
    },
  );

  test('HYG-05 still fails when package.json is private without a closed-source license', async () => {
    const ctx = fakeContext({ 'package.json': JSON.stringify({ private: true }) });
    const outcome = (await check('HYG-05')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.applicable).not.toBe(false);
    expect(outcome.evidence).toBe('No LICENSE file at repository root.');
  });

  test('HYG-05 still fails when the license is an SPDX id and no LICENSE file exists', async () => {
    const ctx = fakeContext({ 'package.json': JSON.stringify({ license: 'MIT' }) });
    const outcome = (await check('HYG-05')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.applicable).not.toBe(false);
  });

  test('HYG-05 still fails when a composer license array mixes proprietary with an SPDX id', async () => {
    const ctx = fakeContext({ 'composer.json': JSON.stringify({ license: ['MIT', 'proprietary'] }) });
    const outcome = (await check('HYG-05')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.applicable).not.toBe(false);
  });

  test('HYG-05 still fails when only a nested composer.json is proprietary', async () => {
    const ctx = fakeContext({ 'packages/app/composer.json': JSON.stringify({ license: 'proprietary' }) });
    const outcome = (await check('HYG-05')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.applicable).not.toBe(false);
  });

  test('HYG-05 passes when a LICENSE file exists beside a proprietary declaration', async () => {
    const ctx = fakeContext({
      LICENSE: 'Proprietary',
      'composer.json': JSON.stringify({ license: 'proprietary' }),
    });
    const outcome = (await check('HYG-05')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.applicable).not.toBe(false);
  });

  test('HYG-06 fails when a harness file contains a credential signature', async () => {
    const ctx = fakeContext({ 'AGENTS.md': 'token: sk-abcdefghijklmnopqrstuvwx1234' });
    expect((await check('HYG-06')).run(ctx).passed).toBe(false);
  });

  test('HYG-06 passes with clean harness files', async () => {
    const ctx = fakeContext({ 'AGENTS.md': '# Project\nNo secrets here.' });
    expect((await check('HYG-06')).run(ctx).passed).toBe(true);
  });

  test('HYG-07 fails when a manifest exists but no lockfile is committed', async () => {
    const ctx = fakeContext({ 'package.json': JSON.stringify({ name: 'x' }) });
    expect((await check('HYG-07')).run(ctx).passed).toBe(false);
  });

  test('HYG-07 passes when the lockfile is committed', async () => {
    const ctx = fakeContext({
      'package.json': JSON.stringify({ name: 'x' }),
      'package-lock.json': '{}',
    });
    expect((await check('HYG-07')).run(ctx).passed).toBe(true);
  });

  test.each([
    ['npm-shrinkwrap.json', 'package.json', JSON.stringify({ name: 'x' })],
    ['pdm.lock', 'pyproject.toml', '[project]\nname = "x"\n'],
    ['pylock.toml', 'pyproject.toml', '[project]\nname = "x"\n'],
  ])('HYG-07 accepts %s as the lockfile for %s', async (lockfile, manifest, content) => {
    const ctx = fakeContext({ [manifest]: content, [lockfile]: '' });
    expect((await check('HYG-07')).run(ctx)).toMatchObject({ passed: true, evidence: `Found ${lockfile}.` });
  });
});

describe('agent checks', () => {
  test('AGT-01 fails when no subagents are defined', async () => {
    const ctx = fakeContext({});
    expect((await check('AGT-01')).run(ctx).passed).toBe(false);
  });

  test('AGT-01 passes with a Claude Code subagent', async () => {
    const ctx = fakeContext({ '.claude/agents/reviewer.md': '---\nname: r\ndescription: d\n---\n' });
    expect((await check('AGT-01')).run(ctx).passed).toBe(true);
  });

  test('AGT-02 rejects a subagent missing frontmatter', async () => {
    const ctx = fakeContext({ '.cursor/agents/reviewer.md': '# Reviewer\nNo frontmatter here.' });
    expect((await check('AGT-02')).run(ctx).passed).toBe(false);
  });

  test('AGT-02 passes a subagent with name and description', async () => {
    const ctx = fakeContext({
      '.cursor/agents/reviewer.md':
        '---\nname: reviewer\ndescription: Use when reviewing a diff.\n---\n\nBody.',
    });
    expect((await check('AGT-02')).run(ctx).passed).toBe(true);
  });
});

/** Keeps the specifier out of this file so a self-scan does not treat the test source as a runner. */
function nodeTestSource(source: string): string {
  return source.replaceAll('__NODE_TEST__', ['node', 'test'].join(':'));
}

describe('sensor checks', () => {
  const passes = async (id: string, files: Record<string, string>) =>
    (await check(id)).run(fakeContext(files)).passed;

  test('SNS-01 recognizes Ruby test runners', async () => {
    expect(await passes('SNS-01', { Gemfile: '', '.rspec': '--color\n' })).toBe(true);
    expect(await passes('SNS-01', { Gemfile: "group :test do\n  gem 'rspec-rails', '~> 7.0'\nend\n" })).toBe(
      true,
    );
    expect(await passes('SNS-01', { Gemfile: 'gem "minitest"\n' })).toBe(true);
    expect(await passes('SNS-01', { Gemfile: "# gem 'rspec'\ngem 'rspec-benchmark'\n" })).toBe(false);
    expect(await passes('SNS-01', { Gemfile: "=begin\ngem 'rspec'\n=end\n" })).toBe(false);
    expect(await passes('SNS-01', { Gemfile: "=begin\nold\n=end\ngem 'rspec'\n" })).toBe(true);
  });

  test('SNS-01 recognizes .NET test projects', async () => {
    const ref = '<PackageReference Include="Microsoft.NET.Test.Sdk" Version="18.0.0" />';
    expect(await passes('SNS-01', { 'test/App.Tests.csproj': `<Project>${ref}</Project>` })).toBe(true);
    expect(await passes('SNS-01', { 'T.csproj': '<Project Sdk="MSTest.Sdk/4.1.0"></Project>' })).toBe(true);
    expect(await passes('SNS-01', { 'T.csproj': '<Project Sdk="MSTest.Sdk"></Project>' })).toBe(true);
    expect(
      await passes('SNS-01', { 'T.csproj': "<PackageReference Include='Microsoft.NET.Test.Sdk' />" }),
    ).toBe(true);
    expect(await passes('SNS-01', { 'App.csproj': `<Project><!-- ${ref} --></Project>` })).toBe(false);
  });

  test('SNS-01 matches a blank-line Gemfile in linear time', async () => {
    const started = performance.now();
    expect(await passes('SNS-01', { Gemfile: '\n'.repeat(32 * 1024) })).toBe(false);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  test('SNS-01 strips unclosed .csproj comments in linear time', async () => {
    const started = performance.now();
    expect(await passes('SNS-01', { 'App.csproj': '<!--'.repeat(128 * 1024) })).toBe(false);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  test('SNS-02 and SNS-04 credit RuboCop and Standard as linter and formatter', async () => {
    for (const files of [
      { Gemfile: '', '.rubocop.yml': 'AllCops:\n  NewCops: enable\n' },
      { Gemfile: "gem 'standard', require: false\n" },
    ]) {
      expect(await passes('SNS-02', files)).toBe(true);
      expect(await passes('SNS-04', files)).toBe(true);
    }
    expect(await passes('SNS-04', { Gemfile: "gem 'rails'\n" })).toBe(false);
  });

  test('SNS-04 recognizes ruff.toml and the .NET SDK formatter', async () => {
    expect(await passes('SNS-04', { 'ruff.toml': 'line-length = 100\n' })).toBe(true);
    expect(await passes('SNS-04', { '.ruff.toml': '' })).toBe(true);
    expect(await passes('SNS-04', { 'App.csproj': '<Project />' })).toBe(true);
    expect(await passes('SNS-04', { 'App.sln': '', 'App.vbproj': '<Project />' })).toBe(true);
    // dotnet format does not support C++ or F#, so a solution alone proves nothing.
    expect(await passes('SNS-04', { 'Engine.sln': '', 'Engine.vcxproj': '<Project />' })).toBe(false);
  });

  test('SNS-05 counts test files of Kotlin, Swift, Scala, Dart, Elixir, C/C++, PHP and Terraform', async () => {
    for (const file of [
      'okio/src/commonTest/kotlin/okio/BufferTest.kt',
      'Tests/AlamofireTests/SessionTests.swift',
      'os/test/src/WatchTests.scala',
      'src/FooSpec.scala',
      'pkgs/http/test/http_test.dart',
      'installer/test/phx_test.exs',
      'src/parser_test.cpp',
      'tests/test_parser.c',
      'tests/UserTest.php',
      'tests/vpc.tftest.hcl',
      'src/JavaTests.java',
    ]) {
      expect(await passes('SNS-05', { [file]: '' })).toBe(true);
    }
    for (const file of ['src/Latest.kt', 'src/Contest.scala', 'lib/attest.swift', 'src/protest.c']) {
      expect(await passes('SNS-05', { [file]: '' })).toBe(false);
    }
  });

  test('sensors give credit in Swift, Dart, C/C++, Elixir, Scala and Terraform repositories', async () => {
    const cases: Array<[string, Record<string, string>, boolean]> = [
      ['SNS-01', { 'Package.swift': '.testTarget(name: "T")' }, true],
      ['SNS-01', { 'Package.swift': '.target(name: "T")' }, false],
      ['SNS-01', { 'pubspec.yaml': 'dev_dependencies:\n  test: ^1.0.0\n', 'lib/a.dart': '' }, true],
      ['SNS-01', { 'pubspec.yaml': 'name: x\n', 'lib/a.dart': '' }, false],
      ['SNS-01', { 'CMakeLists.txt': 'enable_testing()\nadd_test(a b)', 'src/a.c': '' }, true],
      ['SNS-01', { 'CMakeLists.txt': 'project(x)', 'src/a.c': '' }, false],
      ['SNS-01', { 'mix.exs': '', 'test/a_test.exs': '' }, true],
      ['SNS-01', { 'mix.exs': '' }, false],
      ['SNS-01', { 'build.sbt': 'libraryDependencies += "org.scalatest" %% "scalatest" % "3"' }, true],
      ['SNS-01', { 'main.tf': '', 'tests/a.tftest.hcl': '' }, true],
      ['SNS-01', { 'main.tf': '' }, false],
      ['SNS-02', { '.swiftlint.yml': '' }, true],
      ['SNS-02', { '.clang-tidy': '' }, true],
      ['SNS-02', { '.credo.exs': '' }, true],
      ['SNS-02', { 'pubspec.yaml': '', 'analysis_options.yaml': '', 'lib/a.dart': '' }, true],
      ['SNS-02', { 'analysis_options.yaml': '' }, false],
      ['SNS-02', { '.tflint.hcl': '' }, true],
      ['SNS-03', { 'Package.swift': '' }, true],
      ['SNS-03', { 'pubspec.yaml': '', 'lib/a.dart': '' }, true],
      ['SNS-03', { 'CMakeLists.txt': '', 'src/a.c': '' }, true],
      ['SNS-03', { 'build.sbt': '' }, true],
      ['SNS-03', { 'mix.exs': 'deps: [{:dialyxir, "~> 1.0"}]' }, true],
      ['SNS-03', { 'mix.exs': '' }, false],
      ['SNS-03', { 'main.tf': '' }, false],
      ['SNS-04', { '.swiftformat': '' }, true],
      ['SNS-04', { '.clang-format': '' }, true],
      ['SNS-04', { '.formatter.exs': '' }, true],
      ['SNS-04', { '.scalafmt.conf': '' }, true],
      ['SNS-04', { 'pubspec.yaml': '', 'lib/a.dart': '' }, true],
      ['SNS-04', { 'main.tf': '' }, true],
      ['SNS-04', { 'CMakeLists.txt': '', 'src/a.c': '' }, false],
    ];
    for (const [id, files, expected] of cases) {
      expect(await passes(id, files), `${id} ${JSON.stringify(files)}`).toBe(expected);
    }
  });

  test('mixed-stack repos do not earn credit for a stray manifest', async () => {
    const node = { 'package.json': '{}' };
    // Terraform folder inside an application repo, formatter never run
    expect(await passes('SNS-04', { ...node, 'infra/main.tf': '' })).toBe(false);
    expect(
      await passes('SNS-04', {
        ...node,
        'infra/main.tf': '',
        '.github/workflows/ci.yml': 'run: terraform fmt -check',
      }),
    ).toBe(true);
    expect(await passes('SNS-04', { ...node, 'deploy/envs/prod/main.tf': '' })).toBe(false);
    // CMakeLists.txt with no C/C++ sources, and a vendored one
    expect(await passes('SNS-03', { ...node, 'CMakeLists.txt': 'project(x)' })).toBe(false);
    expect(await passes('SNS-03', { 'requirements.txt': '', 'CMakeLists.txt': '', 'native/a.cpp': '' })).toBe(
      true,
    );
    expect(await passes('SNS-03', { ...node, 'CMakeLists.txt': '', 'deps/z/a.c': '' })).toBe(false);
    // pubspec.yaml without Dart sources, and a nested one
    expect(await passes('SNS-04', { ...node, 'pubspec.yaml': '' })).toBe(false);
    expect(await passes('SNS-04', { ...node, 'app/pubspec.yaml': '', 'app/lib/a.dart': '' })).toBe(false);
    expect(await passes('SNS-04', { 'pubspec.yaml': '', 'lib/a.dart': '' })).toBe(true);
    expect(await passes('SNS-03', { ...node, 'ios/Runner.xcodeproj/project.pbxproj': '' })).toBe(false);
    expect(await passes('SNS-03', { 'App.xcodeproj/project.pbxproj': '' })).toBe(true);
    expect(await passes('SNS-04', { 'main.tf': '' })).toBe(true);
  });

  test('workspace packages earn sensor credit that the root lacks', async () => {
    const root = { 'pnpm-workspace.yaml': "packages:\n  - 'libs/*'\n", 'package.json': '{}' };
    expect(
      await passes('SNS-01', { ...root, 'libs/a/package.json': '{"scripts":{"test":"vitest run"}}' }),
    ).toBe(true);
    expect(
      await passes('SNS-02', { ...root, 'libs/a/package.json': '{"devDependencies":{"eslint":"9"}}' }),
    ).toBe(true);
    expect(
      await passes('SNS-03', { ...root, 'libs/a/tsconfig.json': '{}', 'libs/a/package.json': '{}' }),
    ).toBe(true);
    expect(
      await passes('SNS-01', {
        'pkgs/http/pubspec.yaml': 'dev_dependencies:\n  test: ^1.0.0\n',
        'pkgs/http/lib/a.dart': '',
      }),
    ).toBe(true);
    expect(await passes('SNS-01', { 'services/api/go.mod': 'module x', 'services/api/a_test.go': '' })).toBe(
      true,
    );
    // repository with no root manifest at all: backend/ and frontend/
    expect(await passes('SNS-02', { 'frontend/package.json': '{"devDependencies":{"eslint":"9"}}' })).toBe(
      true,
    );
  });

  test('workspace package credit ignores examples, vendored trees and unrelated folders', async () => {
    const root = { 'package.json': '{}' };
    expect(
      await passes('SNS-01', { ...root, 'examples/a/package.json': '{"scripts":{"test":"vitest"}}' }),
    ).toBe(false);
    expect(
      await passes('SNS-01', {
        ...root,
        'packages/x/node_modules/y/package.json': '{"scripts":{"test":"vitest"}}',
      }),
    ).toBe(false);
    expect(await passes('SNS-01', { ...root, 'tools/a/package.json': '{"scripts":{"test":"vitest"}}' })).toBe(
      false,
    );
    expect(
      await passes('SNS-01', { ...root, 'packages/a/b/c/package.json': '{"scripts":{"test":"vitest"}}' }),
    ).toBe(false);
  });

  test('a vendored .sln or .csproj does not make a repository .NET', async () => {
    expect(await passes('SNS-03', { 'deps/lib/lib.sln': '' })).toBe(false);
    expect(await passes('SNS-03', { 'src/App.sln': '' })).toBe(true);
    expect(await passes('SNS-04', { 'deps/lib/lib.csproj': '' })).toBe(false);
  });

  test('Make and autotools C projects earn type and test credit', async () => {
    const c = { 'src/a.c': '', 'src/b.c': '', 'src/c.c': '' };
    expect(await passes('SNS-03', { Makefile: 'all:', ...c })).toBe(true);
    expect(await passes('SNS-01', { Makefile: 'all:\ncheck:\n\t./run', ...c })).toBe(true);
    expect(await passes('SNS-01', { Makefile: 'all:', ...c })).toBe(false);
    expect(await passes('SNS-01', { 'Makefile.am': 'TESTS = t1', 'configure.ac': '', ...c })).toBe(true);
    // a Makefile used as a task runner in a JavaScript repo, even with a few native sources, is not a C repo
    expect(await passes('SNS-03', { Makefile: 'test:\n\tnpm test', 'package.json': '{}', ...c })).toBe(false);
    expect(await passes('SNS-01', { Makefile: 'test:\n\tpytest', 'pyproject.toml': '', ...c })).toBe(false);
    // Python/Ruby/Node repositories whose manifest is not on the usual list, with native extensions
    for (const manifest of [
      'requirements.txt',
      'requirements-dev.txt',
      'Pipfile',
      'setup.cfg',
      'tox.ini',
      'x.gemspec',
      'Rakefile',
      'deno.json',
    ]) {
      expect(
        await passes('SNS-03', {
          Makefile: 'test:\n\tpytest',
          [manifest]: '',
          'ext/a.c': '',
          'ext/b.c': '',
          'ext/c.c': '',
        }),
      ).toBe(false);
      // tox.ini is itself pytest configuration for SNS-01, independent of the C detection
      if (manifest === 'tox.ini') continue;
      expect(
        await passes('SNS-01', {
          Makefile: 'test:\n\tpytest',
          [manifest]: '',
          'ext/a.c': '',
          'ext/b.c': '',
          'ext/c.c': '',
        }),
      ).toBe(false);
    }
    // no root manifest at all, but the code is mostly Python or JavaScript
    const py = { 'pkg/a.py': '', 'pkg/b.py': '', 'pkg/c.py': '', 'pkg/d.py': '' };
    expect(
      await passes('SNS-03', {
        Makefile: 'test:\n\tpytest',
        'ext/a.c': '',
        'ext/b.c': '',
        'ext/c.c': '',
        ...py,
      }),
    ).toBe(false);
    expect(
      await passes('SNS-03', {
        'configure.ac': '',
        'Makefile.am': '',
        'ext/a.c': '',
        'ext/b.c': '',
        'ext/c.c': '',
        ...py,
      }),
    ).toBe(false);
    // Lua/jq style: C with a few scripts or tests in other languages still counts
    expect(
      await passes('SNS-03', {
        Makefile: 'all:',
        'a.c': '',
        'b.c': '',
        'c.c': '',
        'd.c': '',
        'tools/x.py': '',
      }),
    ).toBe(true);
    // too few sources, and vendored sources
    expect(await passes('SNS-03', { Makefile: 'all:', 'a.c': '' })).toBe(false);
    expect(
      await passes('SNS-03', { Makefile: 'all:', 'deps/x/a.c': '', 'deps/x/b.c': '', 'deps/x/c.c': '' }),
    ).toBe(false);
  });

  test('.NET analyzers and a centrally declared test SDK earn credit', async () => {
    const proj = { 'src/App.csproj': '<Project/>' };
    expect(
      await passes('SNS-02', { ...proj, '.editorconfig': 'dotnet_diagnostic.CA1062.severity = warning' }),
    ).toBe(true);
    expect(
      await passes('SNS-02', { ...proj, '.editorconfig': 'dotnet_style_qualification_for_field = false' }),
    ).toBe(false);
    expect(
      await passes('SNS-02', {
        ...proj,
        'Directory.Build.props': '<PackageReference Include="StyleCop.Analyzers" />',
      }),
    ).toBe(true);
    expect(
      await passes('SNS-02', {
        ...proj,
        'Directory.Build.props': '<EnableNETAnalyzers>true</EnableNETAnalyzers>',
      }),
    ).toBe(true);
    expect(
      await passes('SNS-02', {
        ...proj,
        'Directory.Build.props': '<TreatWarningsAsErrors>true</TreatWarningsAsErrors>',
      }),
    ).toBe(false);
    // an .editorconfig with analyzer rules in a repository that is not .NET, or only in a vendored tree
    expect(
      await passes('SNS-02', {
        'package.json': '{}',
        '.editorconfig': 'dotnet_diagnostic.CA1062.severity = warning',
      }),
    ).toBe(false);
    expect(
      await passes('SNS-02', {
        ...proj,
        'deps/x/.editorconfig': 'dotnet_diagnostic.CA1062.severity = warning',
      }),
    ).toBe(false);
    expect(
      await passes('SNS-01', {
        ...proj,
        'tests/T.Tests/T.Tests.csproj': '<Project/>',
        'Directory.Packages.props': '<PackageVersion Include="Microsoft.NET.Test.Sdk" Version="17" />',
      }),
    ).toBe(true);
    expect(
      await passes('SNS-01', {
        ...proj,
        'Directory.Packages.props': '<PackageVersion Include="Newtonsoft.Json" Version="13" />',
      }),
    ).toBe(false);
    expect(
      await passes('SNS-01', {
        'package.json': '{}',
        'Directory.Packages.props': '<PackageVersion Include="Microsoft.NET.Test.Sdk" />',
      }),
    ).toBe(false);
  });

  test('Ruby static type checkers earn SNS-03', async () => {
    const gem = { Gemfile: 'source "https://rubygems.org"\n' };
    expect(await passes('SNS-03', { ...gem, 'sorbet/config': '--dir=.' })).toBe(true);
    expect(await passes('SNS-03', { ...gem, Steepfile: '' })).toBe(true);
    expect(await passes('SNS-03', { Gemfile: 'gem "sorbet", group: :development' })).toBe(true);
    expect(await passes('SNS-03', { Gemfile: 'gem "steep"' })).toBe(true);
    expect(await passes('SNS-03', { ...gem, 'x.gemspec': "spec.add_development_dependency 'sorbet'" })).toBe(
      true,
    );
    // runtime-only checks, comments, and non-Ruby repositories
    expect(await passes('SNS-03', { Gemfile: 'gem "sorbet-runtime"' })).toBe(false);
    expect(await passes('SNS-03', { Gemfile: '# gem "sorbet"' })).toBe(false);
    expect(await passes('SNS-03', gem)).toBe(false);
    expect(await passes('SNS-03', { 'package.json': '{}', 'sorbet/config': '' })).toBe(false);
  });

  test('C/C++ sensors ignore vendored dependency trees', async () => {
    expect(
      await passes('SNS-01', {
        'CMakeLists.txt': 'project(x)',
        'deps/hiredis/CMakeLists.txt': 'enable_testing()',
      }),
    ).toBe(false);
    expect(await passes('SNS-04', { 'CMakeLists.txt': '', 'deps/jemalloc/.clang-format': '' })).toBe(false);
    expect(await passes('SNS-04', { 'CMakeLists.txt': '', 'src/.clang-format': '' })).toBe(true);
  });

  test('SNS-05 counts Ruby *_test.rb and .NET *Tests.cs files', async () => {
    expect(await passes('SNS-05', { 'lib/user_test.rb': '' })).toBe(true);
    expect(await passes('SNS-05', { 'src/App.Tests/UserTests.cs': '' })).toBe(true);
    expect(await passes('SNS-05', { 'src/Latest.cs': '' })).toBe(false);
  });

  test('detects every supported ecosystem and sensor configuration family', async () => {
    const ctx = fakeContext({
      'package.json': JSON.stringify({
        scripts: { test: 'vitest run' },
        dependencies: { 'phpunit/phpunit': '*', 'friendsofphp/php-cs-fixer': '*' },
        devDependencies: { vitest: '*', eslint: '*', prettier: '*', 'laravel/pint': '*' },
        prettier: {},
      }),
      'pyproject.toml': '[tool.pytest.ini_options]\n[tool.ruff]\n[tool.mypy]\n[tool.pyright]\n',
      'requirements.txt': 'pytest',
      'go.mod': 'module example.test/app',
      'example_test.go': 'package app',
      'Cargo.toml': '[package]\nname = "app"',
      'tests/unit.rs': '#[test] fn works() {}',
      'pom.xml': '<artifactId>spotless-maven-plugin</artifactId>',
      Gemfile: 'source "https://rubygems.org"',
      'composer.json': JSON.stringify({
        require: { 'friendsofphp/php-cs-fixer': '*', 'laravel/pint': '*' },
        'require-dev': { 'phpunit/phpunit': '*', 'pestphp/pest': '*' },
      }),
      'app.csproj': '<Project />',
      'phpunit.xml': '<phpunit />',
      'tests/Pest.php': '<?php',
      'phpstan.neon': 'level: 8',
      'ty.toml': '[tool.ty]',
      'pyrightconfig.json': '{}',
      'biome.json': '{}',
      '.php-cs-fixer.php': '<?php',
      'src.test.ts': ['import { test } from "node:', 'test"'].join(''),
    });

    expect(detectEcosystems(ctx)).toEqual(['node', 'python', 'go', 'rust', 'java', 'ruby', 'php', 'dotnet']);
    for (const id of ['SNS-01', 'SNS-02', 'SNS-03', 'SNS-04']) {
      expect((await check(id)).run(ctx).passed).toBe(true);
    }
  });

  test('SNS-01 ignores npm default placeholder test script', async () => {
    const ctx = fakeContext({
      'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }),
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(false);
  });

  test('SNS-03 auto-passes statically typed ecosystems', async () => {
    const ctx = fakeContext({ 'go.mod': 'module example.com/app\n' });
    const outcome = (await check('SNS-03')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('go');
  });

  test('Gradle Kotlin DSL supplies test, lint, and formatter evidence at the root', async () => {
    const ctx = fakeContext({
      'build.gradle.kts': [
        'plugins {',
        '  kotlin("jvm") version "2.2.0"',
        '  checkstyle',
        '  id("com.diffplug.spotless") version "8.0.0"',
        '}',
        'tasks.test { useJUnitPlatform() }',
      ].join('\n'),
    });
    for (const [id, tool] of [
      ['SNS-01', 'Gradle test configuration'],
      ['SNS-02', 'Checkstyle'],
      ['SNS-04', 'Spotless'],
    ] as const) {
      const result = (await check(id)).run(ctx);
      expect(result).toMatchObject({ passed: true, evidence: expect.stringContaining(tool) });
      expect(result.evidence).toContain('build.gradle.kts');
    }
  });

  test('Gradle Kotlin DSL credits a statically included subproject and names its build file', async () => {
    const path = 'apps/service/build.gradle.kts';
    const ctx = fakeContext({
      'settings.gradle.kts': 'rootProject.name = "sample"\ninclude(\n  ":apps:service",\n  "utils",\n)',
      [path]: [
        'plugins {',
        '  id("org.jetbrains.kotlin.jvm")',
        '  id("org.jlleitschuh.gradle.ktlint")',
        '  id("com.diffplug.spotless")',
        '}',
        'dependencies { testImplementation(kotlin("test")) }',
      ].join('\n'),
    });
    for (const id of ['SNS-01', 'SNS-02', 'SNS-03', 'SNS-04']) {
      expect((await check(id)).run(ctx)).toMatchObject({
        passed: true,
        evidence: expect.stringContaining(path),
      });
    }
  });

  test('Gradle settings, commented-out declarations and unapplied plugins do not earn sensor credit', async () => {
    const ctx = fakeContext({
      'settings.gradle.kts': '// include("demo")\ninclude("app")',
      'app/build.gradle.kts': [
        'plugins {',
        '  kotlin("jvm") version "2.2.0" apply false',
        '  id("org.jlleitschuh.gradle.ktlint") version "13.0.0" apply false',
        '  id("com.diffplug.spotless") version "8.0.0" apply false',
        '}',
        '// useJUnitPlatform()',
        '/* Nested comment /* explanation */',
        'testImplementation("junit:junit:4.13.2")',
        '*/',
        'val sample = """',
        'useJUnitPlatform()',
        '"""',
      ].join('\n'),
      'demo/build.gradle.kts':
        'plugins { kotlin("jvm"); checkstyle; id("com.diffplug.spotless") }\n' +
        'dependencies { testImplementation("junit:junit:4.13.2") }',
    });
    for (const id of ['SNS-01', 'SNS-02', 'SNS-03', 'SNS-04']) {
      expect((await check(id)).run(ctx).passed).toBe(false);
    }
  });

  test('Gradle Kotlin DSL resolves applied plugin aliases from the default version catalog', async () => {
    const path = 'app/build.gradle.kts';
    const ctx = fakeContext({
      'settings.gradle.kts': 'include("app")',
      'gradle/libs.versions.toml': [
        '[versions]',
        'kotlin = "2.2.0"',
        'detekt = "2.0.0-alpha.7"',
        'spotless = "8.0.0"',
        '[plugins]',
        'kotlin-jvm = { id = "org.jetbrains.kotlin.jvm", version.ref = "kotlin" }',
        'code_quality = { version.ref = "detekt", id = "dev.detekt" } # lint',
        'formatting = { id = "com.diffplug.spotless", version.ref = "spotless" }',
      ].join('\n'),
      [path]: [
        'plugins {',
        '  alias(libs.plugins.kotlin.jvm)',
        '  alias(libs.plugins.code.quality)',
        '  alias(libs.plugins.formatting)',
        '}',
        'testing { suites { val test = named<JvmTestSuite>("test") { useJUnitJupiter() } } }',
      ].join('\n'),
    });
    for (const [id, tool] of [
      ['SNS-01', 'Gradle test configuration'],
      ['SNS-02', 'detekt'],
      ['SNS-03', 'Gradle JVM or Android plugin'],
      ['SNS-04', 'Spotless'],
    ] as const) {
      const result = (await check(id)).run(ctx);
      expect(result).toMatchObject({ passed: true, evidence: expect.stringContaining(tool) });
      expect(result.evidence).toContain(path);
    }
  });

  test('Gradle Kotlin DSL follows a literal projectDir and skips dynamic project directories', async () => {
    const path = 'modules/actual/build.gradle.kts';
    const ctx = fakeContext({
      'settings.gradle.kts': [
        'include(":app", "dynamic")',
        'project(":app").projectDir = file("modules/actual")',
        'project(":dynamic").projectDir = resolveLocation()',
      ].join('\n'),
      [path]: 'plugins { id("com.diffplug.spotless") }',
      'app/build.gradle.kts': 'plugins { checkstyle }',
      'dynamic/build.gradle.kts': 'plugins { kotlin("jvm") }',
    });
    expect((await check('SNS-02')).run(ctx).passed).toBe(false);
    expect((await check('SNS-03')).run(ctx).passed).toBe(false);
    expect((await check('SNS-04')).run(ctx)).toMatchObject({
      passed: true,
      evidence: expect.stringContaining(path),
    });
  });

  test.each([
    'test-junit = "junit:junit:4.13.2"',
    'test-junit = { module = "org.junit.jupiter:junit-jupiter", version = "5.11.0" }',
    'test-junit = { group = "org.jetbrains.kotlin", name = "kotlin-test-junit5", version = "2.2.0" }',
  ])('Gradle Kotlin DSL recognizes test library declared as %s', async (declaration) => {
    const ctx = fakeContext({
      'build.gradle.kts': 'dependencies { testImplementation(libs.test.junit) }',
      'gradle/libs.versions.toml': `[libraries]\n${declaration}`,
    });
    expect((await check('SNS-01')).run(ctx)).toMatchObject({
      passed: true,
      evidence: expect.stringContaining('build.gradle.kts'),
    });
  });

  test('Gradle Kotlin DSL does not count JUnit aliases unused by the test configuration', async () => {
    const ctx = fakeContext({
      'build.gradle.kts': 'dependencies { implementation(libs.junit); testImplementation(libs.util) }',
      'gradle/libs.versions.toml': '[libraries]\njunit = "junit:junit:4.13.2"\nutil = "org.example:util:1.0"',
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(false);
  });

  test('Gradle Kotlin DSL ignores unapplied, unknown, and out-of-block plugin references', async () => {
    const ctx = fakeContext({
      'settings.gradle.kts': 'include("app")',
      'gradle/libs.versions.toml': [
        '[plugins]',
        'unused = { id = "org.jetbrains.kotlin.jvm", version = "2.2.0" }',
        'spotless = { id = "com.diffplug.spotless", version = "8.0.0" }',
        '[libraries]',
        'ktlint = { id = "org.jlleitschuh.gradle.ktlint", version = "13.0.0" }',
      ].join('\n'),
      'app/build.gradle.kts': [
        'plugins {',
        '  alias(libs.plugins.spotless) apply false',
        '  alias(libs.plugins.ktlint)',
        '}',
        'buildscript {',
        '  plugins { id("dev.detekt") }',
        '}',
        'val checkstyle = false',
      ].join('\n'),
    });
    for (const id of ['SNS-02', 'SNS-03', 'SNS-04']) {
      expect((await check(id)).run(ctx).passed).toBe(false);
    }
  });

  test('SNS-02 fails with no linter configuration', async () => {
    const ctx = fakeContext({});
    expect((await check('SNS-02')).run(ctx).passed).toBe(false);
  });

  test('SNS-02 passes with an eslintrc', async () => {
    const ctx = fakeContext({ '.eslintrc.json': '{}' });
    expect((await check('SNS-02')).run(ctx).passed).toBe(true);
  });

  test('SNS-04 fails with no formatter configuration', async () => {
    const ctx = fakeContext({});
    expect((await check('SNS-04')).run(ctx).passed).toBe(false);
  });

  test('SNS-04 passes with a .prettierrc', async () => {
    const ctx = fakeContext({ '.prettierrc': '{}' });
    expect((await check('SNS-04')).run(ctx).passed).toBe(true);
  });

  test.each([
    '.prettierrc.json5',
    '.prettierrc.mjs',
    '.prettierrc.ts',
    '.prettierrc.mts',
    '.prettierrc.cts',
    'prettier.config.ts',
    'prettier.config.mts',
    'prettier.config.cts',
    'packages/web/prettier.config.mjs',
  ])('SNS-04 recognizes the prettier config %s', async (file) => {
    const result = (await check('SNS-04')).run(fakeContext({ [file]: 'export default {};' }));
    expect(result).toMatchObject({
      passed: true,
      evidence: expect.stringContaining('prettier configuration'),
    });
  });

  test('SNS-04 passes with an oxfmt config file or oxfmt in devDependencies', async () => {
    for (const file of ['.oxfmtrc.json', '.oxfmtrc.jsonc', 'oxfmt.config.ts', 'oxfmt.config.mts']) {
      const result = (await check('SNS-04')).run(fakeContext({ [file]: '{}' }));
      expect(result.passed).toBe(true);
      expect(result.evidence).toContain('oxfmt configuration');
    }
    const withDep = fakeContext({
      'package.json': JSON.stringify({ devDependencies: { oxfmt: '0.73.0' } }),
    });
    expect((await check('SNS-04')).run(withDep).passed).toBe(true);
  });

  test('SNS-05 fails with no test files', async () => {
    const ctx = fakeContext({});
    expect((await check('SNS-05')).run(ctx).passed).toBe(false);
  });

  test('SNS-05 passes with at least one test file', async () => {
    const ctx = fakeContext({ 'src/foo.test.ts': 'test stuff' });
    expect((await check('SNS-05')).run(ctx).passed).toBe(true);
  });

  test('SNS-01 passes with phpunit.xml (issue #72 Laravel case)', async () => {
    const ctx = fakeContext({
      'phpunit.xml': '<phpunit></phpunit>',
      'tests/FooTest.php': '<?php',
      'composer.json': '{}',
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(true);
    expect((await check('SNS-05')).run(ctx).passed).toBe(true);
  });

  test('SNS-01 fails with composer.json alone and no PHP test config', async () => {
    const ctx = fakeContext({ 'composer.json': '{}' });
    const outcome = (await check('SNS-01')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).toBe('No test runner configuration or test script detected.');
  });

  test('SNS-01 passes on Rust unit tests inside src/ with no tests/ directory', async () => {
    const ctx = fakeContext({
      'Cargo.toml': '[package]\nname = "app"',
      'src/lib.rs':
        'pub fn add(a: i32, b: i32) -> i32 { a + b }\n\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn adds() {}\n}\n',
    });
    const outcome = (await check('SNS-01')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('cargo test');
    expect(outcome.evidence).toContain('src/lib.rs');
  });

  test('SNS-01 fails on a Rust crate with no tests', async () => {
    const ctx = fakeContext({
      'Cargo.toml': '[package]\nname = "app"',
      'src/main.rs': 'fn main() {}\n',
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(false);
  });

  test.each([
    '// #[test]\nfn main() {}',
    '/* outer /* #[test] */ still a comment */\nfn main() {}',
    'const EXAMPLE: &str = "#[test]";',
    'const EXAMPLE: &str = r#"#[test]"#;',
    '#[cfg(test)]\nfn helper() {}',
  ])('SNS-01 ignores Rust test markers in comments, strings, and cfg-only helpers: %s', async (source) => {
    const ctx = fakeContext({ 'Cargo.toml': '[package]\nname = "app"', 'src/lib.rs': source });
    const expected = false;
    expect((await check('SNS-01')).run(ctx).passed).toBe(expected);
  });

  test('SNS-01 does not treat an example target as a default Rust unit test', async () => {
    const ctx = fakeContext({
      'Cargo.toml': '[package]\nname = "app"',
      'examples/example.rs': '#[test]\nfn example() {}',
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(false);
  });

  test('SNS-01 finds Rust test attributes after character literals and lifetimes', async () => {
    const ctx = fakeContext({
      'Cargo.toml': '[package]\nname = "app"',
      'src/lib.rs': `fn quote<'a>(s: &'a str) -> char { '"' }\n#[test]\nfn check() {}`,
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(true);
  });

  test('SNS-01 passes when a test file loads node:test and there is no package.json', async () => {
    const ctx = fakeContext({
      'scripts/test/a.test.js': nodeTestSource(
        "const { test } = require('__NODE_TEST__');\ntest('ok', () => {});\n",
      ),
    });
    const outcome = (await check('SNS-01')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('node --test');
    expect(outcome.evidence).toContain('scripts/test/a.test.js');
  });

  test('SNS-01 passes on an ESM node:test import', async () => {
    const ctx = fakeContext({
      'a.test.mjs': nodeTestSource("import { test } from '__NODE_TEST__';\ntest('ok', () => {});\n"),
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(true);
  });

  test('SNS-01 passes on a dynamic node:test import', async () => {
    const ctx = fakeContext({
      'a.test.js': nodeTestSource("const { test } = await import('__NODE_TEST__');\n"),
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(true);
  });

  test('SNS-01 passes when a file under test/ loads a node:test subpath', async () => {
    const ctx = fakeContext({
      'test/helper.js': nodeTestSource("const reporters = require('__NODE_TEST__/reporters');\n"),
    });
    expect((await check('SNS-01')).run(ctx).passed).toBe(true);
  });

  test('SNS-01 does not treat a bare test file or a CI node --test line as a runner', async () => {
    const ctx = fakeContext({
      'a.test.js': "test('ok', () => {});\n",
      '.github/workflows/ci.yml': 'run: node --test a.test.js\n',
      'README.md': nodeTestSource('Run node --test or require("__NODE_TEST__").\n'),
    });
    const outcome = (await check('SNS-01')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).toBe(
      'Found 1 test file(s), e.g. a.test.js, but no test runner or standard entry point detected.',
    );
  });

  test('SNS-01 does not treat node:assert as the built-in test runner', async () => {
    const ctx = fakeContext({
      'a.test.js': "const assert = require('node:assert');\n",
    });
    const outcome = (await check('SNS-01')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).toContain('a.test.js');
    expect(outcome.evidence).toContain('no test runner or standard entry point');
  });

  test('SNS-01 still passes a package.json script that runs node --test', async () => {
    const ctx = fakeContext({
      'package.json': JSON.stringify({ scripts: { test: 'node --test' } }),
    });
    const outcome = (await check('SNS-01')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('package.json test script');
  });

  test('SNS-03 recognizes Astral ty.toml and [tool.ty] tables, including nested projects', async () => {
    const rootToml = fakeContext({ 'ty.toml': '[rules]\n' });
    expect((await check('SNS-03')).run(rootToml).evidence).toContain('ty configuration');

    const nestedToml = fakeContext({ 'packages/api/ty.toml': '[rules]\n' });
    expect((await check('SNS-03')).run(nestedToml).passed).toBe(true);

    const rootTable = fakeContext({
      'pyproject.toml': '[tool.ty.rules]\nindex-out-of-bounds = "ignore"\n',
    });
    expect((await check('SNS-03')).run(rootTable).passed).toBe(true);

    const nestedTable = fakeContext({
      'packages/api/pyproject.toml': '[tool.ty.src]\ninclude = ["src"]\n',
    });
    expect((await check('SNS-03')).run(nestedTable).passed).toBe(true);

    const overrides = fakeContext({
      'pyproject.toml': '[[tool.ty.overrides]]\ninclude = ["tests"]\n',
    });
    expect((await check('SNS-03')).run(overrides).passed).toBe(true);
  });

  test('SNS-03 does not treat [tool.types] as Astral ty', async () => {
    const ctx = fakeContext({ 'pyproject.toml': '[tool.types]\npython-version = "3.12"\n' });
    const outcome = (await check('SNS-03')).run(ctx);
    expect(outcome.passed).toBe(false);
    expect(outcome.evidence).not.toContain('ty configuration');
  });

  test('SNS-03 passes with phpstan.neon.dist and reports level', async () => {
    const ctx = fakeContext({
      'composer.json': '{}',
      'phpstan.neon.dist': 'parameters:\n    level: 8\n',
    });
    const outcome = (await check('SNS-03')).run(ctx);
    expect(outcome.passed).toBe(true);
    expect(outcome.evidence).toContain('level: 8');
    expect((await check('SNS-02')).run(ctx).passed).toBe(false);
  });

  test('SNS-04 passes with pint.json or laravel/pint in composer require-dev', async () => {
    const withConfig = fakeContext({ 'pint.json': '{}' });
    expect((await check('SNS-04')).run(withConfig).passed).toBe(true);

    const withPackage = fakeContext({
      'composer.json': JSON.stringify({ 'require-dev': { 'laravel/pint': '^1.0' } }),
    });
    expect((await check('SNS-04')).run(withPackage).passed).toBe(true);
  });

  test('SNS-02 passes with phpcs.xml or rector.php', async () => {
    expect((await check('SNS-02')).run(fakeContext({ 'phpcs.xml': '<ruleset/>' })).passed).toBe(true);
    expect((await check('SNS-02')).run(fakeContext({ 'rector.php': '<?php' })).passed).toBe(true);
  });
});

describe('multi-harness equivalence regressions (field-tested)', () => {
  test('HKS: hook-less .claude/settings.json must not shadow a real .cursor/hooks.json', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': JSON.stringify({ permissions: { allow: ['Bash(go test:*)'] } }),
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: {
          beforeShellExecution: [{ command: 'node ./.cursor/hooks/guard.js' }],
          afterFileEdit: [{ command: 'node ./.cursor/hooks/fmt.js' }],
        },
      }),
      '.cursor/hooks/guard.js': 'ok',
      '.cursor/hooks/fmt.js': 'ok',
    });
    expect((await check('HKS-02')).run(ctx).passed).toBe(true);
    expect((await check('HKS-03')).run(ctx).passed).toBe(true);
    expect((await check('HKS-04')).run(ctx).passed).toBe(true);
    expect((await check('HKS-05')).run(ctx).passed).toBe(true);
  });

  test('CTX-04: root-level .continue/rules/*.md without frontmatter still count as valid', async () => {
    const ctx = fakeContext({
      '.continue/rules/data.md': '- Prefer polars over pandas.',
      '.continue/rules/style.md': '- Type hints mandatory.',
    });
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
  });

  test('CTX-03/04/05: nested context files count as scoped rules', async () => {
    const ctx = fakeContext({
      'CLAUDE.md': '# Root context',
      'packages/api/CLAUDE.md': '# API guidance - Fastify plugins only.',
    });
    expect((await check('CTX-03')).run(ctx).passed).toBe(true);
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
    expect((await check('CTX-05')).run(ctx).passed).toBe(true);
  });

  test('nested rules: root context files do NOT count as rules', async () => {
    const ctx = fakeContext({ 'AGENTS.md': '# Root only' });
    expect((await check('CTX-03')).run(ctx).passed).toBe(false);
  });

  test('CTX-01/03: .claude/CLAUDE.md is project guide, not scoped rules', async () => {
    const guide = `# Project\n\n## Overview\n${'line\n'.repeat(25)}## Conventions\nmore\n`;
    const ctx = fakeContext({ '.claude/CLAUDE.md': guide });
    expect((await check('CTX-01')).run(ctx).passed).toBe(true);
    expect((await check('CTX-02')).run(ctx).passed).toBe(true);
    expect((await check('CTX-03')).run(ctx).passed).toBe(false);
  });

  test('CTX-01/03: .claude/AGENTS.md is project guide, not scoped rules', async () => {
    const guide = `# Project\n\n## Overview\n${'line\n'.repeat(25)}## Conventions\nmore\n`;
    const ctx = fakeContext({ '.claude/AGENTS.md': guide });
    expect((await check('CTX-01')).run(ctx).passed).toBe(true);
    expect((await check('CTX-03')).run(ctx).passed).toBe(false);
  });

  test('CTX-03/04/05: .claude/rules with paths frontmatter (string)', async () => {
    const ctx = fakeContext({
      'AGENTS.md': '# Root',
      '.claude/rules/api.md': '---\npaths: src/**/*.ts\n---\n# API rules\n',
    });
    expect((await check('CTX-03')).run(ctx).passed).toBe(true);
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
    expect((await check('CTX-05')).run(ctx).passed).toBe(true);
  });

  test('CTX-03/04/05: .claude/rules with paths frontmatter (YAML list)', async () => {
    const ctx = fakeContext({
      'AGENTS.md': '# Root',
      '.claude/rules/api.md': '---\npaths:\n  - "src/**/*.ts"\n---\n# API rules\n',
    });
    expect((await check('CTX-03')).run(ctx).passed).toBe(true);
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
    expect((await check('CTX-05')).run(ctx).passed).toBe(true);
  });

  test('CTX-03/04/05: single always-on .claude/rules file still passes CTX-05', async () => {
    const ctx = fakeContext({
      'AGENTS.md': '# Root',
      '.claude/rules/global.md': '# Always-on team standards\n',
    });
    expect((await check('CTX-03')).run(ctx).passed).toBe(true);
    expect((await check('CTX-04')).run(ctx).passed).toBe(true);
    expect((await check('CTX-05')).run(ctx).passed).toBe(true);
  });

  test('CTX-05: two always-on .claude/rules files fail scope check', async () => {
    const ctx = fakeContext({
      'AGENTS.md': '# Root',
      '.claude/rules/a.md': '# Rule A\n',
      '.claude/rules/b.md': '# Rule B\n',
    });
    expect((await check('CTX-05')).run(ctx).passed).toBe(false);
  });

  test('CTX-03/04/05: nested packages/api/AGENTS.md and CLAUDE.md still count as rules', async () => {
    const ctxAgents = fakeContext({
      'AGENTS.md': '# Root',
      'packages/api/AGENTS.md': '# API guidance\n',
    });
    expect((await check('CTX-03')).run(ctxAgents).passed).toBe(true);
    expect((await check('CTX-04')).run(ctxAgents).passed).toBe(true);
    expect((await check('CTX-05')).run(ctxAgents).passed).toBe(true);

    const ctxClaude = fakeContext({
      'CLAUDE.md': '# Root context',
      'packages/api/CLAUDE.md': '# API guidance - Fastify plugins only.',
    });
    expect((await check('CTX-03')).run(ctxClaude).passed).toBe(true);
    expect((await check('CTX-04')).run(ctxClaude).passed).toBe(true);
    expect((await check('CTX-05')).run(ctxClaude).passed).toBe(true);
  });
});

describe('every check has a direct test', () => {
  test("every ALL_CHECKS id appears at least once in check('...') calls in this file", async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const self = fs.readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'checks.test.ts'),
      'utf8',
    );
    const missing = ALL_CHECKS.map((c) => c.id).filter((id) => !self.includes(`check('${id}')`));
    expect(missing).toEqual([]);
  });
});
