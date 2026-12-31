import { ALL_CHECKS } from './checks/index.js';
import type { ResolvedScanConfig, ResolvedSeverity } from './config.js';
import { PROTECTED_CHECKS, resolveSeverities } from './config.js';
import { buildConflictReport } from './conflicts/detect.js';
import { fixFor } from './explain/guide.js';
import { buildOverlays } from './harness/global-paths.js';
import { detectHarnesses } from './harness/index.js';
import { type ModelId, verificationLevel, verify } from './model2.js';
import { buildPackageReport } from './package-scores.js';
import { evaluatePolicy, todayUtc } from './policy.js';
import { buildReferenceReport } from './references/report.js';
import { createScanContext } from './scan.js';
import { SCHEMA_VERSION } from './schema-version.js';
import type {
  CheckOutcome,
  CheckResult,
  DimensionId,
  DimensionScore,
  LevelInfo,
  Report,
  ScanContext,
  ScanIncompleteReason,
  ScanVerdict,
  ScoreSnapshot,
} from './types.js';
import { DIMENSIONS } from './types.js';

/** Base URL for check documentation links in reports. */
export const DOCS_BASE_URL = 'https://paladini.github.io/harness-score/guide/measure-and-improve';
/** Version embedded in generated reports. */
export const TOOL_VERSION = '1.22.0';

/** Maturity level names indexed from L0 through L4. */
export const LEVEL_NAMES = ['Unharnessed', 'Documented', 'Guided', 'Sensing', 'Self-correcting'] as const;

/** Severity 'off' and detected not-applicable checks are excluded from both numerator and denominator. */
export function checkIsScored(check: { severity: string; applicable?: boolean }): boolean {
  return check.severity !== 'off' && check.applicable !== false;
}

/** Checks that look for leaked credentials. They scan the unexcluded tree even when `scan.exclude` is set. */
const FULL_TREE_CHECKS: ReadonlySet<string> = new Set([...PROTECTED_CHECKS, 'HYG-08']);

export function runChecks(ctx: ScanContext, severities: Map<string, ResolvedSeverity>): CheckResult[] {
  return ALL_CHECKS.map((check) => {
    let outcome: CheckOutcome;
    // Credential checks always look at everything: no exclusion can hide a leak.
    const target = ctx.unexcluded && FULL_TREE_CHECKS.has(check.id) ? ctx.unexcluded() : ctx;
    try {
      outcome = check.run(target);
    } catch (error) {
      outcome = { passed: false, evidence: `Check failed to execute: ${String(error)}` };
    }
    const applicable = outcome.applicable !== false;
    const severity = severities.get(check.id)?.severity ?? 'error';
    const fix = !outcome.passed && applicable && severity !== 'off' ? fixFor(check.id) : undefined;
    return {
      id: check.id,
      dimension: check.dimension,
      title: check.title,
      points: check.points,
      earned: applicable && outcome.passed ? check.points : 0,
      passed: outcome.passed,
      evidence: outcome.evidence,
      remediation: outcome.remediation ?? check.remediation,
      docsUrl: `${DOCS_BASE_URL}#${check.id.toLowerCase()}`,
      severity,
      applicable,
      ...(outcome.warnings ? { warnings: outcome.warnings } : {}),
      ...(fix ? { fix } : {}),
    };
  });
}

/** Checks with severity 'off' or applicable false are excluded from both the numerator and denominator — structurally removed, never scored as failing. */
export function scoreDimensions(checks: CheckResult[]): DimensionScore[] {
  return DIMENSIONS.map((dim) => {
    const own = checks.filter((c) => c.dimension === dim.id);
    const scored = own.filter((c) => checkIsScored(c));
    const earned = scored.reduce((sum, c) => sum + c.earned, 0);
    const max = scored.reduce((sum, c) => sum + c.points, 0);
    return {
      id: dim.id,
      title: dim.title,
      earned,
      max,
      percent: max === 0 ? 0 : Math.round((earned / max) * 100),
      /** False when every check in this dimension is 'off' and/or not applicable. */
      applicable: scored.length > 0,
    };
  });
}

interface Requirement {
  label: string;
  /** Set only by dimAtLeast — lets computeLevel tell "structurally unreachable" apart from "not yet met". */
  blockedDimension?: DimensionId;
  met(dims: Map<DimensionId, DimensionScore>, totalPercent: number): boolean;
}

const dimAtLeast = (id: DimensionId, pct: number): Requirement => ({
  label: `${id} ≥ ${pct}%`,
  blockedDimension: id,
  met: (dims) => {
    const dim = dims.get(id);
    if (!dim?.applicable) return false;
    return dim.percent >= pct;
  },
});

/**
 * The maturity ladder. A level is reached when ALL of its requirements
 * (and every previous level's) are met. Mirrored verbatim in the guide's
 * Maturity Model chapter — change both together.
 */
