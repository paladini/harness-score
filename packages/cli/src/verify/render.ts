import { safeLines, safeText } from './sanitize.js';
import type { VerifyItem, VerifyPlan, VerifyReport, VerifyResult } from './types.js';

function describe(item: VerifyItem): string {
  if (item.kind === 'command') {
    return `${item.role.padEnd(9)} ${safeText(item.display)}   (${safeText(item.source)})`;
  }
  const line = [item.command, ...(item.args ?? [])].join(' ');
  const matcher = item.matcher ? ` [${safeText(item.matcher, 60)}]` : '';
  return `hook      ${safeText(item.event, 60)}${matcher}: ${safeText(line)}   (${safeText(item.source)}${item.gate ? ', gate' : ''})`;
}

/** What `--verify` is about to execute. Printed before anything runs, and in refusals. */
export function renderVerifyPlan(plan: VerifyPlan, timeoutSeconds: number): string {
  const lines = ['harness-score --verify will EXECUTE the following code from this repository:', ''];
  for (const item of plan.items) {
    lines.push(`  ${describe(item)}`);
    for (const d of item.details) lines.push(`      runs: ${safeText(d, 200)}`);
  }
  if (plan.items.length === 0) lines.push('  (nothing to run: no test, lint, type or hook command detected)');
  if (plan.skipped.length > 0) {
    lines.push('', 'Not verified in this version:');
    for (const s of plan.skipped) lines.push(`  ${safeText(s.source)}: ${safeText(s.reason)}`);
  }
  lines.push(
    '',
    `Each process is stopped after ${timeoutSeconds}s and runs with a reduced environment: variables that hold tokens or credentials are withheld.`,
    'It is NOT sandboxed: files in your home directory (~/.npmrc, ~/.aws, ~/.ssh…) stay readable by that code. Use --verify only on repositories you trust.',
    'Gate hooks receive sample events that merely describe risky commands; those commands are never run by harness-score.',
  );
  return lines.join('\n');
}

const MARK: Record<VerifyResult['status'], string> = { pass: '✓', fail: '✗', unavailable: '?', timeout: '⏱' };

function label(plan: VerifyPlan, result: VerifyResult): string {
  const item = plan.items.find((i) => i.id === result.id);
  return item ? describe(item).replace(/\s{2,}\(.*$/, '') : safeText(result.id);
}

function changed(report: VerifyReport): string {
  const shown = report.changedByRun.slice(0, 5).map((p) => safeText(p, 80));
  const more = report.changedByRun.length > 5 ? `, +${report.changedByRun.length - 5} more` : '';
  return `${shown.join(', ')}${more}`;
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
    lines.push(`   ${MARK[r.status]} ${label(report.plan, r)}`, `       ${safeText(r.summary, 240)}`);
    const tail = report.experimental.outputTail[r.id];
    if (tail) for (const l of safeLines(tail)) lines.push(`       | ${l}`);
  }
  if (report.changedByRun.length > 0) {
    lines.push(
      `   ! the run changed ${report.changedByRun.length} file(s) in the repository: ${changed(report)}`,
    );
  }
  lines.push('');
  return lines;
}

/** Markdown-safe: backticks would end a code span early. */
const md = (value: string) => safeText(value).replace(/`/g, "'");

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
  for (const r of report.results) {
    lines.push(`- ${MARK[r.status]} \`${md(label(report.plan, r))}\`: ${md(r.summary)}`);
  }
  if (report.changedByRun.length > 0) {
    lines.push(
      '',
      `⚠ The run changed ${report.changedByRun.length} file(s): ${changed(report).replace(/`/g, "'")}.`,
    );
  }
  return lines;
}
