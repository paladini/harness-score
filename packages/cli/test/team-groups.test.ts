import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import { buildTeamReport } from '../src/team.js';
import { groupTeamReport, readTeamsFile } from '../src/team-groups.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const team = (names: string[]) =>
  buildTeamReport(names.map((name) => ({ path: name, report: score(path.join(FIXTURES, name)) })));

let tmp: string;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-groups-'));
  for (const level of ['level-1', 'level-3', 'level-4']) {
    const dest = path.join(tmp, 'repos', level);
    fs.cpSync(path.join(FIXTURES, level), dest, { recursive: true });
    fs.mkdirSync(path.join(dest, '.git'));
  }
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('team grouping', () => {
  test('groups by folder name, lists unassigned and missing repositories', () => {
    const t = team(['level-1', 'level-3', 'level-4']);
    const groups = groupTeamReport(t, { Core: ['level-4', 'level-3', 'ghost'] });
    expect(groups.map((g) => g.name)).toEqual(['Core', 'Unassigned']);
    expect(groups[0]).toMatchObject({ repos: ['level-4', 'level-3'], missing: ['ghost'], lowestLevel: 3 });
    expect(groups[1]!.repos).toEqual(['level-1']);
  });

  test('rejects malformed teams files', () => {
    const file = path.join(tmp, 'teams.json');
    fs.writeFileSync(file, '{"teams":{"A":"api"}}');
    expect(() => readTeamsFile(file)).toThrow('list of repository folder names');
    fs.writeFileSync(file, '{"teams":{"Unassigned":[]}}');
    expect(() => readTeamsFile(file)).toThrow('reserved');
    fs.writeFileSync(file, '[]');
    expect(() => readTeamsFile(file)).toThrow('expected {"teams"');
  });

  test('--teams shows groups in the terminal and JSON', () => {
    const file = path.join(tmp, 'ok-teams.json');
    fs.writeFileSync(file, '{"teams":{"Core":["level-4"]}}');
    const json = JSON.parse(run(['--repos', path.join(tmp, 'repos'), '--teams', file, '--json']).stdout);
    expect(json.groups.map((g: { name: string }) => g.name)).toEqual(['Core', 'Unassigned']);
    expect(run(['--repos', path.join(tmp, 'repos'), '--teams', file]).stdout).toContain('Teams');
    expect(run(['--repos', path.join(tmp, 'repos'), '--teams', path.join(tmp, 'nope.json')]).status).toBe(2);
  });
});

describe('teams file edge cases', () => {
  test('reports an unreadable file and de-duplicates repository names', () => {
    expect(() => readTeamsFile(path.join(tmp, 'absent.json'))).toThrow('could not read/parse');
    const file = path.join(tmp, 'dupes.json');
    fs.writeFileSync(file, '{"teams":{"A":["b","a","b"]}}');
    expect(readTeamsFile(file)).toEqual({ A: ['a', 'b'] });
  });

  test('a team with no complete scans has no average', () => {
    const t = team(['level-3']);
    t.repos[0]!.complete = false;
    const [group] = groupTeamReport(t, { A: ['level-3'] });
    expect(group).toMatchObject({ averagePercent: null, lowestLevel: null, completeCount: 0 });
  });
});
