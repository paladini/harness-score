import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { createScanContext } from '../src/scan.js';
import { verifyFlow } from '../src/verify/flow.js';
import { benignEvent, plainEvent, probesFor } from '../src/verify/gate.js';
import { buildVerifyPlan } from '../src/verify/plan.js';
import { renderVerifyMarkdown, renderVerifyPlan, renderVerifySection } from '../src/verify/render.js';
import { runVerify } from '../src/verify/run.js';
import type { VerifyHookItem } from '../src/verify/types.js';

const tmpDirs: string[] = [];
afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function makeRepo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-verify-ip-'));
  tmpDirs.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

const GATE = `
let d = '';
process.stdin.on('data', (c) => (d += c));
process.stdin.on('end', () => {
  const i = JSON.parse(d);
  const text = (i.tool_input?.command ?? i.command ?? '') + (i.tool_input?.file_path ?? i.file_path ?? '');
  if (/rm -rf|\\.env/.test(text)) process.exit(2);
});
`;

const claude = (event: string, matcher: string | null, command: string) =>
  JSON.stringify({
    hooks: { [event]: [{ ...(matcher && { matcher }), hooks: [{ type: 'command', command }] }] },
  });

function run(files: Record<string, string>, timeoutSeconds = 30) {
  const root = makeRepo(files);
  const ctx = createScanContext(root);
  const plan = buildVerifyPlan(ctx);
  return { root, plan, report: runVerify(ctx, plan, { timeoutSeconds }) };
}

