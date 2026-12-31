import type { ReportDiff } from '../diff.js';
import { toolDisplayName } from '../harness/registry.js';
import { describePolicy } from '../policy.js';
import { label, referenceOverview } from '../references/format.js';
import { checkIsScored } from '../score.js';
import type { CheckResult, ConflictReport, ReferenceReport, Report } from '../types.js';
import {
  formatEnforcement,
  formatIncompleteReason,
  reportScopeIsComplete,
  reportVerdict,
} from '../verdict.js';
import { renderVerifySection } from '../verify/render.js';
import { renderPackagesTerminal } from './packages.js';

const useColor = process.stdout.isTTY === true && process.env.NO_COLOR === undefined;

const paint = (code: string) => (text: string) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const bold = paint('1');
const dim = paint('2');
const red = paint('31');
const green = paint('32');
const yellow = paint('33');
const cyan = paint('36');

const MIDDOT = '\u00b7';
const ARROW = '\u2192';
const BLOCK = '\u2588';
const BLOCK_LIGHT = '\u2591';
const WARN = '\u26a0';
const CROSS = '\u2717';

const LEVEL_COLOR = [red, yellow, yellow, green, green];

function bar(percent: number, width = 20): string {
  const filled = Math.round((percent / 100) * width);
  return BLOCK.repeat(filled) + BLOCK_LIGHT.repeat(width - filled);
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

function renderDiffSection(diff: ReportDiff): string[] {
  const lines: string[] = [];
  lines.push(bold('  Compared to baseline:'));
  if (diff.maturityModelChanged) {
    lines.push(
      yellow(
        `  ${WARN} Baseline is from a different tool version or maturity model total ${MIDDOT} some deltas below may reflect that, not repository changes.`,
      ),
    );
  }
  if (diff.presetChanged) {
    lines.push(
      yellow(
        `  ${WARN} Baseline used a different extends/rules config ${MIDDOT} some deltas below may reflect that, not repository changes.`,
      ),
    );
  }
  if (diff.scanIncludePathsChanged) {
    lines.push(
      yellow(
        `  ${WARN} Baseline used different scan.includePaths or scan.exclude ${MIDDOT} score deltas may reflect visibility of additional repository paths.`,
      ),
    );
  }
  lines.push(
    `    Level: L${diff.level.before} ${MIDDOT} ${diff.level.beforeName} ${ARROW} ` +
      `L${diff.level.after} ${MIDDOT} ${diff.level.afterName} (${signed(diff.level.delta)})`,
  );
  lines.push(
    `    Score: ${diff.score.before.earned}/${diff.score.before.max} (${diff.score.before.percent}%) ${ARROW} ` +
      `${diff.score.after.earned}/${diff.score.after.max} (${diff.score.after.percent}%) ` +
      `(${signed(diff.score.deltaPercent)}pp)`,
  );
  for (const d of diff.dimensions) {
    if (d.delta === 0) continue;
    lines.push(`    ${d.title.padEnd(20)} ${d.before}% ${ARROW} ${d.after}% (${signed(d.delta)}pp)`);
  }
  const gained = diff.checksChanged.filter((c) => c.change === 'newly-passing');
  const lost = diff.checksChanged.filter((c) => c.change === 'newly-failing');
  const becameApplicable = diff.checksChanged.filter((c) => c.change === 'became-applicable');
  const becameNotApplicable = diff.checksChanged.filter((c) => c.change === 'became-not-applicable');
  if (gained.length > 0) {
    lines.push(`    ${green('Newly passing:')} ${gained.map((c) => c.id).join(', ')}`);
  }
  if (lost.length > 0) {
    lines.push(`    ${red('Newly failing:')} ${lost.map((c) => c.id).join(', ')}`);
  }
  if (becameApplicable.length > 0) {
    lines.push(`    ${dim('Now applicable:')} ${becameApplicable.map((c) => c.id).join(', ')}`);
  }
  if (becameNotApplicable.length > 0) {
    lines.push(`    ${dim('Now not applicable:')} ${becameNotApplicable.map((c) => c.id).join(', ')}`);
  }
  if (
    gained.length === 0 &&
    lost.length === 0 &&
    becameApplicable.length === 0 &&
    becameNotApplicable.length === 0 &&
    diff.dimensions.every((d) => d.delta === 0)
  ) {
    lines.push(dim('    No change.'));
  }
  lines.push('');
  return lines;
}

function effectiveDiffers(report: Report): boolean {
  return (
    reportVerdict(report, 'effective').status !== reportVerdict(report, 'maturity').status ||
    report.effective.level.index !== report.level.index ||
    report.effective.score.percent !== report.score.percent
  );
}

function hasEffectiveScope(report: Report): boolean {
  return report.scopes.effective.some((scope) => scope !== 'repo');
}

function renderIncompleteReasons(report: Report, scope: 'maturity' | 'effective'): string[] {
  return reportVerdict(report, scope).reasons.map(
    (reason) => `    ${yellow(WARN)} ${scope}: ${formatIncompleteReason(reason)}`,
  );
}

function notApplicableChecks(checks: CheckResult[]): CheckResult[] {
  return checks.filter((check) => check.applicable === false && check.severity !== 'off');
}

function formatScopes(scopes: string[]): string {
  return scopes.join(', ');
}

function renderConflictsSection(conflicts: ConflictReport): string[] {
  const lines = [bold('  Instruction conflicts') + dim(' (informational, not part of the score)')];
  lines.push(`  ${conflicts.summary.documentsCompared} always-on instruction file(s) compared`);
  if (conflicts.findings.length === 0) {
    lines.push(`   ${green('\u2713')} no contradictions found`);
  }
  for (const finding of conflicts.findings) {
    lines.push(`   ${red(CROSS)} ${bold(finding.subject)}: ${finding.message}`);
    for (const s of finding.sides) {
      lines.push(`       ${dim(MIDDOT)} ${s.file}:${s.line}:${s.column} ${dim(s.text)}`);
    }
  }
  lines.push('');
  return lines;
}

function renderReferencesSection(references: ReferenceReport): string[] {
  const overview = referenceOverview(references);
  const lines = [bold('  References') + dim(' (informational, not part of the score)')];
  lines.push(`  ${overview.documents}`);
  lines.push(`  ${overview.states}`);
  if (overview.incomplete) {
    lines.push(yellow(`  ${WARN} the scan was incomplete, so a missing target may not be a defect`));
  }
  if (overview.inconsistent.length > 0) {
    lines.push(bold('  Inconsistent:'));
    for (const item of overview.inconsistent) {
      lines.push(`   ${red(CROSS)} ${bold(item.location)} ${item.text} ${dim(`${ARROW} ${item.evidence}`)}`);
    }
    if (overview.hidden > 0) {
      lines.push(dim(`   ${MIDDOT} and ${overview.hidden} more (use --json for the full list)`));
    }
  }
  if (overview.other.length > 0) {
    lines.push(bold('  Other outcomes:'));
    for (const item of overview.other) {
      lines.push(`   ${dim(MIDDOT)} ${label(item.state)} / ${item.reason}: ${item.count}`);
    }
  }
  const npmScripts = references.npmScripts ?? [];
  if (npmScripts.length > 0) {
    lines.push(bold('  npm script mentions (root package.json only; working directory not checked):'));
    for (const item of npmScripts.slice(0, 10)) {
      const location = `${item.sourceArtifact}:${item.position.line}:${item.position.column}`;
      lines.push(
        `   ${dim(MIDDOT)} ${bold(location)} npm run ${item.script} ${dim(`${ARROW} ${item.evidence}`)}`,
      );
    }
    if (npmScripts.length > 10) {
      lines.push(dim(`   ${MIDDOT} and ${npmScripts.length - 10} more (use --json for the full list)`));
    }
  }
  if (overview.ambiguous.length > 0) {
    lines.push(bold('  Ambiguous (review; these may be examples):'));
    for (const item of overview.ambiguous) {
      lines.push(`   ${dim(MIDDOT)} ${bold(item.location)} ${item.text} ${dim(`${ARROW} ${item.evidence}`)}`);
    }
    if (overview.ambiguousHidden > 0) {
      lines.push(dim(`   ${MIDDOT} and ${overview.ambiguousHidden} more (use --json for the full list)`));
    }
  }
  const [heading, ...details] = overview.specifications;
  lines.push(`  ${bold(heading!)}`);
  for (const detail of details) lines.push(`   ${dim(MIDDOT)} ${detail}`);
  lines.push('');
  return lines;
}

/** Render a report and optional comparison for a terminal. */
export function renderTerminal(report: Report, diff?: ReportDiff | null): string {
  const lines: string[] = [];
  const levelPaint = LEVEL_COLOR[report.level.index] ?? red;
  const maturityComplete = reportScopeIsComplete(report, 'maturity');
  const effectiveComplete = reportScopeIsComplete(report, 'effective');
  const showEffective = hasEffectiveScope(report) || effectiveDiffers(report);
  lines.push('');
  lines.push(bold(`  harness-score v${report.tool.version}`) + dim(`  ${report.root}`));
  if (report.verification) {
    lines.push(dim('  Scoring model 2: levels and scores are not comparable with model 1.'));
  }
  lines.push('');
  if (!maturityComplete) {
    lines.push(
      yellow(
        `  ${WARN} Maturity scan incomplete ${MIDDOT} provisional maturity results are not authoritative.`,
      ),
    );
    lines.push(...renderIncompleteReasons(report, 'maturity'));
  }
  if (showEffective && !effectiveComplete) {
    lines.push(
      yellow(
        `  ${WARN} Effective scan incomplete ${MIDDOT} provisional effective results are not authoritative.`,
      ),
    );
    lines.push(...renderIncompleteReasons(report, 'effective'));
  }
  if (!maturityComplete || (showEffective && !effectiveComplete)) {
    lines.push('');
  }
  if (maturityComplete) {
    const cappedMarker = report.level.capped ? ` ${yellow('(capped)')}` : '';
    lines.push(
      `  ${bold('Maturity:')} ${levelPaint(bold(`L${report.level.index} ${MIDDOT} ${report.level.name}`))}${cappedMarker}` +
        `   ${bold('Score:')} ${report.score.earned}/${report.score.max} (${report.score.percent}%)` +
        dim(`   scopes: ${formatScopes(report.scopes.maturity)}`),
    );
  } else {
    lines.push(
      `  ${bold('Maturity:')} ${yellow(bold('unavailable - incomplete scan'))}` +
        `   ${bold('Provisional score:')} ${report.score.earned}/${report.score.max} (${report.score.percent}%)` +
        dim(`   scopes: ${formatScopes(report.scopes.maturity)}`),
    );
  }
  if (showEffective && effectiveComplete) {
    const effPaint = LEVEL_COLOR[report.effective.level.index] ?? red;
    lines.push(
      `  ${bold('Effective:')} ${effPaint(bold(`L${report.effective.level.index} ${MIDDOT} ${report.effective.level.name}`))}` +
        `   ${bold('Score:')} ${report.effective.score.earned}/${report.effective.score.max} (${report.effective.score.percent}%)` +
        dim(`   scopes: ${formatScopes(report.scopes.effective)}`),
    );
  } else if (showEffective) {
    lines.push(
      `  ${bold('Effective:')} ${yellow(bold('unavailable - incomplete scan'))}` +
        `   ${bold('Provisional score:')} ${report.effective.score.earned}/${report.effective.score.max} (${report.effective.score.percent}%)` +
        dim(`   scopes: ${formatScopes(report.scopes.effective)}`),
    );
  }
  if (report.verification && maturityComplete) {
    lines.push('');
    for (const q of report.verification.questions) {
      const answer =
        q.answer === 'yes' ? green('yes    ') : q.answer === 'no' ? red('no     ') : yellow('unknown');
      lines.push(`  ${answer} ${bold(q.title)}  ${dim(q.evidence)}`);
    }
    for (const alert of report.verification.alerts) {
      lines.push(red(`  ${WARN} ${alert.id} ${alert.title}: ${alert.evidence}`));
    }
    lines.push(dim('  The sections below are recommendations: they do not change the level.'));
  }
  if (report.gate === 'effective' && effectiveDiffers(report)) {
    lines.push(dim('  Gate: effective (--min-level uses the effective score)'));
  }
  const enforcement = formatEnforcement(report.enforcement);
  if (enforcement) lines.push(yellow(`  Minimum level: ${enforcement}`));
  const detected = report.detectedHarnesses ?? [];
  if (detected.length > 0) {
    lines.push(dim(`  Detected: ${detected.map(toolDisplayName).join(', ')}`));
    lines.push(
      dim(
        '  Based on recognized artifact paths; shared paths can match multiple tools. Active use is not verified.',
      ),
    );
  }
  if (report.preset.resolved.length > 0) {
    const extendsLabel = report.preset.extends.length > 0 ? report.preset.extends.join(', ') : 'local rules';
    const offIds = report.preset.resolved.filter((r) => r.severity === 'off').map((r) => r.id);
    const offText = offIds.length > 0 ? ` ${MIDDOT} ${offIds.join(', ')} ${ARROW} off` : '';
    const warnIds = report.preset.resolved.filter((r) => r.severity === 'warn').map((r) => r.id);
    const warnText =
      warnIds.length > 0 ? ` ${MIDDOT} ${warnIds.join(', ')} ${ARROW} warn (scored, advisory)` : '';
    lines.push(dim(`  Preset: ${extendsLabel}${offText}${warnText}`));
  }
  if (report.policy) {
    const { heading, lines: details } = describePolicy(report.policy);
    lines.push(report.policy.passed ? dim(`  ${heading}`) : red(`  ${heading}`));
    for (const detail of details) lines.push(dim(`    ${detail}`));
  }
  const includePaths = report.scan?.includePaths ?? [];
  if (includePaths.length > 0) lines.push(dim(`  Scan include paths: ${includePaths.join(', ')}`));
  if (report.scan?.exclude) {
    const { paths, changedChecks } = report.scan.exclude;
    lines.push(dim(`  Scan excluded paths: ${paths.join(', ')}`));
    lines.push(
      dim(
        changedChecks.length > 0
          ? `  Excluded paths changed: ${changedChecks.map((c) => `${c.id} (${c.without} ${ARROW} ${c.with})`).join(', ')}`
          : '  Excluded paths changed no check result.',
      ),
    );
  }
  lines.push('');
  if (diff) {
    lines.push(...renderDiffSection(diff));
  }
  if (!maturityComplete) lines.push(bold('  Provisional dimensions:'));
  for (const dimension of report.dimensions) {
    if (!dimension.applicable) {
      lines.push(`  ${dimension.title.padEnd(20)} ${dim('excluded by preset')}`);
      continue;
    }
    const pct = `${dimension.percent}%`.padStart(4);
    lines.push(
      `  ${dimension.title.padEnd(20)} ${bar(dimension.percent)} ${pct}  ${dim(`${dimension.earned}/${dimension.max} pts`)}`,
    );
  }
  lines.push('');

  const failed = report.checks.filter((c) => !c.passed && checkIsScored(c));
  const notApplicable = notApplicableChecks(report.checks);
  if (failed.length === 0) {
    lines.push(
      maturityComplete
        ? green(`  All checks passed ${MIDDOT} this repository is fully harnessed.`)
        : yellow(`  All provisional checks passed ${MIDDOT} completeness is required before a verdict.`),
    );
  } else {
    lines.push(bold(`  ${maturityComplete ? '' : 'Provisional '}Improvements (${failed.length}):`));
    for (const check of failed) {
      const advisory = check.severity === 'warn' ? ` ${yellow('warn')}` : '';
      lines.push(
        `   ${red(CROSS)} ${bold(check.id)} ${check.title} ${dim(`(+${check.points} pts)`)}${advisory}`,
      );
      lines.push(`     ${check.remediation}`);
      lines.push(`     ${dim(check.evidence)}`);
      lines.push(`     ${cyan(check.docsUrl)}`);
    }
  }
  if (notApplicable.length > 0) {
    lines.push('');
    lines.push(dim(`  Not applicable (${notApplicable.length}):`));
    for (const check of notApplicable) {
      lines.push(`   ${dim(MIDDOT)} ${bold(check.id)} ${check.title}`);
      lines.push(`     ${dim(check.evidence)}`);
    }
  }
  const warningKeys = new Set<string>();
  const warnings = report.checks.flatMap((check) =>
    (check.warnings ?? [])
      .filter((warning) => {
        const key = `${warning.code}\0${warning.source ?? ''}\0${warning.message}`;
        if (warningKeys.has(key)) return false;
        warningKeys.add(key);
        return true;
      })
      .map((warning) => ({ checkId: check.id, ...warning })),
  );
  if (warnings.length > 0) {
    lines.push('');
    lines.push(yellow(bold(`  Warnings (${warnings.length}):`)));
    for (const warning of warnings) {
      const source = warning.source ? ` ${dim(`[${warning.source}]`)}` : '';
      lines.push(`   ${yellow(WARN)} ${bold(warning.checkId)} ${warning.code}: ${warning.message}${source}`);
    }
  }
  lines.push('');
  if (maturityComplete && report.level.nextLevelGaps.length > 0) {
    lines.push(`  ${bold(`To reach L${report.level.index + 1}:`)} ${report.level.nextLevelGaps.join('; ')}`);
    if (report.level.capped && report.level.capReason) {
      lines.push(yellow(`  ${WARN} ${report.level.capReason}`));
    }
    lines.push('');
  }
  if (report.references) lines.push(...renderReferencesSection(report.references));
  if (report.conflicts) lines.push(...renderConflictsSection(report.conflicts));
  if (report.verify) lines.push(...renderVerifySection(report.verify));
  if (report.packages) lines.push(...renderPackagesTerminal(report.packages));
  return lines.join('\n');
}
