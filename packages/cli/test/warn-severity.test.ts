import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { resolveScanConfig } from '../src/config.js';
import { buildReport, renderMarkdown, renderTerminal } from '../src/index.js';

const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'fixtures',
  'level-2',
);
let ws: string;
function repo(config: unknown): string {
  const dir = fs.mkdtempSync(path.join(ws, 'r-'));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.harness-score.json'), JSON.stringify(config));
  return dir;
}
const report = (config: unknown) => {
  const dir = repo(config);
  return buildReport(dir, resolveScanConfig(dir));
};
beforeAll(() => {
  ws = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-warn-'));
});
afterAll(() => fs.rmSync(ws, { recursive: true, force: true }));

describe('warn severity', () => {
  test('is scored exactly like error: same score, level and points', () => {
    const base = report({});
    const warned = report({ rules: { 'HKS-01': 'warn', 'CI-01': 'warn' } });
    expect(warned.score).toEqual(base.score);
    expect(warned.level).toEqual(base.level);
    expect(warned.checks.map((c) => [c.id, c.earned, c.passed])).toEqual(
      base.checks.map((c) => [c.id, c.earned, c.passed]),
    );
    expect(warned.checks.find((c) => c.id === 'HKS-01')?.severity).toBe('warn');
    expect(warned.checks.find((c) => c.id === 'HKS-01')?.fix).toBeDefined();
  });
  test('is labelled advisory in terminal and Markdown reports', () => {
    const warned = report({ rules: { 'HKS-01': 'warn' } });
    expect(renderTerminal(warned)).toContain('HKS-01 → warn (scored, advisory)');
    expect(renderMarkdown(warned)).toContain('HKS-01 → warn (scored, advisory)');
    expect(renderMarkdown(warned)).toContain('warn: advisory, still scored');
  });
  test('a warn check can be protected-class too: credential checks stay scored', () => {
    const w = report({ rules: { 'HYG-03': 'warn' } });
    expect(w.score).toEqual(report({}).score);
  });
});
