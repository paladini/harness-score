import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const script = fileURLToPath(new URL('../../../examples/aggregate-reports.mjs', import.meta.url));

test('example separates incompatible reports and skips incomplete reports', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-aggregate-'));
  try {
    const sample = {
      tool: { name: 'harness-score', version: '1.12.5' },
      verdicts: { maturity: { status: 'complete' }, effective: { status: 'complete' } },
      truncated: false,
      preset: { extends: [], rules: {}, resolved: [] },
      checks: [
        { id: 'CI-01', points: 4, passed: false, applicable: true, severity: 'error' },
        { id: 'CI-02', points: 4, passed: false, applicable: false, severity: 'error' },
        { id: 'CI-03', points: 3, passed: false, applicable: true, severity: 'off' },
      ],
    };
    const reports = [
      sample,
      sample,
      { ...sample, tool: { name: 'harness-score', version: '2.0.0' } },
      { ...sample, checks: [...sample.checks, sample.checks[0]] },
      { ...sample, preset: { extends: ['no-ci'], rules: {}, resolved: [] } },
      { ...sample, verdicts: { maturity: { status: 'incomplete' }, effective: { status: 'complete' } } },
      { ...sample, truncated: true },
      { ...sample, verdicts: undefined },
    ];
    const files = reports.map((report, i) => {
      const file = path.join(root, `${i}.json`);
      fs.writeFileSync(file, JSON.stringify(report));
      return file;
    });
    const invalidFile = path.join(root, 'invalid.json');
    fs.writeFileSync(invalidFile, '{');
    files.push(invalidFile);
    const result = spawnSync(process.execPath, [script, ...files], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Group 1: harness-score 1.12.5; 2 report(s)');
    expect(result.stdout).toContain('CI-01: 2/2 failed');
    expect(result.stdout).not.toContain('CI-02:');
    expect(result.stdout).not.toContain('CI-03:');
    expect(result.stdout).toContain('Group 2: harness-score 2.0.0; 1 report(s)');
    expect(result.stdout).toContain('Group 3: harness-score 1.12.5; 1 report(s)');
    expect(result.stderr).toContain('Skipped 5 report(s)');
    expect(result.stderr).toContain('unreadable or invalid JSON');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
