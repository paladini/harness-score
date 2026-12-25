import { createHash } from 'node:crypto';
import { checkIsScored } from '../score.js';
import type { Report } from '../types.js';
import { renderCodeQuality } from './codequality.js';
import { junitSuites } from './junit.js';
import { renderSarif } from './sarif.js';

/** One scanned repository in team mode: the label shown in CI, its report, and its finding anchor (relative to the working directory). */
export interface TeamCiEntry {
  label: string;
  report: Report;
  anchor: string;
}

/** JUnit XML for team mode: one suite per dimension and repository, named after the repository. */
export function renderTeamJunit(entries: TeamCiEntry[]): string {
  const suites = entries.flatMap((e) => junitSuites(e.report, e.label));
  const all = entries.flatMap((e) => e.report.checks);
  const failures = all.filter((c) => checkIsScored(c) && !c.passed).length;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="harness-score" tests="${all.length}" failures="${failures}" errors="0">\n${suites.join('\n')}\n</testsuites>\n`;
}

/** SARIF 2.1.0 for team mode: one run per repository, identified by `automationDetails.id`. */
export function renderTeamSarif(entries: TeamCiEntry[]): string {
  const runs = entries.flatMap((e) => {
    const doc = JSON.parse(renderSarif(e.report, e.anchor));
    return doc.runs.map((run: Record<string, unknown>) => ({
      ...run,
      automationDetails: { id: `harness-score/${e.label}` },
    }));
  });
  return `${JSON.stringify({ $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0', runs }, null, 2)}\n`;
}

/** GitLab Code Quality for team mode: issues from every repository, fingerprinted per repository. */
export function renderTeamCodeQuality(entries: TeamCiEntry[]): string {
  const issues = entries.flatMap((e) =>
    (JSON.parse(renderCodeQuality(e.report, e.anchor)) as Array<Record<string, unknown>>).map((issue) => ({
      ...issue,
      description: `[${e.label}] ${String(issue.description)}`,
      fingerprint: createHash('sha256')
        .update(`harness-score:${e.label}:${String(issue.check_name)}`)
        .digest('hex'),
    })),
  );
  return `${JSON.stringify(issues, null, 2)}\n`;
}
