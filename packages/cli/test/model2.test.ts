import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parseConfigObject } from '../src/config.js';
import { assertSameModel, MODEL2_ADDED_CHECKS, modelChecks } from '../src/model/index.js';
import { buildReport } from '../src/score.js';
import { buildTeamReport } from '../src/team.js';
import { computeTeamDiff } from '../src/team-diff.js';
import { fakeContext } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');
const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

function check(id: string) {
  const found = MODEL2_ADDED_CHECKS.find((c) => c.id === id);
  if (!found) throw new Error(id);
  return found;
}

describe('model 2 catalog', () => {
  test('model 1 catalog is untouched and model 2 only adds ids', () => {
    const m1 = modelChecks(1).map((c) => c.id);
    const m2 = modelChecks(2).map((c) => c.id);
    expect(
      m1.some((id) => /^(ENV|GOV)-/.test(id) || id === 'SNS-06' || id === 'CTX-09' || id === 'CTX-10'),
    ).toBe(false);
    expect(m2.filter((id) => !m1.includes(id)).sort()).toEqual(
      ['CTX-09', 'CTX-10', 'ENV-01', 'ENV-02', 'ENV-03', 'ENV-04', 'GOV-01', 'GOV-02', 'SNS-06'].sort(),
    );
    expect(m1.every((id) => m2.includes(id))).toBe(true);
  });
});

describe('model 1 stays the default', () => {
  const dir = path.join(FIXTURES, 'level-3');
  test('a default report carries no model field and no model 2 check', () => {
    const report = buildReport(dir);
    expect(report.model).toBeUndefined();
    expect(report.checks.some((c) => c.id.startsWith('ENV-'))).toBe(false);
    expect(report.dimensions.map((d) => d.id)).toEqual([
      'context',
      'skills',
      'hooks',
      'sensors',
      'ci',
      'hygiene',
    ]);
  });
  test('--model 1 is identical to the default', () => {
    expect(run(['--json', '--model', '1', dir]).stdout).toBe(run(['--json', dir]).stdout);
  });
  test('model 2 names itself and adds the dimensions', () => {
    const out = JSON.parse(run(['--json', '--model', '2', dir]).stdout);
    expect(out.model).toBe(2);
    expect(out.dimensions.map((d: { id: string }) => d.id)).toContain('env');
    expect(run(['--model', '2', dir]).stdout).toContain('scoring model 2 (experimental)');
  });
  test('rejects other models', () => {
    expect(run(['--model', '3', dir]).status).toBe(2);
  });
});

describe('config', () => {
  test('"model": 2 is read and validated', () => {
    expect(parseConfigObject({ model: 2 }, 'c').model).toBe(2);
    expect(() => parseConfigObject({ model: 3 }, 'c')).toThrow(/model must be 1 or 2/);
    expect(parseConfigObject({ rules: { 'ENV-01': 'off' } }, 'c').rules['ENV-01']).toBe('off');
  });
});

describe('never comparing models silently', () => {
  const dir = path.join(FIXTURES, 'level-3');
  test('--diff refuses a baseline from the other model', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-m2-'));
    const base = path.join(tmp, 'base.json');
    fs.writeFileSync(base, run(['--json', dir]).stdout);
    const res = run(['--model', '2', '--diff', base, dir]);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('scored with model 1');
    fs.writeFileSync(base, run(['--json', '--model', '2', dir]).stdout);
    expect(run(['--model', '2', '--diff', base, dir]).status).toBe(0);
  });
  test('team reports and diffs refuse to mix models', () => {
    const a = buildReport(dir);
    const b = buildReport(dir, {
      ...{
        scopes: { user: false, system: false },
        extraRoots: [],
        gate: 'maturity',
        effectiveScopes: ['repo'],
        extends: [],
        rules: {},
      },
      model: 2,
    } as never);
    expect(() =>
      buildTeamReport([
        { path: 'a', report: a },
        { path: 'b', report: b },
      ]),
    ).toThrow(/different models|model/);
    const t1 = buildTeamReport([{ path: 'a', report: a }]);
    const t2 = buildTeamReport([{ path: 'a', report: b }]);
    expect(t2.model).toBe(2);
    expect(() => computeTeamDiff(t1, t2)).toThrow(/not comparable/);
    expect(() => assertSameModel(a, b)).toThrow();
  });
});

