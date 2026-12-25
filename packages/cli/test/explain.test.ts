import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
// @ts-expect-error The root Node script is tested through its exported pure helpers.
import { render, SOURCE, TARGET } from '../../../scripts/generate-check-catalog.mjs';
import { CHECK_GUIDES } from '../src/explain/guide.js';
import {
  checkListDocument,
  explanationDocument,
  renderCheckList,
  renderExplanation,
  runExplain,
} from '../src/explain/index.js';
import {
  ALL_CHECKS,
  computeDiff,
  computeTeamDiff,
  explainAll,
  findCheck,
  SCHEMA_VERSION,
  score,
} from '../src/index.js';
import { planInit } from '../src/init/run.js';
import { initDocument, reportDiffDocument, teamDiffDocument } from '../src/json-documents.js';
import { buildTeamReport } from '../src/team.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const CLI = path.join(here, '..', 'dist', 'cli.js');

function capture(args: string[], listOnly = false) {
  let out = '';
  let err = '';
  const code = runExplain(args, { out: (t) => (out += t), err: (t) => (err += t) }, listOnly);
  return { code, out, err };
}

describe('check guidance stays in sync with the scanner and the docs', () => {
  test('every check has a why and a fix, and nothing else has', () => {
    expect(Object.keys(CHECK_GUIDES).sort()).toEqual(ALL_CHECKS.map((c) => c.id).sort());
    for (const [id, guide] of Object.entries(CHECK_GUIDES)) {
      expect(guide.why.length, `${id} why`).toBeGreaterThan(30);
      expect(guide.fix.length, `${id} fix`).toBeGreaterThan(20);
      expect(guide.fix, `${id} fix is one paragraph`).not.toContain('\n');
    }
  });

  test('catalog.generated.json is what the English docs table produces', () => {
    expect(fs.readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n'), 'run: npm run docs:catalog').toBe(
      render(fs.readFileSync(SOURCE, 'utf8')),
    );
  });

  test('every check has an "analyzes exactly" text from the docs', () => {
    for (const check of explainAll()) expect(check.analyzes, check.id).not.toBe('');
  });
});

describe('explain', () => {
  test('finds a check regardless of case and dash', () => {
    expect(findCheck('ctx-01')?.id).toBe('CTX-01');
    expect(findCheck('CTX01')?.id).toBe('CTX-01');
    expect(findCheck('nope')).toBeUndefined();
  });

  test('prints what it looks for, why, how to pass and the docs link', () => {
    const { code, out, err } = capture(['hks-03']);
    expect(code).toBe(0);
    expect(err).toBe('');
    expect(out).toContain('HKS-03 · Risky operations are gated');
    expect(out).toContain('4 pts · Hooks & Guardrails');
    expect(out).toContain('What it looks for and which files count');
    expect(out).toContain('Why it matters to an agent');
    expect(out).toContain('How to pass');
    expect(out).toContain('measure-and-improve#hks-03');
  });

  test('uses the singular for one point', () => {
    expect(renderExplanation(findCheck('CTX-07')!)).toContain('1 pt · ');
    expect(renderCheckList(explainAll())).toContain(' 1 pt   README present');
  });

  test('--json documents carry schemaVersion and kind', () => {
    const one = JSON.parse(capture(['CTX-01', '--json']).out);
    expect(one).toEqual(JSON.parse(JSON.stringify(explanationDocument(findCheck('CTX-01')!))));
    expect(one.schemaVersion).toBe(SCHEMA_VERSION);
    const list = JSON.parse(capture(['--list-checks', '--json'], true).out);
    expect(list.checks).toHaveLength(ALL_CHECKS.length);
    expect(list).toEqual(JSON.parse(JSON.stringify(checkListDocument(explainAll()))));
  });

  test('--list-checks lists every check grouped by dimension, in the order scoring uses', () => {
    const { code, out } = capture([], true);
    expect(code).toBe(0);
    for (const check of ALL_CHECKS) expect(out).toContain(check.id);
    expect(out.indexOf('Context & Guides')).toBeLessThan(out.indexOf('Hygiene & Safety'));
  });

  test('is deterministic', () => {
    expect(capture(['CTX-02']).out).toBe(capture(['CTX-02']).out);
  });

  test('usage errors exit 2 with a hint', () => {
    expect(capture([]).code).toBe(2);
    expect(capture([]).err).toContain('--list-checks');
    expect(capture(['CTX-01', 'CTX-02']).code).toBe(2);
    expect(capture(['--bogus']).code).toBe(2);
    const unknown = capture(['CTX-99']);
    expect(unknown.code).toBe(2);
    expect(unknown.err).toContain('Did you mean CTX-01');
    expect(capture(['zzz']).err).not.toContain('Did you mean');
  });

  test('works through the CLI', () => {
    const viaCli = spawnSync(process.execPath, [CLI, 'explain', 'SNS-01'], { encoding: 'utf8' });
    expect(viaCli.status).toBe(0);
    expect(viaCli.stdout).toBe(capture(['SNS-01']).out);
    expect(spawnSync(process.execPath, [CLI, 'explain', 'nope'], { encoding: 'utf8' }).status).toBe(2);
    expect(spawnSync(process.execPath, [CLI, '--list-checks'], { encoding: 'utf8' }).stdout).toBe(
      capture([], true).out,
    );
  });
});

describe('JSON document wrappers', () => {
  const baseline = score(path.join(FIXTURES, 'level-1'));
  const current = score(path.join(FIXTURES, 'level-3'));

  test('a report diff and a team diff are tagged and keep the baseline as read', () => {
    const doc = reportDiffDocument(current, baseline, computeDiff(baseline, current));
    expect(Object.keys(doc)).toEqual(['schemaVersion', 'kind', 'current', 'baseline', 'diff']);
    expect(doc.kind).toBe('report-diff');
    const before = buildTeamReport([{ path: 'a', report: baseline }]);
    const after = buildTeamReport([{ path: 'a', report: current }]);
    const team = teamDiffDocument(after, before, computeTeamDiff(before, after));
    expect(team.kind).toBe('team-diff');
    expect(team.schemaVersion).toBe(SCHEMA_VERSION);
  });

  test('init output is tagged', () => {
    const doc = initDocument(planInit({ root: path.join(FIXTURES, 'level-1'), write: false, force: false }));
    expect(doc.kind).toBe('init');
    expect(Object.keys(doc).slice(0, 2)).toEqual(['schemaVersion', 'kind']);
  });

  test('team report carries the fix for each failing check it lists', () => {
    const team = buildTeamReport([{ path: 'a', report: baseline }]);
    expect(team.schemaVersion).toBe(SCHEMA_VERSION);
    for (const check of team.summary.topFailingChecks) expect(check.fix, check.id).toBeTruthy();
  });
});
