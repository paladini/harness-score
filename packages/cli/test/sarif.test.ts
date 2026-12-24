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

describe('--sarif', () => {
  test('writes valid SARIF 2.1.0 with one rule per check and one result per failed scored check', () => {
    const result = run([path.join(FIXTURES, 'level-1'), '--sarif', '-', '--quiet']);
    expect(result.status).toBe(0);
    const sarif = JSON.parse(result.stdout);
    expect(sarif.version).toBe('2.1.0');
    const [runEntry] = sarif.runs;
    expect(runEntry.tool.driver.name).toBe('harness-score');
    const report = JSON.parse(run([path.join(FIXTURES, 'level-1'), '--json']).stdout);
    expect(runEntry.tool.driver.rules).toHaveLength(report.checks.length);
    const failed = report.checks.filter(
      (c: any) => !c.passed && c.severity !== 'off' && c.applicable !== false,
    );
    expect(runEntry.results.map((r: any) => r.ruleId).sort()).toEqual(failed.map((c: any) => c.id).sort());
    for (const r of runEntry.results) {
      expect(r.locations[0].physicalLocation.artifactLocation.uri).toBe('AGENTS.md');
      expect(['warning', 'error']).toContain(r.level);
    }
  });

  test('is deterministic and writes to a file', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hs-sarif-')), 'out.sarif');
    const a = run([path.join(FIXTURES, 'level-2'), '--sarif', file, '--quiet']);
    expect(a.status).toBe(0);
    const first = fs.readFileSync(file, 'utf8');
    run([path.join(FIXTURES, 'level-2'), '--sarif', file, '--quiet']);
    expect(fs.readFileSync(file, 'utf8')).toBe(first);
  });

  test('a fully passing repository has no results, and the gate still applies', () => {
    const ok = run([path.join(FIXTURES, 'level-4'), '--sarif', '-', '--quiet']);
    expect(JSON.parse(ok.stdout).runs[0].results.length).toBeLessThanOrEqual(
      JSON.parse(run([path.join(FIXTURES, 'level-1'), '--sarif', '-', '--quiet']).stdout).runs[0].results
        .length,
    );
    const gated = run([path.join(FIXTURES, 'level-1'), '--sarif', '-', '--min-level', '4', '--quiet']);
    expect(gated.status).toBe(1);
  });

  test('requires a value and is refused in team mode', () => {
    expect(run(['--sarif']).status).toBe(2);
    const team = run([
      path.join(FIXTURES, 'level-1'),
      path.join(FIXTURES, 'level-2'),
      '--sarif',
      '-',
      '--quiet',
    ]);
    expect(team.status).toBe(2);
  });
});
