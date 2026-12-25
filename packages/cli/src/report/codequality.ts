import { createHash } from 'node:crypto';
import { checkIsScored } from '../score.js';
import type { Report } from '../types.js';

/**
 * GitLab Code Quality report (CodeClimate subset) for merge-request widgets:
 * https://docs.gitlab.com/ci/testing/code_quality/#code-quality-report-format
 * One issue per failed scored check, anchored on `anchor` (see sarifAnchor in cli.ts: the first existing harness entry point,
 * relative to the Git root) line 1.
 * The fingerprint is a hash of the check id only, so an unchanged finding is
 * not reported as new between pipelines.
 */
export function renderCodeQuality(report: Report, anchor = 'AGENTS.md'): string {
  const issues = report.checks
    .filter((c) => checkIsScored(c) && !c.passed)
    .map((c) => ({
      description: `${c.id} ${c.title}: ${c.evidence} Fix: ${c.remediation}`,
      check_name: c.id,
      fingerprint: createHash('sha256').update(`harness-score:${c.id}`).digest('hex'),
      severity: c.severity === 'error' ? 'major' : 'minor',
      location: { path: anchor, lines: { begin: 1 } },
    }));
  return `${JSON.stringify(issues, null, 2)}\n`;
}