export const LEVEL_REQUIREMENTS: Requirement[][] = [
  /* L1 Documented */ [dimAtLeast('context', 40)],
  /* L2 Guided */ [
    dimAtLeast('context', 60),
    {
      label: 'skills ≥ 30% or hooks ≥ 30%',
      met: (dims) => (dims.get('skills')?.percent ?? 0) >= 30 || (dims.get('hooks')?.percent ?? 0) >= 30,
    },
    dimAtLeast('hygiene', 50),
  ],
  /* L3 Sensing */ [dimAtLeast('sensors', 60), dimAtLeast('ci', 50)],
  /* L4 Self-correcting */ [
    dimAtLeast('hooks', 70),
    { label: 'total ≥ 80%', met: (_dims, total) => total >= 80 },
  ],
];

export function computeLevel(dimensions: DimensionScore[], totalPercent: number): LevelInfo {
  const dims = new Map<DimensionId, DimensionScore>(dimensions.map((d) => [d.id, d]));
  let index = 0;
  let gaps: string[] = [];
  let capped = false;
  let capReason: string | undefined;
  for (let level = 0; level < LEVEL_REQUIREMENTS.length; level += 1) {
    const unmet = LEVEL_REQUIREMENTS[level]!.filter((r) => !r.met(dims, totalPercent));
    if (unmet.length === 0) {
      index = level + 1;
    } else {
      gaps = unmet.map((r) => r.label);
      // At least one unmet requirement can never be satisfied (its dimension has zero
      // applicable checks under the current config) — the level itself is unreachable,
      // not just "not yet climbed," even if other unmet requirements are still actionable.
      const cappedReq = unmet.find(
        (r) => r.blockedDimension !== undefined && dims.get(r.blockedDimension)?.applicable === false,
      );
      if (cappedReq) {
        capped = true;
        capReason =
          `L${level + 1} requires ${cappedReq.label}, which is not reachable: the "${cappedReq.blockedDimension}" ` +
          'dimension has no applicable checks under the current config.';
      }
      break;
    }
  }
  return { index, name: LEVEL_NAMES[index]!, nextLevelGaps: gaps, capped, capReason };
}

function buildSnapshot(
  ctx: ScanContext,
  severities: Map<string, ResolvedSeverity>,
  model: ModelId,
): ScoreSnapshot {
  const checks = runChecks(ctx, severities);
  const dimensions = scoreDimensions(checks);
  const scored = checks.filter((c) => checkIsScored(c));
  const earned = scored.reduce((sum, c) => sum + c.earned, 0);
  const max = scored.reduce((sum, c) => sum + c.points, 0);
  const percent = max === 0 ? 0 : Math.round((earned / max) * 100);
  if (model === 2) {
    const verification = verify(ctx, checks);
    const level = verificationLevel(verification);
    const total = verification.questions.length;
    return {
      level,
      score: { earned: level.index, max: total, percent: Math.round((level.index / total) * 100) },
      dimensions,
      checks,
      detectedHarnesses: detectHarnesses(ctx),
      verification,
    };
  }
  return {
    level: computeLevel(dimensions, percent),
    score: { earned, max, percent },
    dimensions,
    checks,
    detectedHarnesses: detectHarnesses(ctx),
  };
}

function resultOf(check: { passed: boolean; applicable?: boolean }): 'pass' | 'fail' | 'not-applicable' {
  if (check.applicable === false) return 'not-applicable';
  return check.passed ? 'pass' : 'fail';
}

/** Which check results `scan.exclude` changed, found by scanning once more with nothing excluded. */
function excludeChanges(
  ctx: ScanContext,
  snapshot: ScoreSnapshot,
  severities: Map<string, ResolvedSeverity>,
): Array<{
  id: string;
  without: 'pass' | 'fail' | 'not-applicable';
  with: 'pass' | 'fail' | 'not-applicable';
}> {
  if (!ctx.unexcluded) return [];
  const full = new Map(runChecks(ctx.unexcluded(), severities).map((c) => [c.id, c]));
  const changes = [];
  for (const check of snapshot.checks) {
    const before = full.get(check.id);
    if (before && resultOf(before) !== resultOf(check)) {
      changes.push({ id: check.id, without: resultOf(before), with: resultOf(check) });
    }
  }
  return changes;
}

function snapshotsEqual(a: ScoreSnapshot, b: ScoreSnapshot): boolean {
  if (a.level.index !== b.level.index || a.score.percent !== b.score.percent) return false;
  if (a.checks.length !== b.checks.length) return false;
  for (let i = 0; i < a.checks.length; i += 1) {
    if (a.checks[i]!.passed !== b.checks[i]!.passed) return false;
    if (a.checks[i]!.applicable !== b.checks[i]!.applicable) return false;
  }
  return true;
}

function contextReasons(ctx: ScanContext): ScanIncompleteReason[] {
  if (ctx.incompleteReasons && ctx.incompleteReasons.length > 0) return [...ctx.incompleteReasons];
  return ctx.truncated ? [{ code: 'file-count-limit' }] : [];
}

function contextVerdict(ctx: ScanContext): ScanVerdict {
  const reasons = contextReasons(ctx);
  return { status: reasons.length > 0 ? 'incomplete' : 'complete', reasons };
}

