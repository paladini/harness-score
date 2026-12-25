import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import { harnessAnchor } from '../src/report/anchor.js';
import { renderTeamCodeQuality, renderTeamJunit, renderTeamSarif } from '../src/report/team-ci.js';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures');
const entries = ['level-1', 'level-3'].map((name) => ({
  label: name,
  report: score(path.join(FIXTURES, name)),
  anchor: harnessAnchor(path.join(FIXTURES, name), FIXTURES),
}));

describe('team CI renderers', () => {
  test('JUnit has one document with a suite per repository and dimension', () => {
    const xml = renderTeamJunit(entries);
    expect((xml.match(/<testsuites /g) ?? []).length).toBe(1);
    expect(xml).toContain('harness-score level-1 ');
    expect(xml).toContain('harness-score level-3 ');
  });

  test('SARIF is one run (GitHub allows 20 per file), also for 25 repositories', () => {
    const doc = JSON.parse(renderTeamSarif(entries));
    expect(doc.version).toBe('2.1.0');
    expect(doc.runs).toHaveLength(1);
    expect(doc.runs[0].automationDetails.id).toBe('harness-score/team');
    const results = doc.runs[0].results as {
      message: { text: string };
      partialFingerprints: Record<string, string>;
    }[];
    expect(results.some((r) => r.message.text.startsWith('[level-1] '))).toBe(true);
    expect(results.some((r) => r.message.text.startsWith('[level-3] '))).toBe(true);
    const many = Array.from({ length: 25 }, (_, i) => ({ ...entries[0], label: `repo-${i}` }));
    const big = JSON.parse(renderTeamSarif(many));
    expect(big.runs.length).toBeLessThanOrEqual(20);
    const fps = big.runs[0].results.map(
      (r: { partialFingerprints: Record<string, string> }) => r.partialFingerprints['harnessScoreCheck/v1'],
    );
    expect(new Set(fps).size).toBe(fps.length);
  });

  test('Code Quality prefixes the repository and keeps fingerprints unique', () => {
    const issues = JSON.parse(renderTeamCodeQuality(entries)) as {
      description: string;
      fingerprint: string;
    }[];
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((i) => /^\[level-(1|3)\] /.test(i.description))).toBe(true);
    expect(new Set(issues.map((i) => i.fingerprint)).size).toBe(issues.length);
  });
});

describe('harnessAnchor', () => {
  test('picks the first entry point, relative to the base, and falls back to "."', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-anchor-'));
    fs.mkdirSync(path.join(dir, '.git'));
    expect(harnessAnchor(dir)).toBe('.');
    fs.writeFileSync(path.join(dir, 'README.md'), '# x');
    expect(harnessAnchor(dir)).toBe('README.md');
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# x');
    const sub = path.join(dir, 'pkg');
    fs.mkdirSync(sub);
    fs.writeFileSync(path.join(sub, 'CLAUDE.md'), '# x');
    expect(harnessAnchor(sub)).toBe('pkg/CLAUDE.md');
    expect(harnessAnchor(dir)).toBe('AGENTS.md');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
