/**
 * Team mode: scan many repositories at once and summarize them together.
 *
 * Each repository is scanned exactly as a single `harness-score <path>` run
 * would scan it. The team report only aggregates those reports: the level
 * spread, the average score, which tools are configured where, and which
 * failing checks recur across repositories (the fixes with the widest reach).
 * @module
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fixFor } from './explain/guide.js';
import { assertSameModel } from './model2.js';
import { SCHEMA_VERSION } from './schema-version.js';
import { checkIsScored } from './score.js';
import type { TeamGroupSummary } from './team-groups.js';
import type { EnforcementInfo, Report } from './types.js';
import { reportScopeIsComplete } from './verdict.js';

/** One repository's line in a team report. */
export interface TeamRepoSummary {
  /** Display name: the directory name. */
  name: string;
  /** The path as given or discovered, relative when possible. */
  path: string;
  /** Whether the gated snapshot is complete (authoritative). */
  complete: boolean;
  level: { index: number; name: string };
  score: { earned: number; max: number; percent: number };
  detectedHarnesses: string[];
  /** Ids of scored checks that failed in the gated snapshot. */
  failedChecks: string[];
  /** Present only when the repository's configuration declares `reportOnly: true`; absent means enforced. */
  enforcement?: EnforcementInfo;
  /** Present only when the repository sets `scan.exclude`: how many paths it hides and which checks that changed. */
  scanExclude?: { count: number; changedChecks: string[] };
  /** Present only when packages were scored (`--packages`) and the repository declares at least one. */
  packages?: TeamPackageSummary;
}

/** The packages of one repository, reduced to what a team overview needs. */
export interface TeamPackageSummary {
  count: number;
  averagePercent: number;
  /** Count of packages at L0..L4. */
  levels: [number, number, number, number, number];
  /** The lowest scoring packages (at most 5), lowest first. */
  lowest: Array<{ path: string; level: number; percent: number }>;
}

