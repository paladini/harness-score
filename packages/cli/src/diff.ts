import { assertSameModel } from './model2.js';
import type { DimensionId, Report } from './types.js';
import { reportScopeIsComplete } from './verdict.js';

/** Change in a dimension's percentage between two reports. */
export interface DimensionDelta {
  id: DimensionId;
  title: string;
  before: number;
  after: number;
  delta: number;
}

/** Change in a check's outcome or applicability between reports. */
export interface CheckDelta {
  id: string;
  title: string;
  points: number;
  change: 'newly-passing' | 'newly-failing' | 'became-applicable' | 'became-not-applicable';
}

/** Comparison of two complete maturity reports. */
export interface ReportDiff {
  level: { before: number; beforeName: string; after: number; afterName: string; delta: number };
  score: {
    before: { earned: number; max: number; percent: number };
    after: { earned: number; max: number; percent: number };
    /** Raw point delta. Only meaningful when `before.max === after.max` — prefer deltaPercent otherwise. */
    deltaEarned: number;
    deltaPercent: number;
  };
  dimensions: DimensionDelta[];
  checksChanged: CheckDelta[];
  /**
   * True when baseline and current come from different tool versions or the
   * check catalog (ids or point values) differs. A scan `score.max` that moved
   * only because a check became applicable or not applicable is a repository
   * change, not a maturity-model change.
   */
  maturityModelChanged: boolean;
  /**
   * True when the team customization (`.harness-score.json`'s `extends`/`rules`) actually
   * applied differs between baseline and current — dimension/score deltas may then reflect
   * a config change rather than an actual change in the repository.
   */
  presetChanged: boolean;
  /** True when the explicit include paths differ; absent paths in old reports mean []. */
  scanIncludePathsChanged?: boolean;
}

/** Baselines saved by pre-v1.5 tool versions have no `preset` field at all. */
const EMPTY_PRESET: Report['preset'] = { extends: [], rules: {}, resolved: [] };

/** Missing `applicable` on pre-v1.8 reports means the check was scored. */
function isApplicable(check: { applicable?: boolean }): boolean {
  return check.applicable !== false;
}

function catalogShape(checks: Array<{ id: string; points: number }>): string {
  return [...checks]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((check) => `${check.id}:${check.points}`)
    .join('|');
}

/**
 * Compares two reports from the same maturity model version. Checks present in
 * `current` but absent from `baseline` (e.g. the model gained a check between
 * scans) are ignored for the pass/fail delta — that's a maturity model change, not a
 * regression or improvement in the scanned repository.
 */
export function computeDiff(baseline: Report, current: Report): ReportDiff {
  assertSameModel(baseline, current);
  if (!reportScopeIsComplete(baseline, 'maturity') || !reportScopeIsComplete(current, 'maturity')) {
    throw new Error('Cannot compare incomplete maturity reports.');
  }
  const baselineChecks = new Map(baseline.checks.map((c) => [c.id, c]));
  const checksChanged: CheckDelta[] = [];
  for (const check of current.checks) {
    const before = baselineChecks.get(check.id);
    if (!before) continue;
    const beforeApplicable = isApplicable(before);
    const afterApplicable = isApplicable(check);
    if (beforeApplicable !== afterApplicable) {
      checksChanged.push({
        id: check.id,
        title: check.title,
        points: check.points,
        change: afterApplicable ? 'became-applicable' : 'became-not-applicable',
      });
      continue;
    }
    if (!afterApplicable || before.passed === check.passed) continue;
    checksChanged.push({
      id: check.id,
      title: check.title,
      points: check.points,
      change: check.passed ? 'newly-passing' : 'newly-failing',
    });
  }

  const baselineDims = new Map(baseline.dimensions.map((d) => [d.id, d]));
  const dimensions: DimensionDelta[] = current.dimensions.map((d) => {
    const beforePercent = baselineDims.get(d.id)?.percent ?? 0;
    return {
      id: d.id,
      title: d.title,
      before: beforePercent,
      after: d.percent,
      delta: d.percent - beforePercent,
    };
  });

  return {
    level: {
      before: baseline.level.index,
      beforeName: baseline.level.name,
      after: current.level.index,
      afterName: current.level.name,
      delta: current.level.index - baseline.level.index,
    },
    score: {
      before: { ...baseline.score },
      after: { ...current.score },
      deltaEarned: current.score.earned - baseline.score.earned,
      deltaPercent: current.score.percent - baseline.score.percent,
    },
    dimensions,
    checksChanged,
    maturityModelChanged:
      baseline.tool.version !== current.tool.version ||
      catalogShape(baseline.checks) !== catalogShape(current.checks),
    presetChanged:
      JSON.stringify(baseline.preset ?? EMPTY_PRESET) !== JSON.stringify(current.preset ?? EMPTY_PRESET),
    scanIncludePathsChanged:
      JSON.stringify([baseline.scan?.includePaths ?? [], baseline.scan?.exclude?.paths ?? []]) !==
      JSON.stringify([current.scan?.includePaths ?? [], current.scan?.exclude?.paths ?? []]),
  };
}