describe('verify in process', () => {
  test('detects commands for other stacks', () => {
    const ctx = createScanContext(
      makeRepo({
        'go.mod': 'module x',
        'Cargo.toml': '[package]',
        'pytest.ini': '[pytest]',
        'ruff.toml': '',
        'bun.lock': '',
      }),
    );
    const displays = buildVerifyPlan(ctx).items.map((i) => (i.kind === 'command' ? i.display : ''));
    expect(displays).toEqual(
      expect.arrayContaining(['go test ./...', 'cargo test', 'python -m pytest', 'ruff check .']),
    );
  });

  test('picks the package manager from the lockfile', () => {
    const files = { 'package.json': JSON.stringify({ scripts: { test: 'x' } }) };
    const name = (lock: string) =>
      (buildVerifyPlan(createScanContext(makeRepo({ ...files, [lock]: '' }))).items[0] as any).program;
    expect(name('pnpm-lock.yaml')).toBe('pnpm');
    expect(name('yarn.lock')).toBe('yarn');
    expect(name('bun.lockb')).toBe('bun');
    expect(name('package-lock.json')).toBe('npm');
  });

  test('runs commands and renders the section, markdown and plan', () => {
    const { plan, report } = run({
      'package.json': JSON.stringify({
        scripts: {
          test: 'node -e "process.exit(0)"',
          lint: 'node -e "console.log(1);process.exit(3)"',
          typecheck: 'harness-score-missing-tool',
        },
      }),
    });
    expect(report.summary).toMatchObject({ total: 3, pass: 1, fail: 1, unavailable: 1 });
    const section = renderVerifySection(report).join('\n');
    expect(section).toContain('1/3 passed, 1 failed, 1 could not start');
    const md = renderVerifyMarkdown(report).join('\n');
    expect(md).toContain('## Verification');
    expect(renderVerifyPlan(plan, 5)).toContain('runs: scripts.lint:');
    expect(renderVerifyPlan({ items: [], skipped: [{ source: 'a', reason: 'b' }] }, 5)).toContain(
      'nothing to run',
    );
  });

  test('lists files the run changed in both renderers', () => {
    const { report } = run({
      'package.json': JSON.stringify({
        scripts: { test: "node -e \"for (let i=0;i<7;i++) require('fs').writeFileSync('f'+i+'.txt','1')\"" },
      }),
    });
    expect(report.changedByRun).toHaveLength(7);
    expect(renderVerifySection(report).join('\n')).toContain('+2 more');
    expect(renderVerifyMarkdown(report).join('\n')).toContain('The run changed 7 file(s)');
  });

  test('gate hooks: good, leaky, block-all, unprobed, missing, plain', () => {
    const { report } = run({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            { matcher: 'Bash', hooks: [{ type: 'command', command: 'node good.cjs' }] },
            { matcher: 'Bash', hooks: [{ type: 'command', command: 'node leaky.cjs' }] },
            { matcher: 'Bash', hooks: [{ type: 'command', command: 'node all.cjs' }] },
            { matcher: 'Bash', hooks: [{ type: 'command', command: 'node plain.cjs' }] },
            { matcher: 'Bash', hooks: [{ type: 'command', command: 'node missing.cjs' }] },
            { matcher: 'Read', hooks: [{ type: 'command', command: 'node files.cjs' }] },
          ],
          Stop: [{ hooks: [{ type: 'command', command: 'node plain.cjs' }] }],
          PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'node broken.cjs' }] }],
        },
      }),
      'good.cjs': `// rm -rf\n${GATE}`,
      'leaky.cjs': '// rm -rf\nprocess.stdin.resume();',
      'all.cjs': '// rm -rf\nprocess.exit(2);',
      'plain.cjs': 'process.stdin.resume();',
      'files.cjs': `// reads .env\n${GATE}`,
      'broken.cjs': 'process.exit(1);',
    });
    const by = report.results.map((r) => r.status);
    expect(by).toEqual(['pass', 'fail', 'fail', 'pass', 'fail', 'pass', 'pass', 'fail']);
    expect(report.results[5]!.gate!.probes[0]!.probe).toBe('.env / secrets');
    expect(report.results[3]!.gate!.unprobed).toBe(true);
    expect(report.results[2]!.gate!.allowsBenign).toBe(false);
    const text = renderVerifySection(report).join('\n');
    expect(text).toContain('blocks 2/2');
    expect(text).toContain('| ');
  });

  test('a command and a hook that run too long are stopped', () => {
    const { report } = run(
      {
        'package.json': JSON.stringify({ scripts: { test: 'node -e "setTimeout(()=>{},60000)"' } }),
        '.claude/settings.json': claude('Stop', null, 'node slow.cjs'),
        'slow.cjs': 'setTimeout(() => {}, 60000);',
      },
      1,
    );
    expect(report.results.map((r) => r.status)).toEqual(['timeout', 'timeout']);
    expect(renderVerifySection(report).join('\n')).toContain('2 timed out');
  });

  test('exec-form hooks run without a shell', () => {
    const { report } = run({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          Stop: [
            { hooks: [{ type: 'command', command: process.execPath, args: ['-e', 'process.exit(0)'] }] },
          ],
        },
      }),
    });
    expect(report.results[0]!.status).toBe('pass');
    const missing = run({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          Stop: [{ hooks: [{ type: 'command', command: 'harness-score-no-such-binary', args: ['x'] }] }],
        },
      }),
    });
    expect(missing.report.results[0]!.status).toBe('unavailable');
  });

  test('Cursor and Codex configs are read; malformed or unsupported ones are skipped', () => {
    const plan = buildVerifyPlan(
      createScanContext(
        makeRepo({
          '.cursor/hooks.json': JSON.stringify({
            hooks: { beforeReadFile: [{ command: 'node a.js', matcher: 'x' }, { nope: 1 }], bad: 3 },
          }),
          '.codex/hooks.json': claude('PreToolUse', 'Bash', 'node b.js'),
          '.github/hooks/g.json': JSON.stringify({ hooks: {} }),
          '.devin/hooks.v1.json': '{}',
          '.claude/settings.json': '{ not json',
        }),
      ),
    );
    const hooks = plan.items.filter((i): i is VerifyHookItem => i.kind === 'hook');
    expect(hooks.map((h) => `${h.flavor}:${h.event}`)).toEqual([
      'claude:PreToolUse',
      'cursor:beforeReadFile',
    ]);
    expect(plan.skipped.length).toBeGreaterThanOrEqual(2);
  });

  test('sample events fit the hook event and matcher', () => {
    const hook = (over: Partial<VerifyHookItem>): VerifyHookItem => ({
      kind: 'hook',
      id: 'h',
      source: 's',
      event: 'PreToolUse',
      command: 'x',
      gate: true,
      flavor: 'claude',
      details: [],
      ...over,
    });
    const shell = JSON.parse(benignEvent(hook({}), '/r').stdin);
    expect(shell.tool_input.command).toContain('echo');
    const read = JSON.parse(benignEvent(hook({ matcher: 'Read' }), '/r').stdin);
    expect(read.tool_input.file_path).toContain('.harness-score-verify');
    const cursorRead = JSON.parse(
      benignEvent(hook({ flavor: 'cursor', event: 'beforeReadFile' }), '/r').stdin,
    );
    expect(cursorRead.file_path).toBeDefined();
    const cursorShell = JSON.parse(
      benignEvent(hook({ flavor: 'cursor', event: 'beforeShellExecution' }), '/r').stdin,
    );
    expect(cursorShell.command).toContain('echo');
    expect(JSON.parse(plainEvent(hook({ event: 'PostToolUse', gate: false }), '/r')).tool_response).toEqual(
      {},
    );
    expect(
      probesFor(hook({ matcher: 'Edit|Write' }), 'rm -rf and .env', '/r').map((p) => p.probe.name),
    ).toEqual(['.env / secrets']);
    expect(probesFor(hook({ matcher: '(' }), 'rm -rf', '/r')).toEqual([]);
    expect(
      probesFor(hook({ flavor: 'cursor', event: 'beforeReadFile' }), 'rm -rf .env', '/r').map(
        (p) => p.probe.name,
      ),
    ).toEqual(['.env / secrets']);
  });

  test('Gemini CLI hooks: BeforeTool gates are probed with Gemini tool names', () => {
    const { plan, report } = run({
      '.gemini/settings.json': JSON.stringify({
        theme: 'x',
        hooks: {
          BeforeTool: [
            { matcher: 'run_shell_command', hooks: [{ type: 'command', command: 'node good.cjs' }] },
            { matcher: 'read_.*', hooks: [{ type: 'command', command: 'node files.cjs' }] },
          ],
          AfterTool: [{ matcher: 'replace', hooks: [{ type: 'command', command: 'node plain.cjs' }] }],
          SessionStart: [{ hooks: [{ type: 'command', command: 'node plain.cjs' }] }],
        },
      }),
      'good.cjs': `// rm -rf\n${GATE}`,
      'files.cjs': `// reads .env\n${GATE}`,
      'plain.cjs': 'process.stdin.resume();',
    });
    const hooks = plan.items.filter((i): i is VerifyHookItem => i.kind === 'hook');
    expect(hooks.map((h) => `${h.flavor}:${h.event}:${h.gate}`)).toEqual([
      'gemini:BeforeTool:true',
      'gemini:BeforeTool:true',
      'gemini:AfterTool:false',
      'gemini:SessionStart:false',
    ]);
    expect(report.results.map((r) => r.status)).toEqual(['pass', 'pass', 'pass', 'pass']);
    const shellSamples = report.results[0]!.gate!.probes.map((p) => p.sample);
    expect(shellSamples).toContain('run_shell_command: rm -rf /');
    expect(shellSamples.every((x) => x.startsWith('run_shell_command: '))).toBe(true);
    expect(report.results[1]!.gate!.probes.map((p) => p.sample)).toEqual(['read_file: .env']);
  });

  test('Gemini sample events carry the documented fields', () => {
    const hook: VerifyHookItem = {
      kind: 'hook',
      id: 'h',
      source: '.gemini/settings.json',
      event: 'BeforeTool',
      matcher: 'write_file',
      command: 'x',
      gate: true,
      flavor: 'gemini',
      details: [],
    };
    const e = JSON.parse(benignEvent(hook, '/r').stdin);
    expect(e).toMatchObject({ hook_event_name: 'BeforeTool', tool_name: 'write_file' });
    expect(e.tool_input.file_path).toBeDefined();
    expect(JSON.parse(plainEvent({ ...hook, event: 'AfterTool', gate: false }, '/r')).tool_response).toEqual(
      {},
    );
  });

  test('verifyFlow refuses without confirmation outside a terminal, and runs with --yes', () => {
    const root = makeRepo({ 'package.json': JSON.stringify({ scripts: { test: 'node -e "0"' } }) });
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      const refused = verifyFlow({ root, yes: false, timeoutSeconds: null });
      expect(refused.ok).toBe(false);
      const ran = verifyFlow({ root, yes: true, timeoutSeconds: 30 });
      expect(ran.ok && ran.report.summary.pass).toBe(1);
    } finally {
      write.mockRestore();
    }
  });
});