/** Optional report sections; every one is off unless asked for. */
export interface ReportOptions {
  /** Also check the references in operational documents (informational, not scored). */
  references?: boolean;
  /** Also compare the always-on instruction files for contradictions (informational, not scored). */
  conflicts?: boolean;
  /** Also score each workspace package (additional to the repository score, never part of it). */
  packages?: boolean;
  /** Scoring model; defaults to the configuration's, then to 1. */
  model?: ModelId;
}

/** Build a report from prepared repository and effective scan contexts. */
export function buildReportFromContext(
  maturityCtx: ScanContext,
  effectiveCtx: ScanContext,
  config: ResolvedScanConfig,
  resolvedRoots: Report['resolvedRoots'],
  options: ReportOptions = {},
): Report {
  const severities = resolveSeverities(config);
  const model: ModelId = options.model ?? config.model ?? 1;
  const maturity = buildSnapshot(maturityCtx, severities, model);
  let effective = maturity;
  if (effectiveCtx !== maturityCtx) {
    const effSnapshot = buildSnapshot(effectiveCtx, severities, model);
    if (!snapshotsEqual(maturity, effSnapshot)) {
      effective = effSnapshot;
    }
  }
  const maturityVerdict = contextVerdict(maturityCtx);
  const effectiveVerdict = contextVerdict(effectiveCtx);

  const resolvedEntries = [...severities.entries()]
    .filter(([, v]) => v.source !== 'default')
    .map(([id, v]) => ({ id, severity: v.severity, source: v.source }));

  const report: Report = {
    schemaVersion: SCHEMA_VERSION,
    kind: 'report',
    ...(model === 2 && { model: 2 as const, verification: maturity.verification }),
    tool: { name: 'harness-score', version: TOOL_VERSION },
    root: maturityCtx.root,
    truncated: maturityVerdict.status === 'incomplete' || effectiveVerdict.status === 'incomplete',
    verdicts: { maturity: maturityVerdict, effective: effectiveVerdict },
    scopes: { maturity: ['repo'], effective: config.effectiveScopes },
    gate: config.gate,
    ...(config.reportOnly === true && {
      enforcement: config.enforceMinLevel
        ? { enforced: true, reason: 'report-only-overridden' as const }
        : { enforced: false, reason: 'report-only' as const },
    }),
    resolvedRoots: resolvedRoots && resolvedRoots.length > 0 ? resolvedRoots : undefined,
    detectedHarnesses: maturity.detectedHarnesses,
    level: maturity.level,
    score: maturity.score,
    dimensions: maturity.dimensions,
    checks: maturity.checks,
    effective,
    preset: { extends: config.extends, rules: config.rules, resolved: resolvedEntries },
    scan: {
      includePaths: config.scan?.includePaths ?? [],
      ...(config.scan?.exclude &&
        config.scan.exclude.length > 0 && {
          exclude: {
            paths: config.scan.exclude,
            changedChecks: excludeChanges(maturityCtx, maturity, severities),
          },
        }),
    },
  };
  if (config.policy || (config.waivers && config.waivers.length > 0)) {
    report.policy = evaluatePolicy(report, {
      policy: config.policy,
      waivers: config.waivers ?? [],
      asOf: config.asOf ?? todayUtc(),
    });
  }
  // Informational and opt-in: it is the last key and never feeds the score above.
  if (options.references) report.references = buildReferenceReport(maturityCtx);
  if (options.conflicts) report.conflicts = buildConflictReport(maturityCtx);
  if (options.packages) report.packages = buildPackageReport(maturityCtx, severities);
  return report;
}

/** Build a full report for a repository root with optional scope configuration. */
export function buildReport(
  rootInput: string,
  config?: ResolvedScanConfig,
  options: ReportOptions = {},
): Report {
  const root = rootInput;
  const resolved = config ?? {
    scopes: { user: false, system: false },
    extraRoots: [],
    gate: 'maturity' as const,
    effectiveScopes: ['repo'] as const,
    extends: [],
    rules: {},
    scan: { includePaths: [] },
  };

  const includePaths = resolved.scan?.includePaths ?? [];
  const exclude = resolved.scan?.exclude ?? [];
  const maturityCtx = createScanContext(root, { includePaths, exclude });
  const hasExtraScopes = resolved.scopes.user || resolved.scopes.system || resolved.extraRoots.length > 0;

  if (!hasExtraScopes) {
    return buildReportFromContext(maturityCtx, maturityCtx, resolved, undefined, options);
  }

  const { overlays, resolvedRoots } = buildOverlays(root, resolved.scopes, resolved.extraRoots);
  const effectiveCtx = createScanContext(root, { overlays, includePaths, exclude });
  return buildReportFromContext(maturityCtx, effectiveCtx, resolved, resolvedRoots, options);
}

/**
 * Build a report from a single pre-built scan context with default configuration.
 * @deprecated Prefer `buildReport(root, config)`.
 */
export function buildReportFromScanContext(ctx: ScanContext): Report {
  const defaultConfig: ResolvedScanConfig = {
    scopes: { user: false, system: false },
    extraRoots: [],
    gate: 'maturity',
    effectiveScopes: ['repo'],
    extends: [],
    rules: {},
    scan: { includePaths: [] },
  };
  return buildReportFromContext(ctx, ctx, defaultConfig, undefined);
}
