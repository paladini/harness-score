import type { VerifyFinding, VerifyItem, VerifyPlan, VerifyResult } from './types.js';

const DOCS = 'https://paladini.github.io/harness-score/guide/metrics-and-codes#verify';

/** Fix text per finding id. Templates: the same on every run for every repository. */
const FIX: Record<string, string> = {
  'verify-command-failed':
    'Run the command yourself, read its output and fix what it reports. If it fails only here, check that the tool versions and environment match CI.',
  'verify-command-unavailable':
    'Install the project dependencies (for example npm ci) and the tools the command needs, then run harness-score --verify again.',
  'verify-command-timeout':
    'Make the command finish faster, or raise the limit with --verify-timeout. A command an agent cannot finish in a few minutes is a poor feedback sensor.',
  'verify-hook-failed':
    'Run the hook by hand with a sample event on stdin and fix the error it prints, then run harness-score --verify again.',
  'verify-hook-unavailable':
    'Fix the hook command: make the script exist at the path it names and be executable, and install the interpreter it needs.',
  'verify-hook-timeout':
    'Make the hook finish quickly: a hook that hangs blocks the agent on every tool call.',
  'verify-gate-blocks-everything':
    'Fix the gate hook so it exits 0 for a harmless call and blocks only what it targets (exit code 2, or a JSON deny decision).',
  'verify-gate-misses-risky-call':
    'Fix the gate hook so the risky command it mentions is really blocked: exit with code 2, or print a JSON decision that denies the call.',
  'verify-gate-untested':
    'Make the gate hook name what it blocks (for example the commands in a pattern list) so harness-score can test that it blocks them.',
  'verify-files-changed':
    'A test, lint or hook command wrote to the repository. Move generated files to an ignored directory so a check never modifies tracked or new files.',
};

function find(plan: VerifyPlan, id: string): VerifyItem | undefined {
  return plan.items.find((i) => i.id === id);
}

function fileOf(item: VerifyItem | undefined): string | undefined {
  return item?.source;
}

function make(
  id: string,
  severity: VerifyFinding['severity'],
  message: string,
  target?: string,
  file?: string,
): VerifyFinding {
  return {
    id,
    severity,
    message,
    fix: FIX[id]!,
    docsUrl: DOCS,
    ...(target && { target }),
    ...(file && { file }),
  };
}

/** Turn results into findings with stable ids, so a consumer can filter, count or convert them. */
export function buildFindings(
  plan: VerifyPlan,
  results: VerifyResult[],
  changedByRun: string[],
): VerifyFinding[] {
  const out: VerifyFinding[] = [];
  for (const r of results) {
    const item = find(plan, r.id);
    const kind = r.kind;
    const file = fileOf(item);
    if (r.status === 'fail') {
      if (kind === 'hook' && r.gate && !r.gate.allowsBenign) {
        out.push(make('verify-gate-blocks-everything', 'error', r.summary, r.id, file));
      } else if (kind === 'hook' && r.gate && r.gate.probes.some((p) => !p.blocked)) {
        out.push(make('verify-gate-misses-risky-call', 'error', r.summary, r.id, file));
      } else {
        out.push(make(`verify-${kind}-failed`, 'error', r.summary, r.id, file));
      }
    } else if (r.status === 'unavailable') {
      out.push(make(`verify-${kind}-unavailable`, 'warn', r.summary, r.id, file));
    } else if (r.status === 'timeout') {
      out.push(make(`verify-${kind}-timeout`, 'error', r.summary, r.id, file));
    } else if (r.gate?.unprobed) {
      out.push(make('verify-gate-untested', 'warn', r.summary, r.id, file));
    }
  }
  if (changedByRun.length > 0) {
    out.push(
      make(
        'verify-files-changed',
        'warn',
        `The run created or changed ${changedByRun.length} file(s) in the repository.`,
      ),
    );
  }
  return out;
}
