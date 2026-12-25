import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { parseConfigObject, resolveScanConfig } from '../src/config.js';
import { buildReport, createScanContext, renderMarkdown, renderTerminal } from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURE = path.join(here, '..', '..', '..', 'fixtures', 'level-2');
let ws: string;
function repo(config: unknown, extra: Record<string, string> = {}): string {
  const dir = fs.mkdtempSync(path.join(ws, 'r-'));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  for (const [rel, content] of Object.entries(extra)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  fs.writeFileSync(path.join(dir, '.harness-score.json'), JSON.stringify(config));
  return dir;
}
const report = (config: unknown, extra?: Record<string, string>) => {
  const dir = repo(config, extra);
  return buildReport(dir, resolveScanConfig(dir));
};
beforeAll(() => {
  ws = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-exclude-'));
});
afterAll(() => fs.rmSync(ws, { recursive: true, force: true }));

describe('scan.exclude config', () => {
  test('accepts exact paths, sorts them, omits the key when empty', () => {
    expect(parseConfigObject({ scan: { exclude: ['b/x', 'a', 'a'] } }, 't').scan).toEqual({
      includePaths: [],
      exclude: ['a', 'b/x'],
    });
    expect(parseConfigObject({ scan: { exclude: [] } }, 't').scan).toEqual({ includePaths: [] });
  });
  test('rejects globs, absolute paths, .., .git, non-arrays and overlap with includePaths', () => {
    for (const bad of ['*.md', '/etc', '../x', 'a/../b', '.git', 'a\\b', '']) {
      expect(() => parseConfigObject({ scan: { exclude: [bad] } }, 't')).toThrow();
    }
    expect(() => parseConfigObject({ scan: { exclude: 'a' } }, 't')).toThrow(/array/);
    expect(() => parseConfigObject({ scan: { includePaths: ['a'], exclude: ['a'] } }, 't')).toThrow(/both/);
  });
});

describe('scan.exclude behavior', () => {
  test('excluded files and directories disappear from the scan; a missing path is ignored', () => {
    const dir = repo({}, { 'fixtures/AGENTS.md': '# x\n', 'fixtures/deep/a.md': 'a' });
    const ctx = createScanContext(dir, { exclude: ['fixtures', 'README.md', 'missing/path'] });
    expect(ctx.files.some((f) => f.startsWith('fixtures/'))).toBe(false);
    expect(ctx.has('README.md')).toBe(false);
    expect(ctx.has('AGENTS.md')).toBe(true);
    expect(createScanContext(dir).has('fixtures/AGENTS.md')).toBe(true);
  });
  test('report states paths and the checks they changed; no key without exclude', () => {
    const plain = report({});
    expect(plain.scan?.exclude).toBeUndefined();
    const r = report({ scan: { exclude: ['README.md'] } });
    expect(r.scan?.exclude?.paths).toEqual(['README.md']);
    expect(r.scan?.exclude?.changedChecks).toEqual([{ id: 'CTX-07', without: 'pass', with: 'fail' }]);
    expect(renderTerminal(r)).toContain('Excluded paths changed: CTX-07 (pass → fail)');
    expect(renderMarkdown(r)).toContain('**Excluded paths changed:** CTX-07 (pass → fail)');
  });
  test('says so when nothing changed', () => {
    const r = report({ scan: { exclude: ['fixtures/not-there'] } });
    expect(r.scan?.exclude?.changedChecks).toEqual([]);
    expect(renderTerminal(r)).toContain('Excluded paths changed no check result.');
    expect(renderMarkdown(r)).toContain('Excluded paths changed no check result.');
  });
  test('credential checks cannot be silenced: a leaked .env under an excluded path still fails HYG-06', () => {
    const files = { 'samples/AGENTS.md': 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789ab\n' };
    const open = report({}, files);
    const hidden = report({ scan: { exclude: ['samples'] } }, files);
    const hyg = (r: typeof open) => r.checks.find((c) => c.id === 'HYG-06')?.passed;
    expect(hyg(open)).toBe(false);
    expect(hyg(hidden)).toBe(false);
    expect(hidden.scan?.exclude?.changedChecks.find((c) => c.id === 'HYG-06')).toBeUndefined();
  });
  test('command line prints the exclusion and exits 0', () => {
    const dir = repo({ scan: { exclude: ['README.md'] } });
    const r = spawnSync(process.execPath, [CLI, dir, '--json', '--quiet'], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).scan.exclude.paths).toEqual(['README.md']);
  });
});

const HUGE = `---\ndescription: big\nalwaysApply: false\n---\n${'line\n'.repeat(600)}`;

describe('scan.exclude and the rest of the product', () => {
  const mcp = JSON.stringify({
    mcpServers: { x: { command: 'x', env: { API_KEY: 'plainvalue1234567890' } } },
  });
  test('HYG-08 (credentials in MCP config) also looks at excluded paths', () => {
    const open = report({}, { '.mcp.json': mcp });
    const hidden = report({ scan: { exclude: ['.mcp.json'] } }, { '.mcp.json': mcp });
    const hyg08 = (r: typeof open) => r.checks.find((c) => c.id === 'HYG-08');
    expect(hyg08(open)?.passed).toBe(false);
    expect(hyg08(hidden)?.passed).toBe(false);
    expect(hyg08(hidden)?.applicable).toBe(true);
    expect(hidden.scan?.exclude?.changedChecks.find((c) => c.id === 'HYG-08')).toBeUndefined();
  });
  test('a policy flags a required check that passes only because of scan.exclude', () => {
    // A 600-line rule fails CTX-06; excluding that file makes the check pass.
    const dir = repo({ scan: { exclude: ['.cursor/rules/huge.mdc'] } }, { '.cursor/rules/huge.mdc': HUGE });
    const policy = path.join(ws, 'pol-ex.json');
    fs.writeFileSync(policy, JSON.stringify({ require: ['CTX-06'] }));
    const r = spawnSync(process.execPath, [CLI, dir, '--json', '--quiet', '--policy', policy], {
      encoding: 'utf8',
    });
    expect(r.status).toBe(1);
    const doc = JSON.parse(r.stdout) as { policy: { violations: Array<{ id: string }> } };
    expect(doc.policy.violations.map((v) => v.id)).toEqual(['required-excluded:CTX-06']);
    const same = repo({}, { '.cursor/rules/huge.mdc': HUGE });
    const plain = spawnSync(process.execPath, [CLI, same, '--json', '--quiet', '--policy', policy], {
      encoding: 'utf8',
    });
    expect(JSON.parse(plain.stdout).policy.violations.map((v: { id: string }) => v.id)).toEqual([
      'required-failing:CTX-06',
    ]);
  });
  test('noExclude forbids scan.exclude', () => {
    const dir = repo({ scan: { exclude: ['fixtures/none'] } });
    const policy = path.join(ws, 'pol-ne.json');
    fs.writeFileSync(policy, JSON.stringify({ noExclude: true }));
    const r = spawnSync(process.execPath, [CLI, dir, '--quiet', '--policy', policy], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the policy forbids scan.exclude');
    expect(spawnSync(process.execPath, [CLI, repo({}), '--quiet', '--policy', policy]).status).toBe(0);
  });
  test('team report names the repositories that hide paths', () => {
    const root = path.join(ws, 'team');
    fs.mkdirSync(root, { recursive: true });
    fs.cpSync(repo({ scan: { exclude: ['README.md', 'nope'] } }), path.join(root, 'a'), { recursive: true });
    fs.cpSync(repo({}), path.join(root, 'b'), { recursive: true });
    const r = spawnSync(process.execPath, [CLI, '--repos', root, '--json', '--quiet'], { encoding: 'utf8' });
    const team = JSON.parse(r.stdout) as { repos: Array<{ name: string; scanExclude?: unknown }> };
    expect(team.repos.find((x) => x.name === 'a')?.scanExclude).toEqual({
      count: 2,
      changedChecks: ['CTX-07'],
    });
    expect(team.repos.find((x) => x.name === 'b')?.scanExclude).toBeUndefined();
    const text = spawnSync(process.execPath, [CLI, '--repos', root], { encoding: 'utf8' }).stdout;
    expect(text).toContain('excludes 2 paths, changes CTX-07');
    expect(text).toContain('Scan exclusions: 1');
  });
  test('--packages with an excluded directory leaves that package out', () => {
    const dir = repo(
      { scan: { exclude: ['packages/b'] } },
      {
        'package.json': JSON.stringify({ workspaces: ['packages/*'] }),
        'packages/a/package.json': JSON.stringify({ name: 'a' }),
        'packages/a/src/index.ts': 'export {};\n',
        'packages/b/package.json': JSON.stringify({ name: 'b' }),
        'packages/b/src/index.ts': 'export {};\n',
      },
    );
    const r = spawnSync(process.execPath, [CLI, dir, '--packages', '--json', '--quiet'], {
      encoding: 'utf8',
    });
    const doc = JSON.parse(r.stdout) as { packages: { packages: Array<{ path: string }> } };
    expect(doc.packages.packages.map((p) => p.path)).toEqual(['packages/a']);
  });
});
