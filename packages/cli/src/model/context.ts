import { buildConflictReport } from '../conflicts/detect.js';
import { buildReferenceReport } from '../references/report.js';
import type { Check } from '../types.js';

/**
 * Scoring model 2: CTX-09 and CTX-10 score what `--references` and `--conflicts` already report.
 * Both are read with the same detectors; the model only decides whether the result passes.
 */

/** Share of checkable references that must resolve for CTX-09 to pass. */
export const CTX09_MIN_RESOLVED = 0.9;

export const contextModel2Checks: Check[] = [
  {
    id: 'CTX-09',
    dimension: 'context',
    title: 'References in context files resolve',
    points: 3,
    remediation:
      'Fix or remove the paths and anchors in AGENTS.md, rules and skills that point at files that do not exist.',
    run(ctx) {
      const report = buildReferenceReport(ctx);
      const { consistent, inconsistent } = report.summary.byState;
      const checkable = consistent + inconsistent;
      if (checkable === 0) return { passed: true, applicable: false, evidence: 'No checkable references.' };
      const ratio = consistent / checkable;
      const first = report.occurrences.find((o) => o.state === 'inconsistent');
      return ratio >= CTX09_MIN_RESOLVED
        ? { passed: true, evidence: `${consistent} of ${checkable} references resolve.` }
        : {
            passed: false,
            evidence:
              `${consistent} of ${checkable} references resolve (need ${Math.round(CTX09_MIN_RESOLVED * 100)}%)` +
              (first
                ? `; first dead one: ${first.rawText} in ${first.sourceArtifact}:${first.position.line}`
                : '.'),
          };
    },
  },
  {
    id: 'CTX-10',
    dimension: 'context',
    title: 'Always-on instruction files do not contradict each other',
    points: 2,
    remediation:
      'Make AGENTS.md, CLAUDE.md and other always-on files agree on package manager, runtime and commands.',
    run(ctx) {
      const report = buildConflictReport(ctx);
      if (report.summary.documentsCompared < 2) {
        return { passed: true, applicable: false, evidence: 'Fewer than two always-on instruction files.' };
      }
      const n = report.summary.conflicts;
      return n === 0
        ? {
            passed: true,
            evidence: `${report.summary.documentsCompared} instruction files compared, no contradiction.`,
          }
        : { passed: false, evidence: `${n} contradiction(s): ${report.findings[0]!.message}` };
    },
  },
];
