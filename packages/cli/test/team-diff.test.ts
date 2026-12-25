import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import { renderTeamMarkdown, renderTeamTerminal } from '../src/report/team.js';
import { buildTeamReport } from '../src/team.js';
import { computeTeamDiff, looksLikeTeamReport } from '../src/team-diff.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');

const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const team = (names: string[]) =>
  buildTeamReport(names.map((name) => ({ path: name, report: score(path.join(FIXTURES, name)) })));

describe('team diff', () => {
  test('flags improved, regressed, new and removed repositories', () => {
    const baseline = team(['level-1', 'level-4', 'level-2']);
    const current = buildTeamReport([
      // same repo names, different content: level-1 gets level-3's content, level-4 gets level-2's
      { path: 'level-1', report: score(path.join(FIXTURES, 'level-3')) },
      { path: 'level-4', report: score(path.join(FIXTURES, 'level-2')) },
      { path: 'level-5', report: score(path.join(FIXTURES, 'level-3')) },
    ]);
    const diff = computeTeamDiff(baseline, current);
    const byName = Object.fromEntries(diff.repos.map((r) => [r.name, r]));
    expect(byName['level-1']!.change).toBe('improved');
    expect(byName['level-1']!.deltaLevel).toBe(2);
    expect(byName['level-1']!.fixed.length).toBeGreaterThan(0);
    expect(byName['level-4']!.change).toBe('regressed');
    expect(byName['level-4']!.broke.length).toBeGreaterThan(0);
    expect(byName['level-2']!.change).toBe('removed');
    expect(byName['level-5']!.change).toBe('new');
    expect(diff.summary).toMatchObject({ improved: 1, regressed: 1, added: 1, removed: 1 });
    expect(diff.maturityModelChanged).toBe(false);
  });

  test('identical runs show no movement', () => {
    const a = team(['level-2', 'level-3']);
    const diff = computeTeamDiff(a, team(['level-2', 'level-3']));
    expect(diff.summary.unchanged).toBe(2);
    expect(diff.summary.averageDelta).toBe(0);
    expect(diff.checkReach).toEqual([]);
  });

  test('warns when the tool version differs and refuses a different gate', () => {
    const a = team(['level-2']);
    const b = { ...team(['level-2']), tool: { ...a.tool, version: '0.0.1' } };
    expect(computeTeamDiff(a, b).maturityModelChanged).toBe(true);
    expect(renderTeamTerminal(b, computeTeamDiff(a, b))).toContain('scoring model changed');
    const effective = buildTeamReport([
      { path: 'level-2', report: score(path.join(FIXTURES, 'level-2'), { gate: 'effective' }) },
    ]);
    expect(() => computeTeamDiff(a, effective)).toThrow('same gate');
  });

  test('renders the comparison in terminal and Markdown', () => {
    const baseline = team(['level-4']);
    const current = buildTeamReport([{ path: 'level-4', report: score(path.join(FIXTURES, 'level-1')) }]);
    const diff = computeTeamDiff(baseline, current);
    const text = renderTeamTerminal(current, diff);
    expect(text).toContain('Since the baseline');
    expect(text).toContain('Regressed');
    expect(text).toContain('Fixes whose reach changed');
    expect(renderTeamMarkdown(current, diff)).toContain('## Since the baseline');
  });

  test('looksLikeTeamReport rejects a single-repository report', () => {
    expect(looksLikeTeamReport(score(path.join(FIXTURES, 'level-2')))).toBe(false);
    expect(looksLikeTeamReport(team(['level-2']))).toBe(true);
  });
});

describe('team mode --diff', () => {
  let workspace: string;
  beforeAll(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-teamdiff-'));
    for (const level of ['level-1', 'level-4']) {
      const dest = path.join(workspace, level);
      fs.cpSync(path.join(FIXTURES, level), dest, { recursive: true });
      fs.mkdirSync(path.join(dest, '.git'));
    }
  });
  afterAll(() => fs.rmSync(workspace, { recursive: true, force: true }));

  test('compares with a saved team report and is deterministic', () => {
    const baselineFile = path.join(workspace, '..', `${path.basename(workspace)}-baseline.json`);
    const saved = run(['--repos', workspace, '--json']);
    expect(saved.status).toBe(0);
    fs.writeFileSync(baselineFile, saved.stdout);
    fs.rmSync(path.join(workspace, 'level-4', 'AGENTS.md'), { force: true });
    const first = run(['--repos', workspace, '--diff', baselineFile, '--json']);
    const second = run(['--repos', workspace, '--diff', baselineFile, '--json']);
    expect(first.status).toBe(0);
    expect(first.stdout).toBe(second.stdout);
    const payload = JSON.parse(first.stdout);
    expect(Object.keys(payload)).toEqual(['schemaVersion', 'kind', 'current', 'baseline', 'diff']);
    expect(payload.diff.summary.regressed).toBe(1);
    const text = run(['--repos', workspace, '--diff', baselineFile]);
    expect(text.stdout).toContain('Since the baseline');
    fs.rmSync(baselineFile, { force: true });
  });

  test('rejects a baseline that is not a team report', () => {
    const file = path.join(workspace, 'single.json');
    fs.writeFileSync(file, run([path.join(FIXTURES, 'level-2'), '--json']).stdout);
    const result = run(['--repos', workspace, '--diff', file]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('not a team report');
  });
});

describe('team diff edge cases', () => {
  test('refuses a baseline in an older report shape', () => {
    const old = team(['level-2']) as unknown as { repos: Array<Record<string, unknown>> };
    delete old.repos[0]!.failedChecks;
    expect(() => computeTeamDiff(old as never, team(['level-2']))).toThrow('older report shape');
  });

  test('does not compare a repository whose scan is incomplete on either side', () => {
    const baseline = team(['level-2']);
    const current = team(['level-2']);
    current.repos[0]!.complete = false;
    const diff = computeTeamDiff(baseline, current);
    expect(diff.repos[0]!.change).toBe('incomplete');
    expect(diff.summary.incomplete).toBe(1);
    expect(renderTeamTerminal(current, diff)).toContain('not comparable');
    expect(renderTeamMarkdown(current, diff)).toContain('not comparable');
  });
});
