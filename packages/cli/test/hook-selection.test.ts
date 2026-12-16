import { describe, expect, it } from 'vitest';
import { readNormalizedHooks } from '../src/harness/index.js';
import { check, fakeContext } from './helpers.js';

const command = [{ type: 'command', command: 'true' }];
const claudeGate = JSON.stringify({
  hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'scripts/guard.sh' }] }] },
});

describe('hook config selection across tools', () => {
  it('keeps a Claude Code gate when a Gemini CLI config with more events sits beside it', async () => {
    const ctx = fakeContext({
      '.claude/settings.json': claudeGate,
      '.gemini/settings.json': JSON.stringify({
        hooks: {
          SessionStart: [{ hooks: command }],
          AfterModel: [{ hooks: command }],
          Notification: [{ hooks: command }],
        },
      }),
      'scripts/guard.sh': '#!/bin/sh\n',
    });
    expect(readNormalizedHooks(ctx)?.toolId).toBe('claude-code');
    expect((await (await check('HKS-03')).run(ctx)).passed).toBe(true);
  });

  it('prefers the config that covers both gate and feedback at the same depth', () => {
    const ctx = fakeContext({
      '.claude/settings.json': claudeGate,
      '.gemini/settings.json': JSON.stringify({
        hooks: { BeforeTool: [{ hooks: command }], AfterTool: [{ hooks: command }] },
      }),
    });
    const hooks = readNormalizedHooks(ctx);
    expect(hooks?.toolId).toBe('gemini-cli');
    expect(hooks?.gateEvents).toEqual(['BeforeTool']);
    expect(hooks?.feedbackEvents).toEqual(['AfterTool']);
  });
});
