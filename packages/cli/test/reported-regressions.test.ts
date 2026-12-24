import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, test } from 'vitest';
import { collectHookConfigs } from '../src/harness/collectors.js';
import { mcpConfigPaths } from '../src/harness/mcp.js';
import { buildReport } from '../src/score.js';
import { check, fakeContext } from './helpers.js';

// Minimized examples based on public reports. These exercise filesystem discovery
// and report scoring together; individual detector edge cases live in checks.test.ts.
const cases = [
  {
    issue: 72,
    name: 'PHP test, static analysis, and formatter configuration',
    files: {
      'composer.json': JSON.stringify({ require: { php: '^8.2' } }),
      'phpunit.xml': '<phpunit/>',
      'phpstan.neon.dist': 'parameters:\n  level: 8\n',
      'pint.json': '{}',
    },
    expected: ['SNS-01', 'SNS-03', 'SNS-04'],
  },
  {
    issue: 113,
    name: 'Buildkite pipeline with test and lint commands',
    files: {
      '.buildkite/pipeline.yml': 'steps:\n  - commands:\n      - npm test\n      - npm run lint\n',
    },
    expected: ['CI-01', 'CI-02', 'CI-03'],
  },
  {
    issue: 132,
    name: 'Gradle Kotlin DSL with explicit test and lint plugins',
    files: {
      'build.gradle.kts': 'plugins {\n  java\n  checkstyle\n}\ntasks.test { useJUnitPlatform() }\n',
    },
    expected: ['SNS-01', 'SNS-02'],
  },
] as const;

describe('reported detector regressions', () => {
  test.each(cases)('issue #$issue: $name', ({ files, expected }) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-reported-'));
    try {
      for (const [file, contents] of Object.entries(files)) {
        const target = path.join(root, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, contents);
      }
      const report = buildReport(root);
      for (const id of expected) {
        const result = report.checks.find((check) => check.id === id);
        expect(result, `${id} should exist`).toBeDefined();
        expect(result?.passed, `${id}: ${result?.evidence}`).toBe(true);
        expect(result?.earned).toBe(result?.points);
      }

      // The same checks must not pass after their reported evidence is removed.
      for (const file of Object.keys(files)) fs.rmSync(path.join(root, file));
      const withoutEvidence = buildReport(root);
      for (const id of expected) {
        const result = withoutEvidence.checks.find((check) => check.id === id);
        expect(result?.passed, `${id}: ${result?.evidence}`).toBe(false);
        expect(result?.earned).toBe(0);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

const BLANK_LINES = '\n'.repeat(400_000);
const LIMIT_MS = 1500;

function elapsed(run: () => unknown): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

describe('config files with long runs of blank lines are read in linear time', () => {
  test('phpstan.neon', async () => {
    const ctx = fakeContext({ 'composer.json': '{}', 'phpstan.neon': BLANK_LINES });
    const typeChecker = await check('SNS-03');
    expect(elapsed(() => typeChecker.run(ctx))).toBeLessThan(LIMIT_MS);
  });

  test('Codex MCP servers and hooks', () => {
    const ctx = fakeContext({ '.codex/config.toml': BLANK_LINES });
    expect(elapsed(() => mcpConfigPaths(ctx))).toBeLessThan(LIMIT_MS);
    expect(elapsed(() => collectHookConfigs(ctx))).toBeLessThan(LIMIT_MS);
  });

  test.each([
    ['after blank lines', '\n\n  '],
    ['after a byte order mark', '\uFEFF'],
  ])('settings are still found %s', (_name, prefix) => {
    expect(
      mcpConfigPaths(fakeContext({ '.codex/config.toml': `${prefix}[mcp_servers.docs]\n` })),
    ).toHaveLength(1);
    expect(
      collectHookConfigs(fakeContext({ '.codex/config.toml': `${prefix}[[hooks.Stop]]\n` })),
    ).toHaveLength(1);
  });
});
