import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import { renderTeamMarkdown, renderTeamTerminal } from '../src/report/team.js';
import { buildTeamReport, discoverRepositories } from '../src/team.js';
import type { Report } from '../src/types.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');

function run(args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

let workspace: string;

beforeAll(() => {
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-team-'));
  for (const level of ['level-1', 'level-3', 'level-4']) {
    const dest = path.join(workspace, level);
    fs.cpSync(path.join(FIXTURES, level), dest, { recursive: true });
    fs.mkdirSync(path.join(dest, '.git'));
  }
  // Not repositories: no .git, hidden, or node_modules.
  fs.mkdirSync(path.join(workspace, 'notes'));
  fs.mkdirSync(path.join(workspace, '.cache', '.git'), { recursive: true });
});

afterAll(() => {
  fs.rmSync(workspace, { recursive: true, force: true });
});

describe('team mode', () => {
  test('discovers only direct child Git repositories, sorted', () => {
    const found = discoverRepositories(workspace).map((p) => path.basename(p));
    expect(found).toEqual(['level-1', 'level-3', 'level-4']);
  });

  test('aggregates levels, average and recurring failures', () => {
    const entries = ['level-1', 'level-3', 'level-4'].map((name) => ({
      path: name,
      report: score(path.join(FIXTURES, name)),
    }));
    const team = buildTeamReport(entries);
    expect(team.kind).toBe('team');
    expect(team.summary.repoCount).toBe(3);
    expect(team.summary.completeCount).toBe(3);
    expect(team.summary.levels).toEqual([0, 1, 0, 1, 1]);
    expect(team.summary.lowestLevel).toBe(1);
    const expected = Math.round(entries.reduce((sum, e) => sum + e.report.score.percent, 0) / 3);
    expect(team.summary.averagePercent).toBe(expected);
    const top = team.summary.topFailingChecks;
    expect(top.length).toBeGreaterThan(0);
    for (let i = 1; i < top.length; i += 1) {
      expect(top[i - 1]!.failedIn).toBeGreaterThanOrEqual(top[i]!.failedIn);
    }
    expect(top.every((c) => c.failedIn <= c.scoredIn && c.scoredIn <= 3)).toBe(true);
    expect(renderTeamMarkdown(team)).toContain('| level-4 | L4');
  });

  test('--repos prints a team summary', () => {
    const result = run(['--repos', workspace]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('3 repositories');
    expect(result.stdout).toContain('Fixes with the widest reach');
    expect(result.stdout).not.toContain('notes');
  });

  test('several paths also start team mode, and --json is deterministic', () => {
    const args = [path.join(FIXTURES, 'level-2'), path.join(FIXTURES, 'level-4'), '--json'];
    const first = run(args);
    const second = run(args);
    expect(first.status).toBe(0);
    expect(first.stdout).toBe(second.stdout);
    const team = JSON.parse(first.stdout);
    expect(team.repos.map((r: { level: { index: number } }) => r.level.index)).toEqual([2, 4]);
  });

  test('--min-level fails when any repository is below it', () => {
    const result = run(['--repos', workspace, '--min-level', '3', '--quiet']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('1 of 3 repositories below L3');
    expect(result.stderr).toContain('level-1 (L1)');
  });

  test('rejects single-repository options and empty directories', () => {
    expect(run(['--repos', workspace, '--badge', 'x.svg']).status).toBe(2);
    expect(run(['--repos', path.join(workspace, 'notes')]).stderr).toContain('no Git repositories');
  });

  test('renders the terminal summary with tools and fixes', () => {
    const entries = ['level-2', 'level-4'].map((name) => ({
      path: name,
      report: score(path.join(FIXTURES, name)),
    }));
    const text = renderTeamTerminal(buildTeamReport(entries));
    expect(text).toContain('2 repositories');
    expect(text).toContain('Tools: Cursor / Grok Build 2');
    expect(text).toContain('Fixes with the widest reach');
  });

  test('leaves incomplete scans out of the summary', () => {
    const complete = score(path.join(FIXTURES, 'level-3'));
    const incomplete: Report = {
      ...score(path.join(FIXTURES, 'level-1')),
      verdicts: {
        maturity: { status: 'incomplete', reasons: [] },
        effective: { status: 'incomplete', reasons: [] },
      },
    };
    const team = buildTeamReport([
      { path: 'a', report: complete },
      { path: 'b', report: incomplete },
    ]);
    expect(team.summary.completeCount).toBe(1);
    expect(team.summary.levels).toEqual([0, 0, 0, 1, 0]);
    expect(team.repos[1]!.complete).toBe(false);
    expect(renderTeamTerminal(team)).toContain('incomplete scan');
    const md = renderTeamMarkdown(team);
    expect(md).toContain('Incomplete scans left out: 1');
    const none = buildTeamReport([{ path: 'b', report: incomplete }]);
    expect(none.summary.averagePercent).toBeNull();
    expect(none.summary.lowestLevel).toBeNull();
    expect(renderTeamMarkdown(none)).not.toContain('Average score');
  });

  test('uses the effective snapshot when the gate is effective', () => {
    const report = score(path.join(FIXTURES, 'level-2'), { gate: 'effective' });
    const team = buildTeamReport([{ path: 'x', report }]);
    expect(team.gate).toBe('effective');
    expect(team.repos[0]!.score).toEqual(report.effective.score);
  });

  test('rejects repositories measured with different gates', () => {
    const maturity = score(path.join(FIXTURES, 'level-2'));
    const effective = score(path.join(FIXTURES, 'level-3'), { gate: 'effective' });
    expect(() =>
      buildTeamReport([
        { path: 'a', report: maturity },
        { path: 'b', report: effective },
      ]),
    ).toThrow('different gates (effective, maturity)');
  });

  test('needs at least one repository', () => {
    expect(() => buildTeamReport([])).toThrow('at least one repository');
  });
});

describe('team mode CI outputs', () => {
  test('writes SARIF, JUnit and Code Quality for every repository', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-teamci-'));
    const repos = ['level-1', 'level-3'].map((n) => path.join(workspace, n));
    const r = run([
      ...repos,
      '--quiet',
      '--sarif',
      `${out}/a.sarif`,
      '--junit',
      `${out}/a.xml`,
      '--codequality',
      `${out}/a.json`,
    ]);
    expect(r.status).toBe(0);
    const sarif = JSON.parse(fs.readFileSync(`${out}/a.sarif`, 'utf8'));
    expect(sarif.runs).toHaveLength(2);
    expect(
      new Set(sarif.runs.map((x: { automationDetails: { id: string } }) => x.automationDetails.id)).size,
    ).toBe(2);
    const cq = JSON.parse(fs.readFileSync(`${out}/a.json`, 'utf8')) as { fingerprint: string }[];
    expect(new Set(cq.map((x) => x.fingerprint)).size).toBe(cq.length);
    const xml = fs.readFileSync(`${out}/a.xml`, 'utf8');
    expect(xml.startsWith('<?xml')).toBe(true);
    expect((xml.match(/<testsuites/g) ?? []).length).toBe(1);
    fs.rmSync(out, { recursive: true, force: true });
  });

  test('refuses two stdout documents', () => {
    const r = run([
      path.join(workspace, 'level-1'),
      path.join(workspace, 'level-3'),
      '--sarif',
      '-',
      '--json',
    ]);
    expect(r.status).toBe(2);
  });
});
