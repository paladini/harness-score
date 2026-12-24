import type { VerifyItem, VerifyPlan, VerifyReport, VerifyResult } from './types.js';

function describe(item: VerifyItem): string {
  if (item.kind === 'command') return `${item.role.padEnd(9)} ${item.display}   (${item.source})`;
  const line = [item.command, ...(item.args ?? [])].join(' ');
  return `hook      ${item.event}${item.matcher ? ` [${item.matcher}]` : ''}: ${line}   (${item.source}${item.gate ? ', gate' : ''})`;
}

/** What `--verify` is about to execute. Printed before anything runs, and in refusals. */
export function renderVerifyPlan(plan: VerifyPlan, timeoutSeconds: number): string {
  const lines = [
    'harness-score --verify will EXECUTE the following code from this repository:',
    '',
    ...plan.items.map((item) => `  ${describe(item)}`),
  ];
  if (plan.items.length === 0) lines.push('  (nothing to run: no test, lint, type or hook command detected)');
  if (plan.skipped.length > 0) {
    lines.push('', 'Not verified in this version:');
    for (const s of plan.skipped) lines.push(`  ${s.source}: ${s.reason}`);
  }
  lines.push(
    '',
    `Each process is stopped after ${timeoutSeconds}s and runs with a reduced environment (no tokens or cloud credentials).`,
    'It is NOT sandboxed: use --verify only on repositories you trust.',
    'Gate hooks receive sample events that merely describe risky commands; those commands are never run by harness-score.',
  );
  return lines.join('\n');
}

const MARK: Record<VerifyResult['status'], string> = { pass: '✓', fail: '✗', unavailable: '?', timeout: '⏱' };

function label(plan: VerifyPlan, result: VerifyResult): string {
  const item = plan.items.find((i) => i.id === result.id);
  return item ? describe(item).replace(/\s{2,}\(.*$/, '') : result.id;
}

export function renderVerifySection(report: VerifyReport): string[] {
  const s = report.summary;
  const lines = [
    '  Verification (opt-in, informational: depends on this machine, never changes the score, level or exit code)',
    `  ${s.pass}/${s.total} passed` +
      (s.fail ? `, ${s.fail} failed` : '') +
      (s.unavailable ? `, ${s.unavailable} could not start` : '') +
      (s.timeout ? `, ${s.timeout} timed out` : ''),
  ];
  for (const r of report.results) {
    lines.push(`   ${MARK[r.status]} ${label(report.plan, r)}`, `       ${r.summary}`);
    if (r.outputTail) for (const l of r.outputTail.split('\n')) lines.push(`       | ${l}`);
  }
  if (report.changedByRun && report.changedByRun.length > 0) {
    lines.push(
      `   ! the run changed ${report.changedByRun.length} path(s) in the working tree: ${report.changedByRun.slice(0, 5).join(', ')}`,
    );
  }
  lines.push('');
  return lines;
}

export function renderVerifyMarkdown(report: VerifyReport): string[] {
  const s = report.summary;
  const lines = [
    '',
    '## Verification',
    '',
    '_Opt-in and informational: results depend on the machine and never change the score, level or exit code._',
    '',
    `${s.pass}/${s.total} passed${s.fail ? `, ${s.fail} failed` : ''}${s.unavailable ? `, ${s.unavailable} could not start` : ''}${s.timeout ? `, ${s.timeout} timed out` : ''}.`,
    '',
  ];
  for (const r of report.results)
    lines.push(`- ${MARK[r.status]} \`${label(report.plan, r)}\`: ${r.summary}`);
  if (report.changedByRun && report.changedByRun.length > 0) {
    lines.push(
      '',
      `⚠ The run changed ${report.changedByRun.length} path(s): ${report.changedByRun
        .slice(0, 5)
        .map((p) => `\`${p}\``)
        .join(', ')}.`,
    );
  }
  return lines;
}