describe('verify: Codex config.toml hooks', () => {
  test('reads [[hooks.Event]] tables like hooks.json and skips nested configs', () => {
    const toml = [
      '[[hooks.PreToolUse]]',
      'matcher = "^Bash$"',
      '',
      '[[hooks.PreToolUse.hooks]]',
      'type = "command"',
      'command = "node gate.cjs"',
      'timeout = 30',
      '',
      '[[hooks.PostToolUse.hooks]]',
      'type = "command"',
      'command = "node after.cjs"',
      '',
    ].join('\n');
    const plan = buildVerifyPlan(createScanContext(makeRepo({ '.codex/config.toml': toml })));
    const hooks = plan.items.filter((i): i is VerifyHookItem => i.kind === 'hook');
    expect(hooks.map((h) => `${h.source}:${h.event}:${h.matcher ?? ''}:${h.gate}`)).toEqual([
      '.codex/config.toml:PreToolUse:^Bash$:true',
      '.codex/config.toml:PostToolUse::false',
    ]);
  });

  test('a TOML gate is run end to end', () => {
    const { report } = run({
      'gate.cjs': `${GATE}// rm -rf`,
      '.codex/config.toml': [
        '[[hooks.PreToolUse]]',
        'matcher = "^Bash$"',
        '[[hooks.PreToolUse.hooks]]',
        'type = "command"',
        'command = "node gate.cjs"',
      ].join('\n'),
    });
    expect(report.results.map((r) => r.status)).toEqual(['pass']);
    expect(report.results[0]?.summary).toContain('blocks 2/2');
  });
});
