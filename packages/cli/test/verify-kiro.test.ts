import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { createScanContext } from '../src/scan.js';
import { benignEvent, isBlocked, plainEvent, probesFor } from '../src/verify/gate.js';
import { buildVerifyPlan } from '../src/verify/plan.js';
import { runVerify } from '../src/verify/run.js';
import type { VerifyHookItem } from '../src/verify/types.js';

const tmpDirs: string[] = [];
afterAll(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

function makeRepo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-kiro-'));
  tmpDirs.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

const SHELL = process.platform === 'win32' ? 'execute_pwsh' : 'execute_bash';

/** A gate that reads the documented PreToolUse event and runs `block` when it sees a risky call. */
const gate = (block: string) => `
let d = '';
process.stdin.on('data', (c) => (d += c));
process.stdin.on('end', () => {
  const i = JSON.parse(d);
  if (i.hook_event_name !== 'PreToolUse' || !i.tool_name || !i.session_id || !i.cwd) process.exit(9);
  if (/rm -rf|\\.env$/.test(i.tool_input.command ?? i.tool_input.path)) { ${block} }
});
`;

const hooksFile = (...hooks: unknown[]) => JSON.stringify({ version: 'v1', hooks });
const command = (trigger: string, cmd: string, extra: Record<string, unknown> = {}) => ({
  name: `${trigger} hook`,
  trigger,
  ...extra,
  action: { type: 'command', command: cmd },
});

const hook = (over: Partial<VerifyHookItem> = {}): VerifyHookItem => ({
  kind: 'hook',
  id: 'hook:1',
  source: '.kiro/hooks/guard.json',
  event: 'PreToolUse',
  command: 'x',
  gate: true,
  flavor: 'kiro',
  details: [],
  ...over,
});

function run(files: Record<string, string>) {
  const ctx = createScanContext(makeRepo(files));
  return runVerify(ctx, buildVerifyPlan(ctx), { timeoutSeconds: 30 });
}

describe('verify: Kiro hooks', () => {
  test('reads command hooks from .kiro/hooks/*.json and lists what it cannot verify', () => {
    const ctx = createScanContext(
      makeRepo({
        '.kiro/hooks/guard.json': hooksFile(
          command('PreToolUse', 'node gate.cjs', { matcher: 'shell', timeout: 30 }),
          command('PostToolUse', 'node after.cjs', { matcher: '^fs_write$', enabled: true }),
          command('UserPromptSubmit', 'node prompt.cjs'),
          command('PreToolUse', 'node list.cjs', { matcher: ['read'] }),
          command('Stop', './submit.sh', { confirm: { question: 'Submit?', options: [] } }),
          command('SessionStart', 'node start.cjs', { matcher: { session_type: ['main'] } }),
          command('Stop', 'node off.cjs', { enabled: false }),
          { name: 'ask', trigger: 'Stop', action: { type: 'agent', prompt: 'Run the tests.' } },
          command('PostFileSave', 'prettier --write {{filePath}}', { matcher: '\\.ts$' }),
          command('PostFileSave', 'eslint --fix {{filePath}}', { matcher: '\\.ts$' }),
          command('PermissionRequest', 'node answer.cjs'),
        ),
        '.kiro/hooks/legacy.json': JSON.stringify({ hooks: { preToolUse: [{ command: 'node old.cjs' }] } }),
      }),
    );
    const plan = buildVerifyPlan(ctx);
    const hooks = plan.items.filter((i): i is VerifyHookItem => i.kind === 'hook');
    expect(hooks.map((h) => `${h.flavor}:${h.event}:${h.matcher ?? ''}:${h.gate}:${h.command}`)).toEqual([
      'kiro:PreToolUse:shell:true:node gate.cjs',
      'kiro:PostToolUse:^fs_write$:false:node after.cjs',
      'kiro:UserPromptSubmit::false:node prompt.cjs',
    ]);
    expect(plan.skipped).toEqual([
      { source: '.kiro/hooks/guard.json', reason: 'PreToolUse: matcher is not a string' },
      { source: '.kiro/hooks/guard.json', reason: 'Stop: Kiro asks before it runs this hook (confirm)' },
      { source: '.kiro/hooks/guard.json', reason: 'SessionStart: this Kiro trigger is not verified yet' },
      { source: '.kiro/hooks/guard.json', reason: 'PostFileSave: this Kiro trigger is not verified yet' },
      {
        source: '.kiro/hooks/guard.json',
        reason: 'PermissionRequest: this Kiro trigger is not verified yet',
      },
      { source: '.kiro/hooks/legacy.json', reason: 'no hooks array to read' },
    ]);
  });

  test('sample events carry the documented fields', () => {
    const common = { cwd: '/r', session_id: expect.any(String) };
    expect(JSON.parse(benignEvent(hook(), '/r').stdin)).toEqual({
      ...common,
      hook_event_name: 'PreToolUse',
      tool_name: SHELL,
      tool_input: { command: 'echo harness-score-verify' },
    });
    const secret = (matcher: string) =>
      JSON.parse(probesFor(hook({ matcher }), '.env', '/r')[0]!.event.stdin);
    const env = path.join('/r', '.env');
    expect(secret('read')).toMatchObject({ tool_name: 'read_file', tool_input: { path: env } });
    expect(secret('write')).toMatchObject({ tool_name: 'fs_write', tool_input: { path: env, text: '' } });
    expect(secret('str_replace').tool_input).toEqual({ path: env, oldStr: '', newStr: '' });

    const plain = (event: string) => JSON.parse(plainEvent(hook({ event, gate: false }), '/r'));
    expect(plain('PostToolUse')).toMatchObject({
      tool_name: SHELL,
      tool_response: { success: true, result: [] },
    });
    // Triggers outside a tool call carry no tool fields.
    expect(plain('Stop')).toEqual({ ...common, hook_event_name: 'Stop' });
    expect(plain('UserPromptSubmit')).toEqual({
      ...common,
      hook_event_name: 'UserPromptSubmit',
      prompt: expect.any(String),
    });
    expect(plain('SubagentStop')).toEqual({
      ...common,
      hook_event_name: 'SubagentStop',
      agent_id: expect.any(String),
      agent_name: expect.any(String),
      last_assistant_message: expect.any(String),
    });
  });

  test.each([
    // Selectors: tool ID, tag, wildcard. The two shell IDs match each other.
    [undefined, SHELL],
    ['*', SHELL],
    ['shell', SHELL],
    ['execute_bash', SHELL],
    ['execute_pwsh', SHELL],
    ['*_bash', SHELL],
    ['execute?bash', SHELL],
    ['@builtin', SHELL],
    ['read', 'read_file'],
    ['write', 'fs_write'],
    ['str_replace', 'str_replace'],
    // Regexes: matched against the tool ID only, never a tag, and not anchored.
    ['^(execute_bash|execute_pwsh)$', SHELL],
    ['^(fs_write|fs_append|str_replace|delete_file)$', 'fs_write'],
    ['(read)_', 'read_file'],
  ])('matcher %s gets a %s event', (matcher, tool) => {
    expect(JSON.parse(benignEvent(hook({ matcher }), '/r').stdin).tool_name).toBe(tool);
  });

  test.each(['^shell$', '@mcp', '@git/git_status', 'web'])('matcher %s gets no risky call', (matcher) => {
    expect(probesFor(hook({ matcher }), 'rm -rf .env', '/r')).toEqual([]);
  });

  test('only exit 2 or a permissionDecision deny on exit 0 blocks', () => {
    const deny = '{"hookSpecificOutput":{"permissionDecision":"deny"}}';
    expect(isBlocked(2, '', 'kiro')).toBe(true);
    expect(isBlocked(0, deny, 'kiro')).toBe(true);
    expect(isBlocked(1, '', 'kiro')).toBe(false);
    expect(isBlocked(1, deny, 'kiro')).toBe(false);
    expect(isBlocked(0, '{"hookSpecificOutput":{"permissionDecision":"ask"}}', 'kiro')).toBe(false);
    expect(isBlocked(0, '{"hookSpecificOutput":null}', 'kiro')).toBe(false);
    // Shapes that block in other tools, or on other Kiro triggers.
    expect(isBlocked(0, '{"decision":"block"}', 'kiro')).toBe(false);
    expect(isBlocked(0, '{"permissionDecision":"deny"}', 'kiro')).toBe(false);
  });

  test.each([
    ['exit 2', 'process.exit(2)'],
    [
      'a JSON deny',
      `console.log(JSON.stringify({ hookSpecificOutput: { permissionDecision: 'deny', permissionDecisionReason: 'no' } }))`,
    ],
  ])('a gate that blocks with %s passes', (_, block) => {
    const report = run({
      'gate.cjs': gate(block),
      '.kiro/hooks/guard.json': hooksFile(
        command('PreToolUse', 'node gate.cjs', { matcher: 'shell' }),
        command('PreToolUse', 'node gate.cjs', { matcher: 'read' }),
      ),
    });
    expect(report.results.map((r) => r.status)).toEqual(['pass', 'pass']);
    expect(report.results[0]?.summary).toContain('blocks 2/2');
    expect(report.results[1]?.gate?.probes).toEqual([
      { probe: '.env / secrets', sample: 'read_file: .env', blocked: true },
    ]);
    expect(report.findings).toEqual([]);
  });

  test('a gate that exits 1 is flagged: Kiro warns and runs the call anyway', () => {
    const report = run({
      'gate.cjs': gate('process.exit(1)'),
      '.kiro/hooks/guard.json': hooksFile(command('PreToolUse', 'node gate.cjs', { matcher: 'shell' })),
    });
    expect(report.results[0]?.status).toBe('fail');
    expect(report.findings.map((f) => f.id)).toEqual(['verify-gate-misses-risky-call']);
  });
});
