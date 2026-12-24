import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { parseConfigObject, resolveScanConfig } from '../src/config.js';
import { buildReport, renderMarkdown, renderTerminal } from '../src/index.js';
import { evaluatePolicy, isIsoDate, parsePolicyObject } from '../src/policy.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURE = path.join(here, '..', '..', '..', 'fixtures', 'level-2');
// level-2 fails HKS-01 and CI-01 and passes CTX-01.
const waiver = (over: Record<string, unknown> = {}) => ({
  check: 'HKS-01',
  reason: 'Hooks are blocked by the vendor sandbox',
  owner: 'platform-team',
  expires: '2027-03-31',
  ...over,
});

let ws: string;
function repo(config: unknown): string {
  const dir = fs.mkdtempSync(path.join(ws, 'r-'));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.harness-score.json'), JSON.stringify(config));
  return dir;
}
function policyFile(policy: unknown): string {
  const file = path.join(ws, `p-${fs.readdirSync(ws).length}.json`);
  fs.writeFileSync(file, JSON.stringify(policy));
  return file;
}
const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

beforeAll(() => {
  ws = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-policy-'));
});
afterAll(() => fs.rmSync(ws, { recursive: true, force: true }));

describe('waiver parsing', () => {
  test('requires reason, owner and a real expiry date', () => {
    for (const bad of [
      { reason: '' },
      { owner: undefined },
      { expires: undefined },
      { expires: '2027-02-30' },
      { expires: 'soon' },
    ]) {
      expect(() => parseConfigObject({ waivers: [waiver(bad)] }, 'c')).toThrow();
    }
  });
  test('rejects unknown checks, unknown keys, duplicates and credential checks', () => {
    expect(() => parseConfigObject({ waivers: [waiver({ check: 'NOPE-01' })] }, 'c')).toThrow(/known check/);
    expect(() => parseConfigObject({ waivers: [waiver({ extra: 1 })] }, 'c')).toThrow(/unknown key/);
    expect(() => parseConfigObject({ waivers: [waiver(), waiver()] }, 'c')).toThrow(/already waived/);
    expect(() => parseConfigObject({ waivers: [waiver({ check: 'HYG-03' })] }, 'c')).toThrow(
      /never be waived/,
    );
  });
  test('policy must be a local path', () => {
    expect(() => parseConfigObject({ policy: 'https://example.com/p.json' }, 'c')).toThrow(/never fetches/);
  });
  test('isIsoDate', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
  });
  test('policy objects are strict', () => {
    expect(() => parsePolicyObject({ require: ['CTX-01'], extends: [] }, 'p')).toThrow(/unknown key/);
    expect(() => parsePolicyObject({ minLevel: 9 }, 'p')).toThrow();
    expect(parsePolicyObject({ require: ['CI-01', 'CTX-01', 'CI-01'] }, 'p').require).toEqual([
      'CI-01',
      'CTX-01',
    ]);
  });
});

describe('waivers never change the score', () => {
  test('same score, level and checks with and without a waiver; waiver is in every report', () => {
    const plain = buildReport(repo({}), resolveScanConfig(repo({}), { asOf: '2027-01-01' }));
    const dir = repo({ waivers: [waiver()] });
    const waived = buildReport(dir, resolveScanConfig(dir, { asOf: '2027-01-01' }));
    expect(waived.score).toEqual(plain.score);
    expect(waived.level).toEqual(plain.level);
    expect(waived.checks).toEqual(plain.checks);
    expect(waived.policy?.waivers[0]).toMatchObject({
      check: 'HKS-01',
      status: 'active',
      owner: 'platform-team',
    });
    expect(plain.policy).toBeUndefined();
    expect(renderTerminal(waived)).toContain('waiver HKS-01 [active, granted by repo config]');
    expect(renderMarkdown(waived)).toContain('platform-team');
    expect(renderMarkdown(waived)).toContain('score and level above are unchanged');
  });
});

describe('expiry depends only on the as-of date', () => {
  const mk = (asOf: string) => {
    const dir = repo({ waivers: [waiver()] });
    return buildReport(
      dir,
      resolveScanConfig(dir, { asOf, policyPath: policyFile({ require: ['HKS-01'] }) }),
    );
  };
  test('active through the expiry day, expired the day after', () => {
    expect(mk('2027-03-31').policy).toMatchObject({ passed: true });
    const after = mk('2027-04-01').policy!;
    expect(after.passed).toBe(false);
    expect(after.waivers[0]?.status).toBe('expired');
    expect(after.violations[0]?.message).toContain('waiver expired on 2027-03-31');
  });
  test('same date, same JSON', () => {
    const dir = repo({ waivers: [waiver()] });
    const once = () => JSON.stringify(buildReport(dir, resolveScanConfig(dir, { asOf: '2027-01-01' })));
    expect(once()).toBe(once());
  });
});

