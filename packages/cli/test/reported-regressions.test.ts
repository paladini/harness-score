import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildReport } from '../src/score.js';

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
