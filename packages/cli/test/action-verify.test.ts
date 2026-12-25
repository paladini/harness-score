import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(here, '..', '..', '..');
const action = fs.readFileSync(path.join(repoRoot, 'action.yml'), 'utf8').replace(/\r\n/g, '\n');

/** The `run` script of the verify step, dedented the way GitHub does it. */
function verifyScript(): string {
  const start = action.indexOf('    - id: verify\n');
  const step = action.slice(start);
  const body = step.slice(step.indexOf('      run: |\n') + '      run: |\n'.length);
  return body
    .split('\n')
    .map((l) => l.slice(8))
    .join('\n');
}

const tmpDirs: string[] = [];
afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
  npxArgs: string | null;
  summary: string;
  outputs: string;
  workFiles: string[];
}

function runStep(
  env: Record<string, string>,
  opts: { verifyJson?: unknown; npxExit?: number; gitConfig?: string[] } = {},
): Run {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-action-verify-'));
  tmpDirs.push(dir);
  const work = path.join(dir, 'work');
  fs.mkdirSync(work);
  spawnSync('git', ['init', '-q'], { cwd: work });
  for (const kv of opts.gitConfig ?? []) {
    const [k, v] = kv.split('=') as [string, string];
    spawnSync('git', ['config', '--local', k, v], { cwd: work });
  }
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const argsFile = path.join(dir, 'npx-args.txt');
  const jsonFile = path.join(dir, 'npx.json');
  fs.writeFileSync(jsonFile, JSON.stringify(opts.verifyJson ?? {}));
  fs.writeFileSync(
    path.join(bin, 'npx'),
    `#!/bin/sh\necho "$@" > "${argsFile}"\ncat "${jsonFile}"\nexit ${opts.npxExit ?? 0}\n`,
    {
      mode: 0o755,
    },
  );
  const tmpRoot = path.join(dir, 'runner-temp');
  fs.mkdirSync(tmpRoot);
  const summaryFile = path.join(dir, 'summary.md');
  const outputFile = path.join(dir, 'output.txt');
  fs.writeFileSync(summaryFile, '');
  fs.writeFileSync(outputFile, '');
  // Run it from a file, as GitHub does: passing a long script as an argument is mangled by Windows quoting.
  const scriptFile = path.join(dir, 'step.sh');
  fs.writeFileSync(scriptFile, verifyScript());
  const res = spawnSync('bash', [scriptFile.replaceAll('\\', '/')], {
    cwd: work,
    encoding: 'utf8',
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: dir,
      GITHUB_STEP_SUMMARY: summaryFile,
      GITHUB_OUTPUT: outputFile,
      RUNNER_TEMP: tmpRoot,
      HS_CONFIG: '',
      HS_EVENT: 'push',
      HS_FORK: 'false',
      HS_VERIFY_STRICT: 'false',
      HS_VERIFY_TIMEOUT: '120',
      HS_VERSION: '1.21.0',
      ...env,
    },
  });
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    npxArgs: fs.existsSync(argsFile) ? fs.readFileSync(argsFile, 'utf8').trim() : null,
    summary: fs.readFileSync(summaryFile, 'utf8'),
    outputs: fs.readFileSync(outputFile, 'utf8'),
    workFiles: fs.readdirSync(work).filter((f) => f !== '.git'),
  };
}

const report = (
  findings: unknown[],
  summary = { total: 1, pass: 1, fail: 0, unavailable: 0, timeout: 0 },
) => ({
  verify: { findings, summary },
});

