import { expect, test } from 'vitest';
import { computeDiff } from '../src/diff.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { renderTerminal } from '../src/report/terminal.js';
import { buildReportFromContext, buildReportFromScanContext } from '../src/score.js';
import { fakeContext } from './helpers.js';

const config = {
  scopes: { user: false, system: false },
  extraRoots: [],
  gate: 'maturity' as const,
  effectiveScopes: ['repo'] as Array<'repo'>,
  extends: [],
  rules: {},
  scan: { includePaths: [] },
};
const score = (files: Record<string, string>) => {
  const ctx = fakeContext(files);
  return buildReportFromContext(ctx, ctx, config, undefined, { model: 2 });
};
const answers = (files: Record<string, string>) =>
  Object.fromEntries(score(files).verification!.questions.map((q) => [q.id, q.answer]));

const PKG = '{"scripts":{"test":"vitest run"}}';
const TEST = "test('a', () => expect(1).toBe(1));\n";
const WORKFLOW = 'on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test\n';
const FULL = {
  'package.json': PKG,
  'src/a.test.ts': TEST,
  '.github/workflows/ci.yml': WORKFLOW,
  'README.md': '# x\n\n```sh\nnpm test\n```\n',
};

test('the level is the number of questions answered yes, in any order', () => {
  expect(score(FULL).level.index).toBe(3);
  expect(score(FULL).score).toEqual({ earned: 3, max: 3, percent: 100 });
  expect(score({ 'README.md': 'Run `npm test`.' }).level).toMatchObject({ index: 1, name: '1 of 3 checks' });
  expect(score({}).level.index).toBe(0);
});

test('a test command without tests, or a test-like file without a test, is not a yes', () => {
  expect(answers({ 'package.json': PKG }).tests).toBe('no');
  expect(answers({ 'package.json': PKG, 'test/logo.js': 'export default 1;\n' }).tests).toBe('no');
});

test('what a static scan cannot tell is "unknown", and the level says "at least"', () => {
  const files = {
    'src/a.test.ts': TEST,
    '.github/workflows/ci.yml': WORKFLOW.replace('npm test', 'docker compose run ci'),
  };
  expect(answers(files)).toMatchObject({ tests: 'unknown', ci: 'unknown' });
  expect(score(files).level.name).toBe('at least 0 of 3 checks');
});

test('prose that names a tool is not a documented command', () => {
  expect(answers({ 'README.md': 'We love pytest and npm test culture.' }).documented).toBe('no');
  expect(answers({ 'CONTRIBUTING.md': 'Then:\n\n    make test\n' }).documented).toBe('yes');
});

test('safety alerts are shown and do not change the level', () => {
  const report = score({
    ...FULL,
    '.mcp.json':
      '{"mcpServers":{"a":{"env":{"API_KEY":"sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"}}}}}',
  });
  expect(report.level.index).toBe(3);
  expect(report.verification!.alerts.length).toBeGreaterThan(0);
});

test('model 1 output is unchanged and the two models are never compared', () => {
  const one = buildReportFromScanContext(fakeContext(FULL));
  expect(one).not.toHaveProperty('model');
  expect(one).not.toHaveProperty('verification');
  expect(() => computeDiff(one, score(FULL))).toThrow(/model 1/);
});

test('markdown and terminal show the three questions', () => {
  const report = score({ ...FULL, 'README.md': '# x\n' });
  expect(renderMarkdown(report)).toContain('| no | The test command is documented |');
  expect(renderTerminal(report)).toContain('There are real tests');
});

test('a snapshot or data file in a test folder is not a test', () => {
  expect(answers({ 'package.json': PKG, 'test/__snapshots__/a.test.ts.snap': 'expect(1)' }).tests).toBe('no');
});
