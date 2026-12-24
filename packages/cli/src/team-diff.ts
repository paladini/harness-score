/**
 * Compare two team reports (two `--json` outputs of team mode).
 *
 * Answers the questions a tech lead asks between two runs: which repositories
 * moved, which regressed, which checks now fail in more or fewer places, and
 * how the level spread shifted. Repositories are matched by name.
 * @module
 */
import { assertSameModel } from './model/index.js';
import type { TeamReport, TeamRepoSummary } from './team.js';

export type TeamRepoChange = 'improved' | 'regressed' | 'unchanged' | 'new' | 'removed' | 'incomplete';

/** One repository's movement between two team runs. */
export interface TeamRepoDelta {
  name: string;
  change: TeamRepoChange;
  before: { level: number; percent: number } | null;
  after: { level: number; percent: number } | null;
  /** Percent points gained (negative when lost); 0 for new, removed or incomplete repositories. */
  deltaPercent: number;
  /** Level steps gained (negative when lost); 0 for new, removed or incomplete repositories. */
  deltaLevel: number;
  /** Checks that failed before and pass now. */
  fixed: string[];
  /** Checks that passed before and fail now. */
  broke: string[];
}

/** How many repositories fail a check before and after. */
export interface TeamCheckReachDelta {
  id: string;
  title: string;
  before: number;
  after: number;
  delta: number;
}

export interface TeamDiff {
  baselineTool: string;
  currentTool: string;
  /** True when the tool versions differ: a score change may then come from the scoring model, not the repositories. */
  maturityModelChanged: boolean;
  repos: TeamRepoDelta[];
  summary: {
    improved: number;
    regressed: number;
    unchanged: number;
    added: number;
    removed: number;
    incomplete: number;
    levelsBefore: TeamReport['summary']['levels'];
    levelsAfter: TeamReport['summary']['levels'];
    averageBefore: number | null;
    averageAfter: number | null;
    /** Null when either side has no complete repository. */
    averageDelta: number | null;
  };
  /** Checks whose failure count changed, largest improvement first, then largest regression. Only repositories present and complete on both sides count. */
  checkReach: TeamCheckReachDelta[];
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function isTeamReport(value: unknown): value is TeamReport {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return r.kind === 'team' && Array.isArray(r.repos) && typeof r.summary === 'object' && r.summary !== null;
}

/** Structural check that parsed JSON is the output of a previous team-mode `--json` run. */
export const looksLikeTeamReport = isTeamReport;

function point(repo: TeamRepoSummary) {
  return { level: repo.level.index, percent: repo.score.percent };
}

/** Compare a baseline team report with the current one. Throws when the two measured different gates. */
export function computeTeamDiff(baseline: TeamReport, current: TeamReport): TeamDiff {
  assertSameModel(baseline, current);
  if (baseline.gate !== current.gate) {
    throw new Error(
      `the baseline was measured with --gate ${baseline.gate} and this run with --gate ${current.gate}; compare runs that use the same gate`,
    );
  }
  if (
    !Array.isArray(baseline.summary.levels) ||
    !baseline.repos.every((r) => r.level && r.score && Array.isArray(r.failedChecks))
  ) {
    throw new Error('the baseline has an older report shape this version cannot compare');
  }
  const before = new Map(baseline.repos.map((r) => [r.name, r]));
  const after = new Map(current.repos.map((r) => [r.name, r]));
  const names = [...new Set([...before.keys(), ...after.keys()])].sort(compareText);

  const repos: TeamRepoDelta[] = [];
  const reach = new Map<string, TeamCheckReachDelta>();
  const bump = (id: string, side: 'before' | 'after', title: string) => {
    const entry = reach.get(id) ?? { id, title, before: 0, after: 0, delta: 0 };
    entry[side] += 1;
    reach.set(id, entry);
  };
  const titles = new Map<string, string>();
  for (const check of [
    ...(baseline.summary.topFailingChecks ?? []),
    ...(current.summary.topFailingChecks ?? []),
  ]) {
    titles.set(check.id, check.title);
  }

  for (const name of names) {
    const b = before.get(name);
    const a = after.get(name);
    if (!b || !a) {
      repos.push({
        name,
        change: b ? 'removed' : 'new',
        before: b ? point(b) : null,
        after: a ? point(a) : null,
        deltaPercent: 0,
        deltaLevel: 0,
        fixed: [],
        broke: [],
      });
      continue;
    }
    if (!b.complete || !a.complete) {
      repos.push({
        name,
        change: 'incomplete',
        before: point(b),
        after: point(a),
        deltaPercent: 0,
        deltaLevel: 0,
        fixed: [],
        broke: [],
      });
      continue;
    }
    const failedBefore = new Set(b.failedChecks);
    const failedAfter = new Set(a.failedChecks);
    const fixed = [...failedBefore].filter((id) => !failedAfter.has(id)).sort(compareText);
    const broke = [...failedAfter].filter((id) => !failedBefore.has(id)).sort(compareText);
    for (const id of failedBefore) bump(id, 'before', titles.get(id) ?? id);
    for (const id of failedAfter) bump(id, 'after', titles.get(id) ?? id);
    const deltaPercent = a.score.percent - b.score.percent;
    const deltaLevel = a.level.index - b.level.index;
    const change: TeamRepoChange =
      deltaLevel < 0 || (deltaLevel === 0 && deltaPercent < 0)
        ? 'regressed'
        : deltaLevel > 0 || deltaPercent > 0
          ? 'improved'
          : 'unchanged';
    repos.push({ name, change, before: point(b), after: point(a), deltaPercent, deltaLevel, fixed, broke });
  }

  const count = (change: TeamRepoChange) => repos.filter((r) => r.change === change).length;
  const averageBefore = baseline.summary.averagePercent;
  const averageAfter = current.summary.averagePercent;
  const checkReach = [...reach.values()]
    .map((entry) => ({ ...entry, delta: entry.after - entry.before }))
    .filter((entry) => entry.delta !== 0)
    .sort((x, y) => x.delta - y.delta || compareText(x.id, y.id));

  return {
    baselineTool: baseline.tool.version,
    currentTool: current.tool.version,
    maturityModelChanged: baseline.tool.version !== current.tool.version,
    repos,
    summary: {
      improved: count('improved'),
      regressed: count('regressed'),
      unchanged: count('unchanged'),
      added: count('new'),
      removed: count('removed'),
      incomplete: count('incomplete'),
      levelsBefore: baseline.summary.levels,
      levelsAfter: current.summary.levels,
      averageBefore,
      averageAfter,
      averageDelta: averageBefore === null || averageAfter === null ? null : averageAfter - averageBefore,
    },
    checkReach,
  };
}
