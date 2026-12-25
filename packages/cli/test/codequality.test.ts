import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

describe('--codequality', () => {
  test('emits one GitLab Code Quality issue per failed scored check', () => {
    const dir = path.join(FIXTURES, 'level-1');
    const issues = JSON.parse(run([dir, '--codequality', '-', '--quiet']).stdout);
    const report = JSON.parse(run([dir, '--json']).stdout);
    const failed = report.checks.filter(
      (c: any) => !c.passed && c.severity !== 'off' && c.applicable !== false,
    );
    expect(issues.map((i: any) => i.check_name).sort()).toEqual(failed.map((c: any) => c.id).sort());
    for (const issue of issues) {
      expect(issue.fingerprint).toMatch(/^[0-9a-f]{64}$/);
      expect(['minor', 'major']).toContain(issue.severity);
      expect(issue.location.lines).toEqual({ begin: 1 });
      expect(issue.location.path).toMatch(/AGENTS\.md$/);
      expect(typeof issue.description).toBe('string');
    }
    expect(new Set(issues.map((i: any) => i.fingerprint)).size).toBe(issues.length);
  });

  test('rejects two stdout documents', () => {
    const dir = path.join(FIXTURES, 'level-1');
    expect(run([dir, '--codequality', '-', '--json']).status).toBe(2);
    expect(run([dir, '--codequality', '-', '--sarif', '-']).status).toBe(2);
    expect(() => JSON.parse(run([dir, '--codequality', '-']).stdout)).not.toThrow();
  });

  test('is deterministic, keeps the gate, rejects bad usage', () => {
    const dir = path.join(FIXTURES, 'level-2');
    expect(run([dir, '--codequality', '-', '--quiet']).stdout).toBe(
      run([dir, '--codequality', '-', '--quiet']).stdout,
    );
    expect(
      run([path.join(FIXTURES, 'level-1'), '--codequality', '-', '--min-level', '4', '--quiet']).status,
    ).toBe(1);
    expect(run(['--codequality']).status).toBe(2);
    expect(
      run([path.join(FIXTURES, 'level-1'), path.join(FIXTURES, 'level-2'), '--codequality', '-', '--quiet'])
        .status,
    ).toBe(2);
  });

  test('anchors on an existing file relative to the git root, like SARIF', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-cq-anchor-'));
    fs.mkdirSync(path.join(repo, '.git'));
    fs.mkdirSync(path.join(repo, 'pkg', 'a'), { recursive: true });
    const paths = (root: string) =>
      new Set(JSON.parse(run([root, '--codequality', '-']).stdout).map((i: any) => i.location.path));
    try {
      fs.writeFileSync(path.join(repo, 'README.md'), '# x\n');
      expect(paths(repo)).toEqual(new Set(['README.md']));
      fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# a\n');
      expect(paths(repo)).toEqual(new Set(['AGENTS.md']));
      fs.writeFileSync(path.join(repo, 'pkg', 'a', 'AGENTS.md'), '# n\n');
      expect(paths(path.join(repo, 'pkg', 'a'))).toEqual(new Set(['pkg/a/AGENTS.md']));
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
