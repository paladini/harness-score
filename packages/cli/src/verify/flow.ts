import * as fs from 'node:fs';
import { createScanContext } from '../scan.js';
import { buildVerifyPlan } from './plan.js';
import { renderVerifyPlan } from './render.js';
import { DEFAULT_TIMEOUT_SECONDS, runVerify } from './run.js';
import type { VerifyReport } from './types.js';

export interface VerifyFlowOptions {
  root: string;
  /** `--yes`: run without asking. */
  yes: boolean;
  timeoutSeconds: number | null;
}

export type VerifyFlowResult = { ok: true; report: VerifyReport } | { ok: false; message: string };

function askYesNo(question: string): boolean {
  process.stderr.write(question);
  const buf = Buffer.alloc(64);
  try {
    const n = fs.readSync(0, buf, 0, buf.length, null);
    return /^\s*y(es)?\s*$/i.test(buf.subarray(0, n).toString('utf8'));
  } catch {
    return false;
  }
}

/**
 * List what would run, get a clear confirmation, then run it. Without `--yes` the answer must come from
 * an interactive terminal; otherwise nothing runs.
 */
export function verifyFlow(options: VerifyFlowOptions): VerifyFlowResult {
  const timeoutSeconds = options.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
  const ctx = createScanContext(options.root);
  const plan = buildVerifyPlan(ctx);
  process.stderr.write(`${renderVerifyPlan(plan, timeoutSeconds)}\n\n`);
  // Nothing to execute means nothing to confirm.
  if (!options.yes && plan.items.length > 0) {
    const interactive = process.stdin.isTTY === true && process.stderr.isTTY === true;
    if (!interactive) {
      return {
        ok: false,
        message:
          '--verify runs repository code and needs confirmation: re-run with --yes, or from an interactive terminal.',
      };
    }
    if (!askYesNo('Run these now? [y/N] '))
      return { ok: false, message: '--verify cancelled; nothing was run.' };
  }
  return { ok: true, report: runVerify(ctx, plan, { timeoutSeconds }) };
}