describe('policy evaluation', () => {
  const base = (dir: string, policy: unknown, asOf = '2027-01-01') =>
    buildReport(dir, resolveScanConfig(dir, { asOf, policyPath: policyFile(policy) })).policy!;
  test('required failing check is a violation unless waived', () => {
    expect(base(repo({}), { require: ['HKS-01', 'CTX-01'] }).violations.map((v) => v.check)).toEqual([
      'HKS-01',
    ]);
    expect(base(repo({ waivers: [waiver()] }), { require: ['HKS-01'] }).passed).toBe(true);
  });
  test('turning a required check off is a violation, not an exemption', () => {
    const p = base(repo({ rules: { 'HKS-01': 'off' } }), { require: ['HKS-01'] });
    expect(p.violations[0]?.kind).toBe('required-off');
  });
  test('noWaiver, maxWaiverDays and unused waivers', () => {
    expect(
      base(repo({ waivers: [waiver()] }), { require: ['HKS-01'], noWaiver: ['HKS-01'] }).violations[0]?.kind,
    ).toBe('waiver-rejected');
    const long = base(repo({ waivers: [waiver()] }), { require: ['HKS-01'], maxWaiverDays: 30 });
    expect(long.waivers[0]?.status).toBe('rejected');
    expect(long.passed).toBe(false);
    const unused = base(repo({ waivers: [waiver({ check: 'CTX-01' })] }), {});
    expect(unused.waivers[0]?.status).toBe('unused');
    expect(unused.passed).toBe(true);
  });
  test('minLevel counts the real level, waivers cannot lift it', () => {
    const p = base(repo({ waivers: [waiver()] }), { minLevel: 3 });
    expect(p.violations[0]?.kind).toBe('below-min-level');
  });
  test('evaluatePolicy is pure', () => {
    const dir = repo({});
    const r = buildReport(dir, resolveScanConfig(dir));
    expect(evaluatePolicy(r, { waivers: [], asOf: '2027-01-01' })).toEqual(
      evaluatePolicy(r, { waivers: [], asOf: '2027-01-01' }),
    );
  });
});

describe('command line', () => {
  test('policy path in config is relative to the config file; violations exit 1', () => {
    const dir = repo({ policy: 'company/policy.json' });
    fs.mkdirSync(path.join(dir, 'company'));
    fs.writeFileSync(
      path.join(dir, 'company', 'policy.json'),
      JSON.stringify({ name: 'Acme', require: ['HKS-01'] }),
    );
    const r = run(dir, '--as-of', '2027-01-01', '--quiet');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('policy: HKS-01 is required and fails');
    const json = JSON.parse(run(dir, '--as-of', '2027-01-01', '--json').stdout);
    expect(json.policy).toMatchObject({
      name: 'Acme',
      source: 'company/policy.json',
      asOf: '2027-01-01',
      passed: false,
    });
  });
  test('a config inside the repo cannot read a policy from outside it, and never echoes file content', () => {
    for (const p of ['/etc/passwd', '../outside.json']) {
      const dir = repo({ policy: p });
      fs.writeFileSync(path.join(path.dirname(dir), 'outside.json'), 'SECRET-LINE not json');
      const r = run(dir, '--quiet');
      expect(r.status).toBe(2);
      expect(r.stderr).toContain('outside the scanned repository');
      expect(r.stderr).not.toContain('root:');
      expect(r.stderr).not.toContain('SECRET-LINE');
    }
  });
  test('a symlink inside the repo cannot escape it', () => {
    const dir = repo({ policy: 'link.json' });
    const target = path.join(ws, 'escape.json');
    fs.writeFileSync(target, JSON.stringify({ require: ['CTX-01'] }));
    fs.symlinkSync(target, path.join(dir, 'link.json'));
    expect(run(dir, '--quiet').stderr).toContain('outside the scanned repository');
  });
  test('invalid JSON in a policy never echoes its content', () => {
    const file = path.join(ws, 'bad.json');
    fs.writeFileSync(file, 'SECRET-LINE {');
    const r = run(repo({}), '--policy', file);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('is not valid JSON');
    expect(r.stderr).not.toContain('SECRET-LINE');
  });
  test('allowRepoWaivers false: repo waivers are rejected, approvedWaivers count', () => {
    const strict = { require: ['HKS-01'], allowRepoWaivers: false };
    const dir = repo({ waivers: [waiver()] });
    const r = run(dir, '--policy', policyFile(strict), '--as-of', '2027-01-01', '--quiet');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('does not accept waivers from a repository config');
    const approved = { ...strict, approvedWaivers: [waiver({ owner: 'cto' })] };
    const ok = run(repo({}), '--policy', policyFile(approved), '--as-of', '2027-01-01', '--json');
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).policy.waivers[0]).toMatchObject({
      source: 'policy',
      status: 'active',
      owner: 'cto',
    });
  });
  test('repo waivers are announced on stderr', () => {
    const r = run(repo({ waivers: [waiver()] }), '--as-of', '2027-01-01', '--quiet');
    expect(r.stderr).toContain('waiver granted by repo config: HKS-01 until 2027-03-31, owner platform-team');
  });
  test('--policy replaces the config policy, waiver clears it, exit 0', () => {
    const dir = repo({ waivers: [waiver()] });
    const r = run(dir, '--policy', policyFile({ require: ['HKS-01'] }), '--as-of', '2027-01-01', '--quiet');
    expect(r.status).toBe(0);
    expect(
      run(dir, '--policy', policyFile({ require: ['HKS-01'] }), '--as-of', '2027-06-01', '--quiet').status,
    ).toBe(1);
  });
  test('bad input exits 2', () => {
    expect(run(repo({}), '--as-of', 'tomorrow').status).toBe(2);
    expect(run(repo({}), '--policy', path.join(ws, 'missing.json')).status).toBe(2);
  });
  test('no policy, no policy key in the report', () => {
    expect(JSON.parse(run(repo({}), '--json').stdout).policy).toBeUndefined();
  });
});
