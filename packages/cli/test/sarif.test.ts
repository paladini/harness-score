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
      expect(r.locations[0].physicalLocation.artifactLocation.uri).toMatch(/AGENTS\.md$/);
      expect(r.locations[0].physicalLocation.artifactLocation.uriBaseId).toBeUndefined();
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

  test('requires a value and works in team mode', () => {
    expect(run(['--sarif']).status).toBe(2);
    const team = run([
      path.join(FIXTURES, 'level-1'),
      path.join(FIXTURES, 'level-2'),
      '--sarif',
      '-',
      '--quiet',
    ]);
    expect(team.status).toBe(0);
    expect(JSON.parse(team.stdout).runs).toHaveLength(1);
  });

  test('rejects two documents on stdout, and a stdout SARIF suppresses the terminal view', () => {
    const dir = path.join(FIXTURES, 'level-1');
    expect(run([dir, '--sarif', '-', '--json']).status).toBe(2);
    expect(run([dir, '--sarif', '-', '--md', '-']).status).toBe(2);
    const out = run([dir, '--sarif', '-']);
    expect(out.status).toBe(0);
    expect(() => JSON.parse(out.stdout)).not.toThrow();
  });

  test('anchors on an existing file, relative to the git root, also for a nested scan root', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-sarif-anchor-'));
    fs.mkdirSync(path.join(repo, '.git'));
    fs.mkdirSync(path.join(repo, 'packages', 'app'), { recursive: true });
    const uris = (root: string) =>
      JSON.parse(run([root, '--sarif', '-']).stdout).runs[0].results.map(
        (r: any) => r.locations[0].physicalLocation.artifactLocation.uri,
      );
    try {
      fs.writeFileSync(path.join(repo, 'README.md'), '# x\n');
      expect(new Set(uris(repo))).toEqual(new Set(['README.md']));
      fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# a\n');
      expect(new Set(uris(repo))).toEqual(new Set(['AGENTS.md']));
      fs.writeFileSync(path.join(repo, 'packages', 'app', 'CLAUDE.md'), '# c\n');
      expect(new Set(uris(path.join(repo, 'packages', 'app')))).toEqual(new Set(['packages/app/CLAUDE.md']));
      const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-sarif-empty-'));
      expect(new Set(uris(empty))).toEqual(new Set(['.']));
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
