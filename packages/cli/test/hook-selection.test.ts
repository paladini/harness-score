import { describe, expect, it } from 'vitest';
import { detectHarnesses, readNormalizedHooks } from '../src/harness/index.js';
import { check, fakeContext } from './helpers.js';

const claudeGate = JSON.stringify({
  hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'scripts/guard.sh' }] }] },
});
const kiroHook = (trigger: string) =>
  JSON.stringify({
    version: 'v1',
    hooks: [{ name: trigger, trigger, action: { type: 'command', command: 'true' } }],
  });

describe('hook config selection across tools', () => {
  it('keeps a Claude Code gate when a Gemini CLI config with more events sits beside it', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': claudeGate,
      '.gemini/settings.json': JSON.stringify({
        hooks: {
          SessionStart: [{ hooks: [{ type: 'command', command: 'true' }] }],
          AfterModel: [{ hooks: [{ type: 'command', command: 'true' }] }],
          Notification: [{ hooks: [{ type: 'command', command: 'true' }] }],
        },
      }),
      'scripts/guard.sh': '#!/bin/sh\n',
    });
    expect(readNormalizedHooks(ctx)?.toolId).toBe('claude-code');
    expect((await (await check('HKS-03')).run(ctx)).passed).toBe(true);
  });

  it('keeps a Claude Code gate when Kiro hook files sit beside it', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': claudeGate,
      '.kiro/hooks/a.json': kiroHook('SessionStart'),
      '.kiro/hooks/b.json': kiroHook('PostCompact'),
      'scripts/guard.sh': '#!/bin/sh\n',
    });
    expect((await (await check('HKS-03')).run(ctx)).passed).toBe(true);
  });

  it('prefers the config that covers both gate and feedback at the same depth', () => {
    const ctx = fakeContext({
      '.claude/settings.json': claudeGate,
      '.kiro/hooks/guard.json': kiroHook('PreToolUse'),
      '.kiro/hooks/lint.json': kiroHook('PostFileSave'),
    });
    const hooks = readNormalizedHooks(ctx);
    expect(hooks?.toolId).toBe('kiro');
    expect(hooks?.gateEvents).toEqual(['PreToolUse']);
    expect(hooks?.feedbackEvents).toEqual(['PostFileSave']);
  });
});

describe('Kiro one-hook-per-file layout', () => {
  it('scores every .kiro/hooks/*.json together, without ignored-config warnings', async () => {
    const ctx = fakeContext({
      '.kiro/hooks/a-guard.json': kiroHook('PreToolUse'),
      '.kiro/hooks/b-lint.json': kiroHook('PostFileSave'),
    });
    const hooks = readNormalizedHooks(ctx);
    expect(hooks?.source).toBe('.kiro/hooks/');
    expect(hooks?.events).toEqual(['PreToolUse', 'PostFileSave']);
    expect(hooks?.selectionWarnings.filter((w) => w.code === 'ignored-hook-config')).toEqual([]);
    expect((await (await check('HKS-03')).run(ctx)).passed).toBe(true);
    expect((await (await check('HKS-04')).run(ctx)).passed).toBe(true);
  });

  it('leaves an invalid Kiro file out of the merge', () => {
    const ctx = fakeContext({
      '.kiro/hooks/a-guard.json': kiroHook('PreToolUse'),
      '.kiro/hooks/b-lint.json': kiroHook('PostFileSave'),
      '.kiro/hooks/c-bad.json': JSON.stringify({ hooks: [{ trigger: 'Stop', action: { type: 'command' } }] }),
    });
    const hooks = readNormalizedHooks(ctx);
    expect(hooks?.source).toBe('.kiro/hooks/');
    expect(hooks?.selectionWarnings.map((w) => w.source)).toEqual(['.kiro/hooks/c-bad.json']);
  });
});

const windsurfHooks = (hooks: Record<string, unknown>) => JSON.stringify({ hooks });

describe('Windsurf (legacy Cascade) .windsurf/hooks.json', () => {
  it('identifies Windsurf but is not scored, since the Cascade agent reached end of life', async () => {
    const ctx = fakeContext({
      '.windsurf/hooks.json': windsurfHooks({
        pre_run_command: [{ command: 'scripts/guard.sh', show_output: true }],
        post_write_code: [{ command: 'npm run lint' }],
      }),
      'scripts/guard.sh': '#!/bin/sh\n',
    });
    expect(readNormalizedHooks(ctx)).toBeNull();
    expect((await (await check('HKS-01')).run(ctx)).passed).toBe(false);
    expect(detectHarnesses(ctx)).toContain('windsurf');
  });

  it('does not replace or weaken another tool hooks config', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': claudeGate,
      'scripts/guard.sh': '#!/bin/sh\n',
      '.windsurf/hooks.json': windsurfHooks({ post_write_code: [{ command: 'missing.sh' }] }),
    });
    expect(readNormalizedHooks(ctx)?.toolId).toBe('claude-code');
    expect((await (await check('HKS-03')).run(ctx)).passed).toBe(true);
  });
});
