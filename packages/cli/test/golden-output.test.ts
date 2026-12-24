import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import type { Report } from '../src/types.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '..', '..', '..', 'fixtures');
const REPO_ROOT = path.join(HERE, '..', '..', '..');

/**
 * `tool.version` legitimately changes on every release regardless of whether
 * the scan/build behavior changed at all, and `root` is an absolute
 * filesystem path that differs between machines/CI runners (e.g.
 * `D:\...\fixtures\level-3` locally vs `/home/runner/work/...` in GitHub
 * Actions) — both excluded so this snapshot only flags genuine output
 * regressions (see "Garantias de não-quebra" in the distribution/perf
 * improvement plan).
 */
function normalize(report: Report) {
  const { tool: _tool, root: _root, ...rest } = report;
  return rest;
}

/**
 * The self-scan covers this repo's own test directory, so its SNS-05 evidence
 * ("Found 57 test file(s), e.g. ...") changes every time any PR adds a test file
 * and would turn every other open PR red. The count and example path carry no
 * scoring information (the score itself stays in the snapshot), so mask them.
 */
function maskTestCount(value: unknown): unknown {
  if (typeof value === 'string')
    return value.replace(/^Found \d+ test file\(s\), e\.g\. .*$/, 'Found N test file(s)');
  if (Array.isArray(value)) return value.map(maskTestCount);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskTestCount(v)]));
  }
  return value;
}

function normalizeSelf(report: Report) {
  return maskTestCount(normalize(report));
}

describe('golden output — regression baseline for build/packaging/scan changes', () => {
  test.each(['level-0', 'level-1', 'level-2', 'level-3', 'level-4'])('%s report is stable', (fixture) => {
    const report = score(path.join(FIXTURES, fixture));
    expect(normalize(report)).toMatchSnapshot();
  });

  test('self-scan (this repo) report is stable', () => {
    const report = score(REPO_ROOT);
    expect(normalizeSelf(report)).toMatchSnapshot();
  });
});
