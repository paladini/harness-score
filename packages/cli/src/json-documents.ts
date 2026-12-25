/**
 * Wrappers for the `--json` documents that are not a bare report: a report with its diff, a team report with its
 * diff, and the `init` preview. Each carries `schemaVersion` and `kind` first so a consumer can route it.
 * @module
 */
import type { ReportDiff } from './diff.js';
import type { InitResult } from './init/run.js';
import { SCHEMA_VERSION } from './schema-version.js';
import type { TeamCoverage, TeamReport } from './team.js';
import type { TeamDiff } from './team-diff.js';
import type { Report } from './types.js';

/** Output of `--json --diff <baseline>` for one repository. */
export interface ReportDiffDocument {
  schemaVersion: typeof SCHEMA_VERSION;
  kind: 'report-diff';
  current: Report;
  /** The baseline exactly as it was read, so it may follow an older shape than `current`. */
  baseline: unknown;
  diff: ReportDiff;
}

/** Output of team-mode `--json` with `--diff` or `--history` finding a baseline. */
export interface TeamDiffDocument {
  schemaVersion: typeof SCHEMA_VERSION;
  kind: 'team-diff';
  current: TeamReport;
  /** The baseline exactly as it was read, so it may follow an older shape than `current`. */
  baseline: unknown;
  diff: TeamDiff;
  /** Present only for `--org`: the organization scanned. */
  org?: string;
  /** Present only for `--org`. When false, repositories in `coverage.notScanned` or `coverage.failed` are not removals. */
  scanComplete?: boolean;
  /** Present only for `--org`. */
  coverage?: OrgReportDocument['coverage'];
}

/** Output of `--org --json`: the team report plus what the run covered. */
export interface OrgReportDocument {
  schemaVersion: typeof SCHEMA_VERSION;
  kind: 'org-report';
  /** The organization or user that was scanned. */
  org: string;
  /** True when every repository selected for scanning is in `team`. */
  scanComplete: boolean;
  coverage: Omit<TeamCoverage, 'source' | 'scanComplete'>;
  team: TeamReport;
}

export function orgReportDocument(team: TeamReport, coverage: TeamCoverage): OrgReportDocument {
  const { source, scanComplete, ...rest } = coverage;
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'org-report',
    org: source,
    scanComplete,
    coverage: rest,
    team,
  };
}

/** Output of `init --json`. */
export type InitDocument = { schemaVersion: typeof SCHEMA_VERSION; kind: 'init' } & InitResult;

export function reportDiffDocument(current: Report, baseline: unknown, diff: ReportDiff): ReportDiffDocument {
  return { schemaVersion: SCHEMA_VERSION, kind: 'report-diff', current, baseline, diff };
}

export function teamDiffDocument(
  current: TeamReport,
  baseline: unknown,
  diff: TeamDiff,
  coverage: TeamCoverage | null = null,
): TeamDiffDocument {
  const doc: TeamDiffDocument = { schemaVersion: SCHEMA_VERSION, kind: 'team-diff', current, baseline, diff };
  if (coverage) {
    const { source, scanComplete, ...rest } = coverage;
    return { ...doc, org: source, scanComplete, coverage: rest };
  }
  return doc;
}

export function initDocument(result: InitResult): InitDocument {
  return { schemaVersion: SCHEMA_VERSION, kind: 'init', ...result };
}
