import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import { renderTeamHtml } from '../src/report/team-html.js';
import { buildTeamReport } from '../src/team.js';
import { computeTeamDiff } from '../src/team-diff.js';
import { groupTeamReport } from '../src/team-groups.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const team = (names: string[]) =>
  buildTeamReport(names.map((name) => ({ path: name, report: score(path.join(FIXTURES, name)) })));

let tmp: string;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-html-'));
  for (const level of ['level-1', 'level-4']) {
    const dest = path.join(tmp, 'repos', level);
    fs.cpSync(path.join(FIXTURES, level), dest, { recursive: true });
    fs.mkdirSync(path.join(dest, '.git'));
  }
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('team HTML report', () => {
  test('is self-contained and escapes every name', () => {
    const t = team(['level-2', 'level-4']);
    t.repos[0]!.name = '<img src=x onerror=alert(1)>';
    t.groups = groupTeamReport(t, new Map([['<b>Core</b>', ['level-4', 'ghost<i>']]]));
    const html = renderTeamHtml(t, null, [
      { date: '2026-01-01', team: team(['level-2']) },
      { date: '2026-02-01', team: t },
    ]);
    expect(html).toContain('&lt;img src=x');
    expect(html).toContain('&lt;b&gt;Core&lt;/b&gt;');
    expect(html).toContain('ghost&lt;i&gt;');
    expect(html).not.toMatch(/<script|<link|<img|<iframe|<b>Core|https?:\/\//);
    expect(html).toContain('<svg');
  });

  test('shows movement since the baseline and warns about a changed scoring model', () => {
    const baseline = team(['level-4']);
    const current = buildTeamReport([{ path: 'level-4', report: score(path.join(FIXTURES, 'level-1')) }]);
    const changed = { ...baseline, tool: { ...baseline.tool, version: '0.0.1' } };
    const html = renderTeamHtml(current, computeTeamDiff(changed, current));
    expect(html).toContain('Since the baseline');
    expect(html).toContain('regressed');
    expect(html).toContain('scoring model changed');
    expect(html).not.toContain('<svg');
  });

  test('asks for more history when there are fewer than two snapshots', () => {
    const t = team(['level-2']);
    expect(renderTeamHtml(t, null, [{ date: '2026-01-01', team: t }])).toContain('Not enough history yet');
  });

  test('lists incomplete scans and repositories added or removed', () => {
    const baseline = team(['level-2', 'level-3']);
    const current = team(['level-2', 'level-4']);
    current.repos[0]!.complete = false;
    const html = renderTeamHtml(current, computeTeamDiff(baseline, current));
    expect(html).toContain('incomplete scan');
    expect(html).toContain('New: level-4');
    expect(html).toContain('Removed: level-3');
  });

  test('--html writes the file, includes the trend with --history, and is repeatable', () => {
    const out = path.join(tmp, 'r.html');
    const history = path.join(tmp, 'hist');
    fs.mkdirSync(history);
    fs.writeFileSync(
      path.join(history, '2020-01-01.json'),
      run(['--repos', path.join(tmp, 'repos'), '--json']).stdout,
    );
    const args = ['--repos', path.join(tmp, 'repos'), '--history', history, '--html', out, '--quiet'];
    expect(run(args).status).toBe(0);
    const first = fs.readFileSync(out, 'utf8');
    expect(first).toContain('Average score over time');
    expect(first).toContain('<svg');
    run(args);
    expect(fs.readFileSync(out, 'utf8')).toBe(first);
  });
});
