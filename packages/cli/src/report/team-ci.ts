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

/**
 * SARIF 2.1.0 for team mode: ONE run for the whole team (`automationDetails.id`
 * is `harness-score/team`), because GitHub rejects files with more than 20 runs.
 * Every result is anchored on its own repository's anchor path, carries the
 * repository label in its message, and has a per-repository fingerprint.
 */
export function renderTeamSarif(entries: TeamCiEntry[]): string {
  const docs = entries.map((e) => ({ e, run: JSON.parse(renderSarif(e.report, e.anchor)).runs[0] }));
  const first = docs[0]?.run;
  const results = docs.flatMap(({ e, run }) =>
    (run.results as Array<Record<string, unknown>>).map((r) => ({
      ...r,
      message: { text: `[${e.label}] ${(r.message as { text: string }).text}` },
      partialFingerprints: { 'harnessScoreCheck/v1': `${e.label}:${String(r.ruleId)}` },
    })),
  );
  const run = first
    ? {
        tool: first.tool,
        automationDetails: { id: 'harness-score/team' },
        results,
        properties: {
          repositories: entries.map((e) => ({
            label: e.label,
            level: e.report.level.index,
            score: e.report.score,
          })),
        },
      }
    : undefined;
  return `${JSON.stringify({ $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0', runs: run ? [run] : [] }, null, 2)}\n`;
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
