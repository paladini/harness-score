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

  test('rejects two stdout documents and keeps stdout a single XML document', () => {
    const dir = path.join(FIXTURES, 'level-1');
    expect(run([dir, '--junit', '-', '--json']).status).toBe(2);
    expect(run([dir, '--junit', '-', '--sarif', '-']).status).toBe(2);
    const out = run([dir, '--junit', '-']);
    expect(out.status).toBe(0);
    expect(out.stdout.startsWith('<?xml')).toBe(true);
  });

  test('requires a value and is refused in team mode', () => {
    expect(run(['--junit']).status).toBe(2);
    expect(
      run([path.join(FIXTURES, 'level-1'), path.join(FIXTURES, 'level-2'), '--junit', '-', '--quiet']).status,
    ).toBe(2);
  });
});

describe('renderJunit unit', () => {
  const base = {
    id: 'X-01',
    dimension: 'ci',
    title: 'T <&> "q"',
    points: 2,
    earned: 0,
    passed: false,
    evidence: `bad\u0001 & <ev>`,
    remediation: 'fix',
    docsUrl: 'u',
    severity: 'error',
    applicable: true,
  };
  const report: any = {
    dimensions: [{ id: 'ci', title: 'CI' }],
    checks: [
      base,
      { ...base, id: 'X-02', passed: true, earned: 2 },
      { ...base, id: 'X-03', severity: 'off' },
      { ...base, id: 'X-04', applicable: false },
    ],
  };

  test('escapes markup, strips control characters, and skips unscored checks', async () => {
    const { renderJunit } = await import('../src/report/junit.js');
    const xml = renderJunit(report);
    expect(xml).toContain('&lt;ev&gt;');
    expect(xml).toContain('T &lt;&amp;&gt; &quot;q&quot;');
    expect(xml).not.toContain('\u0001');
    expect((xml.match(/<skipped\/>/g) ?? []).length).toBe(2);
    expect((xml.match(/<failure /g) ?? []).length).toBe(1);
    expect(xml).toContain('<system-out>');
    expect(xml).toContain('tests="4" failures="1"');
  });

  test('keeps the XML well-formed for U+FFFE, U+FFFF, lone surrogates and NUL, and keeps emoji', async () => {
    const { renderJunit } = await import('../src/report/junit.js');
    const evidence = `a\u0000b\uFFFEc\uFFFFd\ud83de 😀 ok`;
    const xml = renderJunit({ ...report, checks: [{ ...base, evidence }] });
    expect(xml).toContain('abcde 😀 ok');
    const parsed = spawnSync(
      'python3',
      ['-c', 'import sys, xml.dom.minidom as m; m.parseString(sys.stdin.buffer.read()); print("ok")'],
      {
        input: xml,
        encoding: 'utf8',
      },
    );
    if (parsed.error) return; // python3 missing: the structural assertions above still ran
    expect(parsed.stdout.trim(), parsed.stderr).toBe('ok');
  });
});
