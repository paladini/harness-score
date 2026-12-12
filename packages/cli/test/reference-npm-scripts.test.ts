import { describe, expect, test } from 'vitest';
import { findNpmScriptReferences } from '../src/references/npm-scripts.js';
import { buildReferenceReport } from '../src/references/report.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { renderTerminal } from '../src/report/terminal.js';
import { buildReportFromScanContext } from '../src/score.js';
import { fakeContext } from './helpers.js';

describe('literal npm script references', () => {
  const files = {
    'AGENTS.md': [
      '# Commands',
      'Run `npm run build`.',
      'For example, `npm run missing`.',
      'Run `npm run missing-script`.',
      'Run `npm run test --workspace=app`.',
      'Run `npm run $TARGET`.',
      'Run `npm run build && npm run lint`.',
      '```sh',
      'npm run env',
      'npm run build',
      '```',
    ].join('\n'),
    'package.json': JSON.stringify({ scripts: { build: 'echo ok', broken: null } }),
    'packages/app/AGENTS.md': '`npm run nested`',
  };

  test('compares only literal root-instruction mentions with the root manifest', () => {
    const results = findNpmScriptReferences(fakeContext(files));
    expect(results.map(({ script, state }) => [script, state])).toEqual([
      ['build', 'declared'],
      ['missing', 'not-evaluable'],
      ['missing-script', 'not-declared'],
      ['test', 'not-evaluable'],
      ['$TARGET', 'not-evaluable'],
      ['build', 'not-evaluable'],
      ['lint', 'not-evaluable'],
      ['env', 'not-evaluable'],
      ['build', 'not-evaluable'],
    ]);
    expect(results[0]).toMatchObject({ sourceArtifact: 'AGENTS.md', position: { line: 2, column: 6 } });
    expect(results[1]?.evidence).toContain('marked as an example');
    expect(results[2]?.evidence).toContain('not declared in the root package.json');
    expect(results[3]?.evidence).toContain('flags, arguments');
    expect(results[4]?.evidence).toContain('dynamic target');
    expect(results[5]?.evidence).toContain('shell operators');
  });

  test('mentions in a clearly labeled example code block are not evaluable', () => {
    const ctx = fakeContext({
      'AGENTS.md': 'Example commands:\n\n```sh\nnpm run missing\n```',
      'package.json': JSON.stringify({ scripts: {} }),
    });
    expect(findNpmScriptReferences(ctx)[0]).toMatchObject({
      script: 'missing',
      state: 'not-evaluable',
      evidence: expect.stringContaining('marked as an example'),
    });
  });

  test('a code block is actionable only when nearby root instructions say to run it', () => {
    const ctx = fakeContext({
      'AGENTS.md': 'Run the following command from the repository root:\n\n```sh\nnpm run build\n```',
      'package.json': JSON.stringify({ scripts: { build: 'echo ok' } }),
    });
    expect(findNpmScriptReferences(ctx)[0]).toMatchObject({ script: 'build', state: 'declared' });
  });

  test('a package subdirectory mention makes the root script comparison not evaluable', () => {
    const ctx = fakeContext({
      'AGENTS.md': 'In `packages/app`, run `npm run test`.',
      'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }),
    });
    expect(findNpmScriptReferences(ctx)[0]).toMatchObject({
      state: 'not-evaluable',
      evidence: expect.stringContaining('intended working directory is unclear'),
    });

    const afterPath = fakeContext({
      'AGENTS.md': 'Run `npm run test` in `packages/app`.',
      'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }),
    });
    expect(findNpmScriptReferences(afterPath)[0]?.state).toBe('not-evaluable');
  });

  test.each([
    ['absent', undefined],
    ['invalid JSON', '{'],
    ['invalid scripts', '{"scripts":[]}'],
    ['invalid script value', '{"scripts":{"build":null}}'],
  ])('%s manifest does not assert that a script is absent', (_label, manifest) => {
    const input: Record<string, string> = { 'AGENTS.md': '`npm run build`' };
    if (manifest !== undefined) input['package.json'] = manifest;
    expect(findNpmScriptReferences(fakeContext(input))[0]?.state).toBe('not-evaluable');
  });

  test('terminal and Markdown show evidence without asserting command failure', () => {
    const ctx = fakeContext(files);
    const report = buildReportFromScanContext(ctx);
    report.references = buildReferenceReport(ctx);
    const terminal = renderTerminal(report);
    const markdown = renderMarkdown(report);
    expect(terminal).toContain('AGENTS.md:3:15 npm run missing');
    expect(terminal).toContain('working directory not checked');
    expect(markdown).toContain('`AGENTS.md:4:6` `npm run missing-script`');
    expect(markdown).toContain('not declared in the root package.json');
  });
});
