import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { computeDiff } from '../src/diff.js';
import { renderHtml, score } from '../src/index.js';
import type { Report } from '../src/types.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-html1-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('single-repository HTML report', () => {
  test('shows level, dimensions, what to fix first and every check', () => {
    const report = score(path.join(FIXTURES, 'level-2'));
    const html = renderHtml(report);
    expect(html).toContain(`L${report.level.index}`);
    expect(html).toContain('What to fix first');
    expect(html).toContain('Dimensions');
    expect(html).toContain(`All ${report.checks.length} checks`);
    const failing = report.checks.filter((c) => c.severity !== 'off' && c.applicable !== false && !c.passed);
    expect(failing.length).toBeGreaterThan(0);
    expect(html).toContain(failing[0]!.id);
    expect(html).toContain('To reach L');
  });

  test('a repository where every scored check passes says so and has no next-level list', () => {
    const html = renderHtml(score(path.join(FIXTURES, 'level-4')));
    expect(html).toContain('L4');
    expect(html).not.toContain('To reach L5');
  });

  test('has no scripts or external references and escapes values from the report', () => {
    const report: Report = structuredClone(score(path.join(FIXTURES, 'level-2')));
    report.checks[0]!.evidence = '<script>alert(1)</script>';
    report.checks[0]!.remediation = '"><img src=x>';
    report.checks[0]!.passed = false;
    report.dimensions[0]!.title = '<b>dim</b>';
    const html = renderHtml(report);
    expect(html).not.toMatch(/<script|<link|<img|<iframe|<b>dim|https?:\/\//);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  test('shows the comparison with a baseline, including the model-change warning', () => {
    const baseline = score(path.join(FIXTURES, 'level-4'));
    const current = score(path.join(FIXTURES, 'level-2'));
    const html = renderHtml(
      current,
      computeDiff({ ...baseline, tool: { ...baseline.tool, version: '0.0.1' } }, current),
    );
    expect(html).toContain('Compared to the baseline');
    expect(html).toContain('Newly failing');
    expect(html).toContain('different tool version');
  });

  test('marks an incomplete scan as provisional', () => {
    const report: Report = {
      ...score(path.join(FIXTURES, 'level-3')),
      verdicts: {
        maturity: { status: 'incomplete', reasons: [] },
        effective: { status: 'incomplete', reasons: [] },
      },
    };
    const html = renderHtml(report);
    expect(html).toContain('incomplete');
    expect(html).toContain('provisional');
    expect(html).not.toContain('To reach L');
  });

  test('lists conflicts, enforcement, excluded dimensions and turned-off checks', () => {
    const report: Report = structuredClone(score(path.join(FIXTURES, 'level-2')));
    report.dimensions[0]!.applicable = false;
    report.checks[0]!.severity = 'off';
    report.checks[1]!.applicable = false;
    report.enforcement = { reportOnly: true, enforced: false } as Report['enforcement'];
    report.conflicts = {
      summary: { documentsCompared: 2 },
      findings: [
        {
          kind: 'package-manager',
          subject: 'package manager',
          message: 'npm vs pnpm',
          sides: [{ file: 'AGENTS.md', line: 3, value: 'npm' }],
        },
      ],
    } as unknown as Report['conflicts'];
    const html = renderHtml(report);
    expect(html).toContain('Instruction conflicts');
    expect(html).toContain('npm vs pnpm');
    expect(html).toContain('excluded by configuration');
    expect(html).toContain('not enforced');
    expect(html).toContain('>off<');
    expect(html).toContain('>n/a<');
  });

  test('--html writes the file, the same for the same input', () => {
    const out = path.join(tmp, 'r.html');
    const args = [path.join(FIXTURES, 'level-3'), '--html', out, '--quiet'];
    expect(run(args).status).toBe(0);
    const first = fs.readFileSync(out, 'utf8');
    expect(first).toContain('Harness Score report');
    run(args);
    expect(fs.readFileSync(out, 'utf8')).toBe(first);
  });

  test('--html with --diff includes the comparison', () => {
    const baselineFile = path.join(tmp, 'base.json');
    fs.writeFileSync(baselineFile, run([path.join(FIXTURES, 'level-4'), '--json']).stdout);
    const out = path.join(tmp, 'd.html');
    expect(
      run([path.join(FIXTURES, 'level-2'), '--diff', baselineFile, '--html', out, '--quiet']).status,
    ).toBe(0);
    expect(fs.readFileSync(out, 'utf8')).toContain('Compared to the baseline');
  });

  test('--html - writes only the page to stdout and cannot share stdout with another document', () => {
    const result = run([path.join(FIXTURES, 'level-3'), '--html', '-']);
    expect(result.status).toBe(0);
    expect(result.stdout.startsWith('<!doctype html>')).toBe(true);
    expect(result.stdout).not.toContain('Maturity:');
    const clash = run([path.join(FIXTURES, 'level-3'), '--html', '-', '--json']);
    expect(clash.status).toBe(2);
    expect(clash.stderr).toContain('--html -');
    expect(run([path.join(FIXTURES, 'level-3'), '--html', '-', '--md', '-']).status).toBe(2);
  });

  test('--html - is refused in team mode', () => {
    const result = run([path.join(FIXTURES, 'level-2'), path.join(FIXTURES, 'level-3'), '--html', '-']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('single repository');
  });

  test.skipIf(process.platform === 'win32')(
    'a hostile directory name does not reach the page unescaped',
    () => {
      const hostile = path.join(tmp, '<img src=x onerror=alert(1)>');
      fs.cpSync(path.join(FIXTURES, 'level-2'), hostile, { recursive: true });
      const result = run([hostile, '--html', '-']);
      expect(result.status).toBe(0);
      expect(result.stdout).not.toContain('<img src=x');
    },
  );
});
