import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildTeamReport, discoverRepositories, renderTeamMarkdown, score } from '../dist/index.js';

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
});