describe('Action verify step', () => {
  test('is off by default and is the only step that runs repository code', () => {
    expect(action).toMatch(/verify:\n(?:.*\n)*? {4}default: 'false'/);
    expect(action).toContain("if: ${{ !cancelled() && inputs.verify == 'true' }}");
    expect(action).toContain('verify-strict:');
    expect(action).toContain('verify-errors:');
  });

  test('runs on a trusted event and passes the flags', () => {
    const r = runStep({ HS_VERIFY_STRICT: 'true', HS_VERIFY_TIMEOUT: '30' }, { verifyJson: report([]) });
    expect(r.status).toBe(0);
    expect(r.npxArgs).toBe(
      '-y harness-score@1.21.0 . --verify --yes --verify-timeout 30 --quiet --json --verify-strict',
    );
    expect(r.outputs).toContain('verify-errors=0');
    expect(r.summary).toContain('No findings.');
  });

  test.each([
    ['a pull request from a fork', { HS_EVENT: 'pull_request', HS_FORK: 'true' }],
    ['pull_request_target', { HS_EVENT: 'pull_request_target' }],
    ['issue_comment', { HS_EVENT: 'issue_comment' }],
    ['workflow_run', { HS_EVENT: 'workflow_run' }],
  ])('skips %s without running anything and without failing', (_name, env) => {
    const r = runStep(env, { verifyJson: report([]) });
    expect(r.status).toBe(0);
    expect(r.npxArgs).toBeNull();
    expect(r.stdout).toContain('::warning::harness-score verify skipped');
    expect(r.summary).toContain('verify skipped');
  });

  test('keeps its working files out of the workspace the repository tests run in', () => {
    const r = runStep({}, { verifyJson: report([]) });
    expect(r.status).toBe(0);
    expect(r.workFiles).toEqual([]);
    expect(action).not.toMatch(/>\s*harness-(verify|report)\.json/);
  });

  test('allows a pull request from the same repository', () => {
    const r = runStep({ HS_EVENT: 'pull_request', HS_FORK: 'false' }, { verifyJson: report([]) });
    expect(r.npxArgs).not.toBeNull();
  });

  test('skips when the checkout left credentials in .git/config', () => {
    const header = runStep(
      {},
      { verifyJson: report([]), gitConfig: ['http.https://github.com/.extraheader=AUTHORIZATION: basic x'] },
    );
    expect(header.npxArgs).toBeNull();
    expect(header.stdout).toContain('persist-credentials: false');
    const include = runStep(
      {},
      { verifyJson: report([]), gitConfig: ['includeIf.gitdir:/x.path=/tmp/creds'] },
    );
    expect(include.npxArgs).toBeNull();
  });

  test('rejects bad inputs', () => {
    expect(runStep({ HS_VERIFY_STRICT: 'yes' }).status).toBe(2);
    for (const t of ['0', '', '-5', '1e3', 'abc']) expect(runStep({ HS_VERIFY_TIMEOUT: t }).status).toBe(2);
  });

  test('turns findings into annotations and escapes repository text', () => {
    const r = runStep(
      {},
      {
        verifyJson: report(
          [
            {
              id: 'verify-hook-failed',
              severity: 'error',
              message: 'bad\n::set-output name=x::y | `code` <b> @user',
            },
            { id: 'verify-gate-untested', severity: 'warn', message: 'meh' },
            { id: 'x,file=evil:1', severity: 'warn', message: 'id with property separators' },
            { id: 'verify-link', severity: 'warn', message: '![img](http://x) [t](http://y)' },
          ],
          { total: 2, pass: 0, fail: 1, unavailable: 0, timeout: 0 },
        ),
      },
    );
    expect(r.status).toBe(0);
    const lines = r.stdout.split('\n');
    expect(lines.some((l) => l.startsWith('::set-output'))).toBe(false);
    expect(r.stdout).toContain('::error title=verify-hook-failed::bad%0A::set-output');
    expect(r.stdout).toContain('::warning title=verify-gate-untested::meh');
    expect(r.summary).toContain('\\@user');
    expect(r.summary).toContain('\\`code\\`');
    expect(r.stdout).toContain('::warning title=x%2Cfile=evil%3A1::id with property separators');
    expect(r.stdout).not.toContain('title=x,file');
    expect(r.summary).toContain('\\!\\[img\\](http://x) \\[t\\](http://y)');
    expect(r.outputs).toContain('verify-errors=1');
  });

  test('passes the strict exit code through and fails when the section is missing', () => {
    expect(runStep({ HS_VERIFY_STRICT: 'true' }, { verifyJson: report([]), npxExit: 1 }).status).toBe(1);
    const old = runStep({}, { verifyJson: {}, npxExit: 2 });
    expect(old.status).toBe(2);
    expect(old.stdout + old.stderr).toContain('verify needs harness-score 1.20.0 or later');
  });

  test('the legacy entrypoint stays identical', () => {
    expect(fs.readFileSync(path.join(repoRoot, 'action/action.yml'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      action,
    );
  });
});
