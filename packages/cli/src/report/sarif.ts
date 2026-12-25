import { checkIsScored } from '../score.js';
import type { Report } from '../types.js';

/**
 * SARIF 2.1.0 for GitHub Code Scanning (and any SARIF viewer). One rule per
 * check, one result per failed scored check. Harness findings are repository
 * level, so every result is anchored on one existing file, `anchor` (a path
 * relative to the repository root): the first of AGENTS.md, CLAUDE.md,
 * GEMINI.md, .github/copilot-instructions.md, README.md, package.json.
 * GitHub shows these as alerts on that file, line 1.
 */
export function renderSarif(report: Report, anchor = 'AGENTS.md'): string {
  const checks = report.checks;
  const failed = checks.filter((c) => checkIsScored(c) && !c.passed);
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: report.tool.name,
            version: report.tool.version,
            informationUri: 'https://paladini.github.io/harness-score/',
            rules: checks.map((c) => ({
              id: c.id,
              name: c.id,
              shortDescription: { text: c.title },
              fullDescription: { text: `${c.title} (${c.dimension}, ${c.points} pts)` },
              help: { text: c.remediation },
              helpUri: c.docsUrl,
              defaultConfiguration: { level: c.severity === 'error' ? 'error' : 'warning' },
              properties: { dimension: c.dimension, points: c.points },
            })),
          },
        },
        results: failed.map((c) => ({
          ruleId: c.id,
          level: c.severity === 'error' ? 'error' : 'warning',
          message: { text: `${c.title}: ${c.evidence} Fix: ${c.remediation}` },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: anchor },
                region: { startLine: 1 },
              },
            },
          ],
          partialFingerprints: { 'harnessScoreCheck/v1': c.id },
        })),
        properties: {
          level: report.level.index,
          levelName: report.level.name,
          score: report.score,
        },
      },
    ],
  };
  return `${JSON.stringify(sarif, null, 2)}\n`;
}