export function summarizePackages(report: Report): TeamPackageSummary | undefined {
  const pk = report.packages;
  if (!pk || pk.averagePercent === null) return undefined;
  const counted = pk.packages.filter((p) => !p.noOwnCode);
  const lowest = [...counted]
    .sort((a, b) => a.score.percent - b.score.percent || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .slice(0, 5)
    .map((p) => ({ path: p.path, level: p.level.index, percent: p.score.percent }));
  return { count: counted.length, averagePercent: pk.averagePercent, levels: pk.levels, lowest };
}

/** A check that fails in more than one place across the team. */
export interface TeamCheckSummary {
  id: string;
  title: string;
  points: number;
  /** Complete repositories where the check is scored and failed. */
  failedIn: number;
  /** Complete repositories where the check is scored. */
  scoredIn: number;
  remediation: string;
  /** Paste-ready instruction that fixes the check; see `CheckResult.fix`. */
  fix?: string;
  docsUrl: string;
}

/** What an `--org` run covered. `scanComplete` is false when any selected repository is missing from the report. */
export interface TeamCoverage {
  /** The organization or user that was scanned. */
  source: string;
  /** Repositories selected for scanning after the archived/fork filters. */
  selected: number;
  scanned: number;
  scanComplete: boolean;
  notScanned: string[];
  failed: Array<{ repo: string; message: string }>;
  skipped: Array<{ repo: string; reason: string }>;
}

/** One line describing partial coverage, or null when there is nothing to warn about. */
export function coverageWarning(c: TeamCoverage | null | undefined): string | null {
  if (!c || c.scanComplete) return null;
  const parts: string[] = [];
  if (c.failed.length > 0) parts.push(`${c.failed.length} could not be scored`);
  if (c.notScanned.length > 0) parts.push(`${c.notScanned.length} not reached (rate limit)`);
  return `INCOMPLETE: ${c.scanned} of ${c.selected} repositories in ${c.source} are in this report (${parts.join(', ')}); averages cover only those.`;
}

/**
 * Whether a run may be saved as a history snapshot. A run that left repositories out must not be:
 * the next comparison would report every missing repository as removed.
 */
export function snapshotDecision(coverage: TeamCoverage | null): { save: boolean; message?: string } {
  if (coverage && !coverage.scanComplete) {
    return { save: false, message: 'incomplete --org run: no history snapshot saved' };
  }
  return { save: true };
}

/** Aggregate report for many repositories. */
export interface TeamReport {
  /** Version of the JSON contract this document follows; see docs/guide/json-contract.md. */
  schemaVersion: typeof SCHEMA_VERSION;
  tool: { name: string; version: string };
  kind: 'team';
  /** Scoring model; present only for model 2 (absent means model 1). */
  model?: 2;
  gate: Report['gate'];
  repos: TeamRepoSummary[];
  /** Present only when a teams file was given (`--teams`). */
  groups?: TeamGroupSummary[];
  summary: {
    repoCount: number;
    /** Repositories whose gated snapshot is complete; only these enter the aggregates. */
    completeCount: number;
    /** Count of complete repositories at L0..L4. */
    levels: [number, number, number, number, number];
    /** Mean score percent over complete repositories, rounded; null when none are complete. */
    averagePercent: number | null;
    /** Lowest level among complete repositories; null when none are complete. */
    lowestLevel: number | null;
    /** Complete repositories with at least one artifact of each tool. */
    harnesses: Array<{ id: string; repos: number }>;
    /** Failing checks ordered by reach (failedIn desc, then points desc, then id). */
    topFailingChecks: TeamCheckSummary[];
  };
}

function gated(report: Report) {
  if (report.gate === 'effective') {
    return {
      level: report.effective.level,
      score: report.effective.score,
      checks: report.effective.checks,
      detectedHarnesses: report.effective.detectedHarnesses,
    };
  }
  return {
    level: report.level,
    score: report.score,
    checks: report.checks,
    detectedHarnesses: report.detectedHarnesses,
  };
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * List the repositories directly inside `dir`: each child directory that holds
 * a `.git` entry (directory or worktree file). Sorted by name; hidden
 * directories and `node_modules` are skipped. Returns an empty list when none.
 */
export function discoverRepositories(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const repos: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const child = path.join(dir, entry.name);
    if (fs.existsSync(path.join(child, '.git'))) repos.push(child);
  }
  return repos.sort(compareText);
}

/** Aggregate already-built single-repository reports into a team report. */
export function buildTeamReport(entries: Array<{ path: string; report: Report }>, limit = 10): TeamReport {
  if (entries.length === 0) throw new Error('team mode needs at least one repository');
  const first = entries[0]!.report;
  const gates = [...new Set(entries.map((entry) => entry.report.gate))].sort();
  if (gates.length > 1) {
    throw new Error(
      `repositories use different gates (${gates.join(', ')}); pass --gate maturity or --gate effective so every repository is measured the same way`,
    );
  }
  for (const entry of entries) assertSameModel(first, entry.report);
  const repos: TeamRepoSummary[] = [];
  const levels: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  const harnessCounts = new Map<string, number>();
  const checkStats = new Map<string, TeamCheckSummary>();
  let percentSum = 0;
  let completeCount = 0;
  let lowestLevel: number | null = null;

  for (const { path: repoPath, report } of entries) {
    const snap = gated(report);
    const complete = reportScopeIsComplete(report, report.gate);
    const scored = snap.checks.filter(checkIsScored);
    repos.push({
      name: path.basename(path.resolve(repoPath)),
      path: repoPath,
      complete,
      level: { index: snap.level.index, name: snap.level.name },
      score: snap.score,
      detectedHarnesses: [...snap.detectedHarnesses],
      failedChecks: scored.filter((c) => !c.passed).map((c) => c.id),
      ...(report.enforcement && { enforcement: report.enforcement }),
      ...(report.scan?.exclude && {
        scanExclude: {
          count: report.scan.exclude.paths.length,
          changedChecks: report.scan.exclude.changedChecks.map((c) => c.id),
        },
      }),
      ...(report.packages && summarizePackages(report) && { packages: summarizePackages(report) }),
    });
    if (!complete) continue;
    completeCount += 1;
    percentSum += snap.score.percent;
    levels[snap.level.index as 0 | 1 | 2 | 3 | 4] += 1;
    lowestLevel = lowestLevel === null ? snap.level.index : Math.min(lowestLevel, snap.level.index);
    for (const id of new Set(snap.detectedHarnesses)) harnessCounts.set(id, (harnessCounts.get(id) ?? 0) + 1);
    for (const check of scored) {
      const stat = checkStats.get(check.id) ?? {
        id: check.id,
        title: check.title,
        points: check.points,
        failedIn: 0,
        scoredIn: 0,
        remediation: check.remediation,
        ...(fixFor(check.id) ? { fix: fixFor(check.id) } : {}),
        docsUrl: check.docsUrl,
      };
      stat.scoredIn += 1;
      if (!check.passed) stat.failedIn += 1;
      checkStats.set(check.id, stat);
    }
  }

  const topFailingChecks = [...checkStats.values()]
    .filter((c) => c.failedIn > 0)
    .sort((a, b) => b.failedIn - a.failedIn || b.points - a.points || compareText(a.id, b.id))
    .slice(0, limit);

  return {
    schemaVersion: SCHEMA_VERSION,
    tool: first.tool,
    kind: 'team',
    ...(first.model === 2 && { model: 2 as const }),
    gate: first.gate,
    repos,
    summary: {
      repoCount: repos.length,
      completeCount,
      levels,
      averagePercent: completeCount === 0 ? null : Math.round(percentSum / completeCount),
      lowestLevel,
      harnesses: [...harnessCounts.entries()]
        .map(([id, count]) => ({ id, repos: count }))
        .sort((a, b) => b.repos - a.repos || compareText(a.id, b.id)),
      topFailingChecks,
    },
  };
}
