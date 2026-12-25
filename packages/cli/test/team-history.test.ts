import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import { buildTeamReport } from '../src/team.js';
import { earlierSnapshots, latestBefore, loadSnapshots, saveSnapshot } from '../src/team-history.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const team = (names: string[]) =>
  buildTeamReport(names.map((name) => ({ path: name, report: score(path.join(FIXTURES, name)) })));

let tmp: string;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-history-'));
  for (const level of ['level-1', 'level-3', 'level-4']) {
    const dest = path.join(tmp, 'repos', level);
    fs.cpSync(path.join(FIXTURES, level), dest, { recursive: true });
    fs.mkdirSync(path.join(dest, '.git'));
  }
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('history folder', () => {
  test('saves one file per day and finds the latest earlier one', () => {
    const dir = path.join(tmp, 'h1');
    saveSnapshot(dir, team(['level-2']), '2026-01-01');
    saveSnapshot(dir, team(['level-3']), '2026-02-01');
    saveSnapshot(dir, team(['level-4']), '2026-02-01');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
    fs.writeFileSync(path.join(dir, '2026-03-01.json'), '{"not":"a team"}');
    expect(fs.readdirSync(dir).sort()).toEqual([
      '2026-01-01.json',
      '2026-02-01.json',
      '2026-03-01.json',
      'notes.txt',
    ]);
    expect(latestBefore(dir, '2026-02-01')).toBe(path.join(dir, '2026-01-01.json'));
    expect(latestBefore(dir, '2026-01-01')).toBeNull();
    expect(loadSnapshots(dir).map((s) => s.date)).toEqual(['2026-01-01', '2026-02-01']);
    expect(latestBefore(path.join(tmp, 'missing'), '2026-01-01')).toBeNull();
  });

  test('CLI saves a snapshot, then compares with the previous one', () => {
    const dir = path.join(tmp, 'h2');
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, '2020-01-01.json'),
      run(['--repos', path.join(tmp, 'repos'), '--json']).stdout,
    );
    const result = run(['--repos', path.join(tmp, 'repos'), '--history', dir]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('compared with');
    expect(result.stdout).toContain('Since the baseline');
    expect(fs.readdirSync(dir).length).toBe(2);
  });
});

describe('automatic baseline robustness', () => {
  const repos = () => path.join(tmp, 'repos');
  const good = () => run(['--repos', repos(), '--json']).stdout;

  test('skips a corrupt newest snapshot, uses an older good one, and still saves today', () => {
    const dir = path.join(tmp, 'h3');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, '2020-01-01.json'), good());
    fs.writeFileSync(path.join(dir, '2020-02-01.json'), '{"truncated":');
    const result = run(['--repos', repos(), '--history', dir]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('history: skipped');
    expect(result.stderr).toContain('2020-02-01.json');
    expect(result.stderr).toContain('compared with');
    expect(result.stderr).toContain('2020-01-01.json');
    expect(fs.readdirSync(dir).length).toBe(3);
  });

  test('runs without a comparison when no snapshot is usable', () => {
    const dir = path.join(tmp, 'h4');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, '2020-01-01.json'), '[]');
    const result = run(['--repos', repos(), '--history', dir]);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('Since the baseline');
    expect(fs.readdirSync(dir).length).toBe(2);
  });

  test('skips an old-shape snapshot instead of aborting', () => {
    const dir = path.join(tmp, 'h5');
    fs.mkdirSync(dir);
    const old = JSON.parse(good());
    delete old.summary.topFailingChecks;
    old.summary.levels = undefined;
    fs.writeFileSync(path.join(dir, '2020-01-01.json'), JSON.stringify(old));
    const result = run(['--repos', repos(), '--history', dir]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('history: skipped');
    expect(fs.existsSync(path.join(dir, `${new Date().toISOString().slice(0, 10)}.json`))).toBe(true);
  });

  test('skips a snapshot measured with a different gate', () => {
    const dir = path.join(tmp, 'h6');
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, '2020-01-01.json'),
      run(['--repos', repos(), '--gate', 'effective', '--json']).stdout,
    );
    const result = run(['--repos', repos(), '--history', dir]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('same gate');
  });

  test('an explicit --diff still fails hard on a bad baseline', () => {
    const file = path.join(tmp, 'bad.json');
    fs.writeFileSync(file, '{"truncated":');
    expect(run(['--repos', repos(), '--diff', file]).status).toBe(2);
  });
});

describe('earlierSnapshots', () => {
  test('lists earlier snapshots newest first', () => {
    const dir = path.join(tmp, 'h7');
    for (const d of ['2026-01-01', '2026-02-01', '2026-03-01']) saveSnapshot(dir, team(['level-2']), d);
    expect(earlierSnapshots(dir, '2026-03-01').map((f) => path.basename(f))).toEqual([
      '2026-02-01.json',
      '2026-01-01.json',
    ]);
  });
});
