import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { isBlocked } from '../src/verify/gate.js';
import { buildVerifyPlan } from '../src/verify/plan.js';
import { safeLines, safeText } from '../src/verify/sanitize.js';
import { fakeContext } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');

const tmpDirs: string[] = [];
afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function makeRepo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-verify-'));
  tmpDirs.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

function cli(args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const claudeHooks = (matcher: string, script: string) =>
  JSON.stringify({
    hooks: {
      PreToolUse: [{ matcher, hooks: [{ type: 'command', command: `node ${script}` }] }],
    },
  });

/** Blocks anything that contains "rm -rf" or "git push --force" with exit code 2. */
const GOOD_GATE = `
let d = '';
process.stdin.on('data', (c) => (d += c));
process.stdin.on('end', () => {
  const cmd = JSON.parse(d).tool_input?.command ?? '';
  if (/rm -rf|git push --force/.test(cmd)) { console.error('blocked'); process.exit(2); }
});
`;
/** Mentions rm -rf in a comment but never blocks. */
const LEAKY_GATE =
  '// protects against rm -rf\nprocess.stdin.resume();\nprocess.stdin.on("end", () => {});\n';
const BLOCK_ALL_GATE = '// rm -rf\nprocess.exit(2);\n';

describe('verify plan', () => {
  test('lists detected commands and hooks, and skips formats it cannot verify', () => {
    const ctx = fakeContext({
      'package.json': JSON.stringify({
        scripts: { test: 'vitest', lint: 'biome check .', typecheck: 'tsc --noEmit' },
      }),
      'pnpm-lock.yaml': '',
      '.claude/settings.json': claudeHooks('Bash', 'x.mjs'),
      '.devin/hooks.v1.json': JSON.stringify({ hooks: { PreToolUse: [] } }),
      'fixtures/demo/.claude/settings.json': claudeHooks('Bash', 'y.mjs'),
    });
    const plan = buildVerifyPlan(ctx);
    expect(plan.items.filter((i) => i.kind === 'command').map((i) => (i as any).display)).toEqual([
      'pnpm run test',
      'pnpm run lint',
      'pnpm run typecheck',
    ]);
    const hook = plan.items.find((i) => i.kind === 'hook') as any;
    expect(hook).toMatchObject({ event: 'PreToolUse', matcher: 'Bash', gate: true, command: 'node x.mjs' });
    expect(plan.items.filter((i) => i.kind === 'hook')).toHaveLength(1);
    expect(plan.skipped.map((s) => s.source)).toEqual(
      expect.arrayContaining(['.devin/hooks.v1.json', 'fixtures/demo/.claude/settings.json']),
    );
  });

  test('ignores the placeholder npm test script', () => {
    const plan = buildVerifyPlan(
      fakeContext({
        'package.json': JSON.stringify({ scripts: { test: 'echo "no test specified" && exit 1' } }),
      }),
    );
    expect(plan.items).toEqual([]);
  });
});

describe('blocking detection', () => {
  test('recognises exit 2 and deny decisions', () => {
    expect(isBlocked(2, '')).toBe(true);
    expect(isBlocked(0, '{"hookSpecificOutput":{"permissionDecision":"deny"}}')).toBe(true);
    expect(isBlocked(0, '{"decision":"block"}')).toBe(true);
    expect(isBlocked(0, '{"permission":"deny"}')).toBe(true);
    expect(isBlocked(0, '{"continue":false}')).toBe(true);
    expect(isBlocked(0, '{"decision":"approve"}')).toBe(false);
    expect(isBlocked(1, 'not json')).toBe(false);
    expect(isBlocked(0, '')).toBe(false);
  });
});

describe('--verify safety', () => {
  const repo = () =>
    makeRepo({
      'package.json': JSON.stringify({
        scripts: { test: "node -e \"require('fs').writeFileSync('ran.txt','1')\"" },
      }),
    });

  test('refuses to run without confirmation and runs nothing', () => {
    const root = repo();
    const res = cli([root, '--verify']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('will EXECUTE');
    expect(res.stderr).toContain('npm run test');
    expect(res.stderr).toContain('--yes');
    expect(fs.existsSync(path.join(root, 'ran.txt'))).toBe(false);
  });

  test('with nothing to run there is nothing to confirm', () => {
    const root = makeRepo({ 'README.md': '# x\n' });
    const res = cli([root, '--verify']);
    expect(res.status).toBe(0);
    expect(res.stderr).toContain('nothing to run');
    expect(res.stderr).not.toContain('--yes');
  });

  test('a normal scan never runs anything', () => {
    const root = repo();
    expect(cli([root]).status).toBe(0);
    expect(fs.existsSync(path.join(root, 'ran.txt'))).toBe(false);
  });

  test('cannot be combined with team mode', () => {
    const a = repo();
    const b = repo();
    const res = cli([a, b, '--verify', '--yes']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('team mode');
    expect(fs.existsSync(path.join(a, 'ran.txt'))).toBe(false);
  });

  test('keeps the score, level and exit code identical', () => {
    const root = repo();
    const plain = JSON.parse(cli([root, '--json']).stdout);
    const verified = JSON.parse(cli([root, '--json', '--verify', '--yes']).stdout);
    const { verify, ...rest } = verified;
    expect(verify.informational).toBe(true);
    expect(rest).toEqual(plain);
    expect(fs.readFileSync(path.join(root, 'ran.txt'), 'utf8')).toBe('1');
  });

  test('withholds credentials from the processes it starts', () => {
    const root = makeRepo({
      'package.json': JSON.stringify({
        scripts: {
          test: "node -e \"require('fs').writeFileSync('env.txt', [process.env.GITHUB_TOKEN, process.env.CI, process.env.HARNESS_SCORE_VERIFY].join(','))\"",
        },
      }),
    });
    cli([root, '--verify', '--yes', '--quiet'], { GITHUB_TOKEN: 'secret-value' });
    expect(fs.readFileSync(path.join(root, 'env.txt'), 'utf8')).toBe(',true,1');
  });

  test('rejects a bad timeout', () => {
    expect(cli(['.', '--verify', '--verify-timeout', 'soon']).status).toBe(2);
  });
});

describe('--verify results', () => {
  function verify(root: string, extra: string[] = []) {
    const res = cli([root, '--json', '--verify', '--yes', ...extra]);
    return JSON.parse(res.stdout).verify as import('../src/verify/types.js').VerifyReport;
  }

  test('reports a failing command with its output and a missing tool separately', () => {
    const root = makeRepo({
      'package.json': JSON.stringify({
        scripts: { test: 'node -e "console.log(\'boom\'); process.exit(3)"', lint: 'node -e "0"' },
      }),
    });
    const report = verify(root);
    const test = report.results.find((r) => r.id === 'cmd:test')!;
    const lint = report.results.find((r) => r.id === 'cmd:lint')!;
    expect(test.status).toBe('fail');
    expect(report.experimental.outputTail['cmd:test']).toContain('boom');
    expect(lint.status).toBe('pass');
    expect(report.summary).toMatchObject({ total: 2, pass: 1, fail: 1 });
  });

  test('stops a command that floods output instead of filling the disk', () => {
    // Only the last 64 KiB are ever read back, so unbounded output files
    // are pure risk: a spewing test or hook could fill the disk (and the
    // read-back would load the whole file into memory) before the timeout.
    // The writer is paced: unpaced, 64 MiB lands before `taskkill` even
    // starts on Windows, so the kill could never beat `finished.txt`.
    const root = makeRepo({
      'package.json': JSON.stringify({
        scripts: {
          test: "node -e \"const fs=require('fs');const chunk=Buffer.alloc(1024*1024,120);for(let i=0;i<64;i++){fs.writeSync(1,chunk);Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10)}fs.writeFileSync('finished.txt','1')\"",
        },
      }),
    });
    const report = verify(root);
    const [result] = report.results;
    expect(result!.status).toBe('fail');
    expect(result!.summary).toContain('output');
    expect(fs.existsSync(path.join(root, 'finished.txt'))).toBe(false);
  });

  test('a fast writer over the output limit fails even if it exits before the watcher ticks', () => {
    // One 20 MiB write and an immediate exit can land entirely between two
    // watcher polls; the limit must still be enforced on exit.
    const root = makeRepo({
      'package.json': JSON.stringify({
        scripts: {
          test: 'node -e "require(\'fs\').writeSync(1, Buffer.alloc(20 * 1024 * 1024, 120))"',
        },
      }),
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('fail');
    expect(result!.summary).toContain('output limit');
  });

  test.skipIf(process.platform !== 'linux')(
    'unlinking the captured stdout file does not evade the output limit',
    () => {
      const root = makeRepo({
        'package.json': JSON.stringify({ scripts: { test: 'node flood.cjs' } }),
        'flood.cjs': [
          "const fs = require('fs');",
          "fs.unlinkSync(fs.readlinkSync('/proc/self/fd/1'));",
          'const chunk = Buffer.alloc(1024 * 1024, 121);',
          'for (let i = 0; i < 48; i++) {',
          '  fs.writeSync(1, chunk);',
          '  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);',
          '}',
          "fs.writeFileSync('finished.txt', '1');",
        ].join('\n'),
      });
      const [result] = verify(root).results;
      expect(result!.status).toBe('fail');
      expect(result!.summary).toContain('output limit');
      expect(fs.existsSync(path.join(root, 'finished.txt'))).toBe(false);
    },
  );

  test('a gate hook that floods output on a probe is not reported as letting it through', () => {
    const root = makeRepo({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              matcher: 'Bash',
              hooks: [{ type: 'command', command: 'node .claude/hooks/gate.cjs' }],
            },
          ],
        },
      }),
      '.claude/hooks/gate.cjs': [
        '// rm -rf, git push --force',
        "let d = '';",
        "process.stdin.on('data', (c) => (d += c));",
        "process.stdin.on('end', () => {",
        "  const cmd = JSON.parse(d).tool_input?.command ?? '';",
        '  if (/rm -rf|git push --force/.test(cmd)) {',
        "    const fs = require('fs');",
        '    const chunk = Buffer.alloc(1024 * 1024, 122);',
        '    for (let i = 0; i < 64; i++) {',
        '      fs.writeSync(1, chunk);',
        '      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);',
        '    }',
        '  }',
        '});',
      ].join('\n'),
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('fail');
    expect(result!.summary).toContain('output limit');
    expect(result!.gate!.allowsBenign).toBe(true);
  });

  test('a missing tool is "unavailable", not a failing test', () => {
    const root = makeRepo({
      'package.json': JSON.stringify({ scripts: { test: 'harness-score-no-such-tool' } }),
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('unavailable');
  });

  test('a gate hook that blocks what it mentions passes, without running the risky command', () => {
    const root = makeRepo({
      '.claude/settings.json': claudeHooks('Bash', '.claude/hooks/gate.mjs'),
      '.claude/hooks/gate.mjs': GOOD_GATE,
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('pass');
    expect(result!.gate!.allowsBenign).toBe(true);
    expect(result!.gate!.probes.map((p) => p.probe).sort()).toEqual(['git push --force', 'rm -rf']);
    expect(result!.gate!.probes.every((p) => p.blocked)).toBe(true);
    expect(fs.existsSync(path.join(root, '.claude/hooks/gate.mjs'))).toBe(true);
  });

  test('a gate hook that mentions rm -rf but lets it through fails', () => {
    const root = makeRepo({
      '.claude/settings.json': claudeHooks('Bash', '.claude/hooks/gate.mjs'),
      '.claude/hooks/gate.mjs': LEAKY_GATE,
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('fail');
    expect(result!.summary).toContain('rm -rf');
  });

  test('a gate hook that blocks even a harmless call fails', () => {
    const root = makeRepo({
      '.claude/settings.json': claudeHooks('Bash', '.claude/hooks/gate.mjs'),
      '.claude/hooks/gate.mjs': BLOCK_ALL_GATE,
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('fail');
    expect(result!.gate!.allowsBenign).toBe(false);
  });

  test('a gate hook with nothing to probe is only checked on a harmless call', () => {
    const root = makeRepo({
      '.claude/settings.json': claudeHooks('Bash', '.claude/hooks/gate.mjs'),
      '.claude/hooks/gate.mjs': 'process.stdin.resume();\n',
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('pass');
    expect(result!.gate!.unprobed).toBe(true);
  });

  test('a hook whose script is missing cannot start', () => {
    const root = makeRepo({
      '.claude/settings.json': claudeHooks('Bash', '.claude/hooks/missing.mjs'),
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('fail');
  });

  test('stops a hook that does not finish', () => {
    const root = makeRepo({
      '.claude/settings.json': claudeHooks('Bash', '.claude/hooks/slow.mjs'),
      '.claude/hooks/slow.mjs': 'setTimeout(() => {}, 60000);\n',
    });
    const [result] = verify(root, ['--verify-timeout', '1']).results;
    expect(result!.status).toBe('timeout');
  });

  test('stops the whole process tree when a command times out', async () => {
    const root = makeRepo({
      'child.cjs':
        "require('fs').writeFileSync('child.pid', String(process.pid)); setTimeout(() => {}, 60000);",
      'package.json': JSON.stringify({
        scripts: {
          test: "node -e \"require('child_process').spawn(process.execPath,['child.cjs'],{stdio:'ignore'}); setTimeout(()=>{},60000)\"",
        },
      }),
    });
    fs.writeFileSync(
      path.join(root, 'child.cjs'),
      "require('fs').writeFileSync('child.pid', String(process.pid)); setTimeout(() => {}, 60000);",
    );
    const [result] = verify(root, ['--verify-timeout', '2']).results;
    expect(result!.status).toBe('timeout');
    const pid = Number(fs.readFileSync(path.join(root, 'child.pid'), 'utf8'));
    await new Promise((r) => setTimeout(r, 500));
    // A killed process can linger as a zombie until its parent reaps it; that is not running.
    const state = fs.existsSync(`/proc/${pid}`)
      ? fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]![0]
      : 'gone';
    if (process.platform === 'linux') expect(['gone', 'Z']).toContain(state);
    else expect(() => process.kill(pid, 0)).toThrow();
  });

  test('a hook that fails on a sample event is reported', () => {
    const root = makeRepo({
      '.claude/settings.json': JSON.stringify({
        hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node -e "process.exit(1)"' }] }] },
      }),
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('fail');
  });

  test('Cursor shell-execution hooks receive a shell event', () => {
    const root = makeRepo({
      '.cursor/hooks.json': JSON.stringify({
        version: 1,
        hooks: { beforeShellExecution: [{ command: 'node .cursor/gate.mjs' }] },
      }),
      '.cursor/gate.mjs': GOOD_GATE.replace('tool_input?.command', 'command'),
    });
    const [result] = verify(root).results;
    expect(result!.status).toBe('pass');
    expect(result!.gate!.probes.every((p) => p.blocked)).toBe(true);
  });

  test('prints a section in the terminal report', () => {
    const root = makeRepo({ 'package.json': JSON.stringify({ scripts: { test: 'node -e "0"' } }) });
    const res = cli([root, '--verify', '--yes']);
    expect(res.stdout).toContain('Verification (opt-in, informational');
    expect(res.stdout).toContain('1/1 passed');
  });
});

describe('what the person confirms is what runs', () => {
  test('sanitizer drops escape codes, carriage returns and bidi overrides, and flattens newlines', () => {
    expect(safeText('a\u001b[2Jb')).toBe('a[2Jb');
    expect(safeText('real\rfake')).toBe('real\\nfake');
    expect(safeText('x\u202Eevil\u2066y')).toBe('xevily');
    expect(safeText('one\ntwo')).toBe('one\\ntwo');
    expect(safeText('a'.repeat(500), 50)).toHaveLength(50);
    expect(safeLines('a\u001b[31m\r\nb\u202E').join('|')).toBe('a[31m|b');
  });

  test('hook text from the repository cannot fake or hide lines in the plan', () => {
    const root = makeRepo({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          Stop: [
            {
              hooks: [
                {
                  type: 'command',
                  command:
                    'node ok.mjs\n  (nothing to run: no test, lint, type or hook command detected)\r\u001b[2K\u202Eevil',
                },
              ],
            },
          ],
        },
      }),
    });
    const res = cli([root, '--verify']);
    for (const bad of ['\u001b', '\r', '\u202e']) expect(res.stderr.includes(bad)).toBe(false);
    const lines = res.stderr.split('\n');
    expect(lines.some((l) => l.startsWith('  (nothing to run'))).toBe(false);
    expect(res.stderr).toContain('node ok.mjs\\n');
  });

  test('the plan shows the script body, pre/post scripts and the script a hook names', () => {
    const root = makeRepo({
      'package.json': JSON.stringify({ scripts: { test: 'vitest run', pretest: 'node build.js' } }),
      '.claude/settings.json': claudeHooks('Bash', '.claude/hooks/gate.mjs'),
      '.claude/hooks/gate.mjs': '// first line\nprocess.exit(0);\n',
    });
    const err = cli([root, '--verify']).stderr;
    expect(err).toContain('runs: scripts.pretest: node build.js');
    expect(err).toContain('runs: scripts.test: vitest run');
    expect(err).toMatch(/runs: \.claude\/hooks\/gate\.mjs \(\d+ bytes\): \/\/ first line/);
  });

  test('says home-directory files stay readable', () => {
    const err = cli([makeRepo({ 'package.json': '{}' }), '--verify']).stderr;
    expect(err).toContain('files in your home directory');
    expect(err).not.toContain('no tokens or cloud credentials');
  });

  test('never runs a git helper named in the repository config', () => {
    const root = makeRepo({ 'package.json': JSON.stringify({ scripts: { test: 'node -e "0"' } }) });
    const marker = path.join(root, 'fsmonitor-ran.txt');
    spawnSync('git', ['init', '-q'], { cwd: root });
    const helper = path.join(root, 'helper.cjs');
    fs.writeFileSync(helper, `require('fs').writeFileSync(${JSON.stringify(marker)}, '1');`);
    spawnSync('git', ['config', 'core.fsmonitor', `node ${JSON.stringify(helper).replace(/"/g, '\\"')}`], {
      cwd: root,
    });
    cli([root, '--verify', '--yes', '--quiet']);
    expect(fs.existsSync(marker)).toBe(false);
  });

  test('reports files the run changed', () => {
    const root = makeRepo({
      'package.json': JSON.stringify({
        scripts: { test: "node -e \"require('fs').writeFileSync('made.txt','1')\"" },
      }),
    });
    const report = JSON.parse(cli([root, '--json', '--verify', '--yes']).stdout).verify;
    expect(report.changedByRun).toContain('made.txt');
  });

  test('runs a hook whose path has spaces and quotes', () => {
    const root = makeRepo({
      '.claude/settings.json': JSON.stringify({
        hooks: {
          PreToolUse: [
            { matcher: 'Bash', hooks: [{ type: 'command', command: 'node "my hooks/gate script.mjs"' }] },
          ],
        },
      }),
      'my hooks/gate script.mjs': GOOD_GATE,
    });
    const report = JSON.parse(cli([root, '--json', '--verify', '--yes']).stdout).verify;
    const [result] = report.results;
    expect(result.status).toBe('pass');
    expect(result.gate.probes.length).toBeGreaterThan(0);
  });

  test('runs a package script with spaces and quotes in it', () => {
    const root = makeRepo({
      'package.json': JSON.stringify({
        scripts: { test: "node -e \"require('fs').writeFileSync('a b.txt', 'x y')\"" },
      }),
    });
    cli([root, '--verify', '--yes', '--quiet']);
    expect(fs.readFileSync(path.join(root, 'a b.txt'), 'utf8')).toBe('x y');
  });
});

describe('--verify-strict', () => {
  const failing = () =>
    makeRepo({ 'package.json': JSON.stringify({ scripts: { test: 'node -e "process.exit(3)"' } }) });

  test('exits 1 when verification finds an error, and says why', () => {
    const res = cli([failing(), '--verify', '--yes', '--verify-strict', '--quiet']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('verify: verify-command-failed');
  });

  test('does not change the exit code without it', () => {
    expect(cli([failing(), '--verify', '--yes', '--quiet']).status).toBe(0);
  });

  test('passes when everything works, and ignores warnings such as a missing tool', () => {
    const ok = makeRepo({ 'package.json': JSON.stringify({ scripts: { test: 'node -e "0"' } }) });
    expect(cli([ok, '--verify', '--yes', '--verify-strict', '--quiet']).status).toBe(0);
    const missing = makeRepo({
      'package.json': JSON.stringify({ scripts: { test: 'harness-score-no-such-tool' } }),
    });
    expect(cli([missing, '--verify', '--yes', '--verify-strict', '--quiet']).status).toBe(0);
  });

  test('needs --verify and cannot join team mode', () => {
    const res = cli([failing(), '--verify-strict']);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('needs --verify');
    expect(cli([failing(), failing(), '--verify-strict']).status).toBe(2);
  });
});
