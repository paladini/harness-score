import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

describe('--junit', () => {
  test('emits one testcase per check, failures for failed scored checks', () => {
    const dir = path.join(FIXTURES, 'level-1');
    const xml = run([dir, '--junit', '-', '--quiet']).stdout;
    const report = JSON.parse(run([dir, '--json']).stdout);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect((xml.match(/<testcase /g) ?? []).length).toBe(report.checks.length);
    const failed = report.checks.filter(
      (c: any) => !c.passed && c.severity !== 'off' && c.applicable !== false,
    );
    expect((xml.match(/<failure /g) ?? []).length).toBe(failed.length);
    expect(xml).toContain(`failures="${failed.length}"`);
  });

  test('is deterministic, escapes XML, and does not alter the gate', () => {
    const dir = path.join(FIXTURES, 'level-2');
    const a = run([dir, '--junit', '-', '--quiet']).stdout;
    expect(run([dir, '--junit', '-', '--quiet']).stdout).toBe(a);
    expect(a.includes(String.fromCharCode(0))).toBe(false);
    expect(run([path.join(FIXTURES, 'level-1'), '--junit', '-', '--min-level', '4', '--quiet']).status).toBe(
      1,
    );
  });

  test('requires a value and is refused in team mode', () => {
    expect(run(['--junit']).status).toBe(2);
    expect(
      run([path.join(FIXTURES, 'level-1'), path.join(FIXTURES, 'level-2'), '--junit', '-', '--quiet']).status,
    ).toBe(2);
  });
});
