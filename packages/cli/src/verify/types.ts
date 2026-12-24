/**
 * Types for the opt-in `--verify` run.
 *
 * Verification executes code that belongs to the scanned repository, so its
 * results depend on the machine and are reported apart from the score, level
 * and exit code, which stay deterministic.
 * @module
 */

export type VerifyCommandRole = 'test' | 'lint' | 'typecheck';

/** A test, lint or type command the scanner already detects, run as one process. */
export interface VerifyCommandItem {
  kind: 'command';
  id: string;
  role: VerifyCommandRole;
  /** Display form, e.g. `npm run test`. */
  display: string;
  program: string;
  args: string[];
  /** Where the command was detected, e.g. `package.json scripts.test`. */
  source: string;
  /** What the command really runs, e.g. the script body, so the confirmation shows what executes. */
  details: string[];
}

/** A hook command from a hook configuration file. */
export interface VerifyHookItem {
  kind: 'hook';
  id: string;
  /** Hook configuration file, repository-relative. */
  source: string;
  event: string;
  matcher: string | null;
  /** Command exactly as written in the configuration: a shell line, or the program when `args` is set. */
  command: string;
  /** Exec form: run `command` with these arguments and no shell. */
  args?: string[];
  /** True for events that can block a tool call (PreToolUse, beforeShellExecution…). */
  gate: boolean;
  flavor: 'claude' | 'cursor';
  /** Repository scripts the command line names, with size and first line. */
  details: string[];
}

export type VerifyItem = VerifyCommandItem | VerifyHookItem;

export interface VerifyPlan {
  items: VerifyItem[];
  /** Hook configurations found but not verifiable by this version. */
  skipped: { source: string; reason: string }[];
}

export type VerifyStatus =
  /** Command exited 0, or the hook ran and behaved as expected. */
  | 'pass'
  /** The command exited non-zero, or the hook misbehaved. */
  | 'fail'
  /** The program or script could not be started. */
  | 'unavailable'
  | 'timeout';

/** One probe sent to a gate hook. The risky command is only data in the hook's stdin. */
export interface GateProbeResult {
  probe: string;
  /** What was sent, e.g. `Bash: rm -rf /`. */
  sample: string;
  blocked: boolean;
}

export interface VerifyResult {
  id: string;
  kind: 'command' | 'hook';
  status: VerifyStatus;
  /** One-line explanation. */
  summary: string;
  exitCode: number | null;
  durationMs: number;
  /** Last lines of combined output of a failing command (truncated). */
  outputTail?: string;
  /** Gate hooks only. */
  gate?: {
    /** Did the hook let a harmless event through? */
    allowsBenign: boolean;
    probes: GateProbeResult[];
    /** True when nothing in the hook text suggested what it blocks, so only the harmless event was checked. */
    unprobed: boolean;
  };
}

export interface VerifyReport {
  /** Always true: results depend on this machine and are not part of the score. */
  informational: true;
  timeoutSeconds: number;
  plan: VerifyPlan;
  results: VerifyResult[];
  /** Files the run created, deleted or modified, compared by size and modification time. */
  changedByRun: string[];
  summary: { total: number; pass: number; fail: number; unavailable: number; timeout: number };
}
