/**
 * Scoring models. Model 1 is the default and is defined in score.ts and checks/;
 * nothing here may change what it computes. Model 2 is opt-in (`--model 2`,
 * `"model": 2`) and adds checks and two dimensions on top of model 1's catalog.
 * @module
 */
import { ALL_CHECKS } from '../checks/index.js';
import type { Check, DimensionInfo, Report } from '../types.js';
import { DIMENSIONS } from '../types.js';
import { contextModel2Checks } from './context.js';
import { coverageChecks } from './coverage.js';
import { environmentChecks } from './env.js';
import { governanceChecks } from './governance.js';

export type ModelId = 1 | 2;
export const DEFAULT_MODEL: ModelId = 1;

/** Checks added by model 2, in catalog order. */
export const MODEL2_ADDED_CHECKS: Check[] = [
  ...contextModel2Checks,
  ...coverageChecks,
  ...environmentChecks,
  ...governanceChecks,
];

const MODEL2_CHECKS: Check[] = (() => {
  const added = new Map<string, Check[]>();
  for (const c of MODEL2_ADDED_CHECKS) added.set(c.dimension, [...(added.get(c.dimension) ?? []), c]);
  const merged = ALL_CHECKS.flatMap((c, i) => {
    const next = ALL_CHECKS[i + 1];
    const out = [c];
    // Keep each dimension's checks together: append a dimension's additions after its last model 1 check.
    if (!next || next.dimension !== c.dimension) out.push(...(added.get(c.dimension) ?? []));
    return out;
  });
  return [...merged, ...(added.get('env') ?? []), ...(added.get('governance') ?? [])];
})();

const MODEL2_DIMENSIONS: DimensionInfo[] = [
  ...DIMENSIONS,
  { id: 'env', title: 'Environment' },
  { id: 'governance', title: 'Governance' },
];

export function modelChecks(model: ModelId): Check[] {
  return model === 2 ? MODEL2_CHECKS : ALL_CHECKS;
}

export function modelDimensions(model: ModelId): DimensionInfo[] {
  return model === 2 ? MODEL2_DIMENSIONS : DIMENSIONS;
}

/** Every check id any model can report, for config validation. */
export const ALL_MODEL_CHECK_IDS: ReadonlySet<string> = new Set(MODEL2_CHECKS.map((c) => c.id));

/** The model a report was scored with. Reports from before model 2 carry no field and are model 1. */
export function reportModel(report: { model?: number }): ModelId {
  return report.model === 2 ? 2 : 1;
}

export function modelLabel(model: ModelId): string {
  return model === 2 ? 'scoring model 2 (experimental)' : 'scoring model 1';
}

/** Throws when two reports were scored with different models: their points and levels are not comparable. */
export function assertSameModel(baseline: Pick<Report, 'model'>, current: Pick<Report, 'model'>): void {
  const a = reportModel(baseline);
  const b = reportModel(current);
  if (a !== b) {
    throw new Error(
      `the baseline was scored with model ${a} and this run uses model ${b}; ` +
        `scores from different models are not comparable. Re-run with --model ${a}, or save a new baseline with --model ${b}.`,
    );
  }
}