describe('ENV checks', () => {
  test('ENV-01 reads JSONC devcontainer files', () => {
    const c = check('ENV-01');
    expect(c.run(fakeContext({ '.devcontainer/devcontainer.json': '{ // c\n "image": "x", }' })).passed).toBe(
      true,
    );
    expect(c.run(fakeContext({ '.devcontainer/devcontainer.json': '{ nope' })).passed).toBe(false);
    expect(c.run(fakeContext({ 'flake.nix': '' })).passed).toBe(true);
    expect(c.run(fakeContext({ 'README.md': '' })).passed).toBe(false);
  });
  test('ENV-02 pins runtime, and is not applicable without a manifest', () => {
    const c = check('ENV-02');
    expect(c.run(fakeContext({ 'README.md': '' })).applicable).toBe(false);
    expect(c.run(fakeContext({ 'package.json': '{}' })).passed).toBe(false);
    expect(c.run(fakeContext({ 'package.json': '{"engines":{"node":">=18"}}' })).passed).toBe(true);
    expect(c.run(fakeContext({ 'package.json': '{}', '.nvmrc': '20' })).passed).toBe(true);
    expect(c.run(fakeContext({ 'pyproject.toml': '[project]\nrequires-python = ">=3.11"' })).passed).toBe(
      true,
    );
  });
  test('ENV-03 asks for an example only when .env is used', () => {
    const c = check('ENV-03');
    expect(c.run(fakeContext({ 'a.txt': '' })).applicable).toBe(false);
    expect(c.run(fakeContext({ '.gitignore': '.env\n' })).passed).toBe(false);
    expect(c.run(fakeContext({ '.gitignore': '.env\n', '.env.example': 'A=1' })).passed).toBe(true);
  });
  test('ENV-04 needs a setup command that resolves', () => {
    const c = check('ENV-04');
    const pkg = '{"scripts":{"setup":"x"}}';
    expect(c.run(fakeContext({ 'package.json': pkg, 'README.md': 'nothing here' })).passed).toBe(false);
    expect(c.run(fakeContext({ 'package.json': pkg, 'README.md': '`npm install`' })).passed).toBe(true);
    expect(c.run(fakeContext({ 'package.json': pkg, 'README.md': 'run `npm run setup`' })).passed).toBe(true);
    expect(c.run(fakeContext({ 'package.json': '{}', 'README.md': 'run `npm run setup`' })).passed).toBe(
      false,
    );
    expect(
      c.run(fakeContext({ 'package.json': '{}', 'README.md': '`make setup`', Makefile: 'build:\n\ttrue' }))
        .passed,
    ).toBe(false);
  });
});

describe('GOV and SNS-06', () => {
  test('GOV-01 finds scanners in CI and pre-commit', () => {
    const c = check('GOV-01');
    expect(c.run(fakeContext({ '.github/workflows/a.yml': 'run: npm test' })).passed).toBe(false);
    expect(
      c.run(fakeContext({ '.github/workflows/a.yml': 'uses: github/codeql-action/analyze@v3' })).passed,
    ).toBe(true);
    expect(
      c.run(
        fakeContext({ '.pre-commit-config.yaml': 'repos:\n - repo: https://github.com/gitleaks/gitleaks' }),
      ).passed,
    ).toBe(true);
  });
  test('GOV-02 finds a pull request template', () => {
    const c = check('GOV-02');
    expect(c.run(fakeContext({ '.github/pull_request_template.md': 'x' })).passed).toBe(true);
    expect(c.run(fakeContext({ '.github/PULL_REQUEST_TEMPLATE/bug.md': 'x' })).passed).toBe(true);
    expect(c.run(fakeContext({ 'README.md': 'x' })).passed).toBe(false);
  });
  test('SNS-06 reads thresholds, never runs coverage', () => {
    const c = check('SNS-06');
    const tests = { 'src/a.test.ts': '' };
    expect(c.run(fakeContext({ 'a.ts': '' })).applicable).toBe(false);
    expect(c.run(fakeContext({ ...tests, 'vitest.config.ts': 'export default {}' })).passed).toBe(false);
    expect(
      c.run(fakeContext({ ...tests, 'vitest.config.ts': 'coverage: { thresholds: { lines: 80 } }' })).passed,
    ).toBe(true);
    expect(
      c.run(fakeContext({ ...tests, 'pyproject.toml': '[tool.coverage.report]\nfail_under = 80' })).passed,
    ).toBe(true);
    expect(
      c.run(fakeContext({ ...tests, 'package.json': '{"jest":{"coverageThreshold":{"global":{}}}}' })).passed,
    ).toBe(true);
  });
});

describe('CTX-09 and CTX-10', () => {
  test('CTX-09 needs most references to resolve', () => {
    const c = check('CTX-09');
    expect(c.run(fakeContext({ 'AGENTS.md': 'No paths here.' })).applicable).toBe(false);
    const ok = c.run(fakeContext({ 'AGENTS.md': 'See [guide](docs/guide.md).', 'docs/guide.md': '#' }));
    expect(ok.passed).toBe(true);
    const bad = c.run(fakeContext({ 'AGENTS.md': 'See [a](docs/a.md) and [b](docs/b.md).' }));
    expect(bad.passed).toBe(false);
  });
  test('CTX-10 needs two instruction files, and fails on a contradiction', () => {
    const c = check('CTX-10');
    expect(c.run(fakeContext({ 'AGENTS.md': 'Use pnpm.' })).applicable).toBe(false);
    const res = c.run(fakeContext({ 'AGENTS.md': 'Use pnpm install.\n', 'CLAUDE.md': 'Use npm install.\n' }));
    expect(res.applicable).not.toBe(false);
  });
});
