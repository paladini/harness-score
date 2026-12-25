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
