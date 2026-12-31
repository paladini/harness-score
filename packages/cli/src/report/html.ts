import type { ReportDiff } from '../diff.js';
import { toolDisplayName } from '../harness/registry.js';
import { checkIsScored } from '../score.js';
import type { CheckResult, Report } from '../types.js';
import {
  formatEnforcement,
  formatIncompleteReason,
  reportScopeIsComplete,
  reportVerdict,
} from '../verdict.js';
import { CSS, esc, signed } from './team-html.js';

/** The extra rules of the single-repository page, on top of the shared stylesheet. */
const EXTRA_CSS = `
.meter{height:10px;border-radius:5px;background:var(--line);min-width:140px;overflow:hidden}.meter i{display:block;height:100%;background:var(--accent)}
details{margin:8px 0}summary{cursor:pointer;color:var(--accent)}.warn{border-left:3px solid var(--bad)}code{word-break:break-word}
`;

const pct = (n: number) => `${n}%`;

function snapshotOf(report: Report) {
  return report.gate === 'effective'
    ? { level: report.effective.level, score: report.effective.score }
    : { level: report.level, score: report.score };
}

function status(check: CheckResult): { text: string; cls: string } {
  if (check.severity === 'off') return { text: 'off', cls: 'mute' };
  if (check.applicable === false) return { text: 'n/a', cls: 'mute' };
  return check.passed ? { text: 'pass', cls: 'good' } : { text: 'fail', cls: 'bad' };
}

function diffHtml(diff: ReportDiff): string[] {
  const out: string[] = ['<h2>Compared to the baseline</h2>'];
  if (diff.maturityModelChanged) {
    out.push(
      '<div class="note">The baseline comes from a different tool version or scoring model, so part of the movement may come from the model, not from the repository.</div>',
    );
  }
  if (diff.presetChanged) {
    out.push(
      '<div class="note">The baseline used a different <code>extends</code>/<code>rules</code> configuration.</div>',
    );
  }
  if (diff.scanIncludePathsChanged) {
    out.push(
      '<div class="note">The baseline used different <code>scan.includePaths</code> or <code>scan.exclude</code>.</div>',
    );
  }
  const cls = diff.level.delta > 0 ? 'good' : diff.level.delta < 0 ? 'bad' : 'mute';
  out.push(
    `<p><b>Level</b> L${diff.level.before} ${esc(diff.level.beforeName)} → L${diff.level.after} ${esc(diff.level.afterName)} <span class="${cls}">(${signed(diff.level.delta)})</span><br>` +
      `<b>Score</b> ${diff.score.before.percent}% → ${diff.score.after.percent}% <span class="${diff.score.deltaPercent < 0 ? 'bad' : 'good'}">(${signed(diff.score.deltaPercent)} points)</span></p>`,
  );
  const moved = diff.dimensions.filter((d) => d.delta !== 0);
  if (moved.length > 0) {
    out.push('<table><tr><th>Dimension</th><th>Before</th><th>After</th><th>Change</th></tr>');
    for (const d of moved) {
      out.push(
        `<tr><td>${esc(d.title)}</td><td>${pct(d.before)}</td><td>${pct(d.after)}</td><td class="${d.delta < 0 ? 'bad' : 'good'}">${signed(d.delta)}</td></tr>`,
      );
    }
    out.push('</table>');
  }
  const list = (label: string, change: string, cls: string) => {
    const ids = diff.checksChanged.filter((c) => c.change === change).map((c) => c.id);
    if (ids.length > 0) out.push(`<p><b class="${cls}">${label}:</b> ${esc(ids.join(', '))}</p>`);
  };
  list('Newly failing', 'newly-failing', 'bad');
  list('Newly passing', 'newly-passing', 'good');
  list('Now applicable', 'became-applicable', 'mute');
  list('Now not applicable', 'became-not-applicable', 'mute');
  if (moved.length === 0 && diff.checksChanged.length === 0)
    out.push('<p class="mute">No change since the baseline.</p>');
  return out;
}

/**
 * Render one repository's report as a single self-contained HTML page: no scripts, no external
 * requests, so it can be emailed, attached to a ticket or opened offline. Every value from the
 * report is escaped.
 */
export function renderHtml(report: Report, diff: ReportDiff | null = null): string {
  const maturityComplete = reportScopeIsComplete(report, 'maturity');
  const effectiveComplete = reportScopeIsComplete(report, 'effective');
  const gated = snapshotOf(report);
  const gatedComplete = report.gate === 'effective' ? effectiveComplete : maturityComplete;
  const out: string[] = [];
  out.push(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Harness Score report</title><style>${CSS}${EXTRA_CSS}</style></head><body><main>`,
  );
  out.push(
    `<h1>Harness Score report</h1><p class="sub">harness-score ${esc(report.tool.version)} · gate: ${esc(report.gate)}</p>`,
  );

  out.push('<div class="cards">');
  out.push(
    `<div class="card"><b>${gatedComplete ? `L${gated.level.index}` : 'n/a'}</b><span>${gatedComplete ? esc(gated.level.name) : 'incomplete scan'}</span></div>`,
  );
  out.push(
    `<div class="card"><b>${gated.score.percent}%</b><span>${gatedComplete ? '' : 'provisional '}score (${gated.score.earned}/${gated.score.max} points)</span></div>`,
  );
  const detected = report.detectedHarnesses ?? [];
  out.push(`<div class="card"><b>${detected.length}</b><span>AI tools detected</span></div>`);
  out.push('</div>');

  if (!maturityComplete || !effectiveComplete) {
    for (const scope of ['maturity', 'effective'] as const) {
      if (reportScopeIsComplete(report, scope)) continue;
      if (
        scope === 'effective' &&
        report.gate === 'maturity' &&
        report.scopes.effective.every((s) => s === 'repo')
      )
        continue;
      const reasons = reportVerdict(report, scope).reasons.map(
        (r) => `<li>${esc(formatIncompleteReason(r))}</li>`,
      );
      out.push(
        `<div class="note warn">The ${scope} scan is incomplete, so these results are provisional and not authoritative.${reasons.length > 0 ? `<ul>${reasons.join('')}</ul>` : ''}</div>`,
      );
    }
  }
  const enforcement = formatEnforcement(report.enforcement);
  if (enforcement) out.push(`<p class="mute">Minimum level: ${esc(enforcement)}</p>`);
  if (detected.length > 0) {
    out.push(
      `<p class="mute">Detected: ${esc(detected.map((id) => toolDisplayName(id)).join(', '))}. Based on recognized file paths; active use is not verified.</p>`,
    );
  }

  if (report.verification && gatedComplete) {
    const items = report.verification.questions.map(
      (q) => `<li><b>${q.answer}</b> · ${esc(q.title)}: ${esc(q.evidence)}</li>`,
    );
    const alerts = report.verification.alerts.map(
      (a) => `<div class="note warn">${esc(a.id)}: ${esc(a.title)}</div>`,
    );
    out.push(
      `<h2>Scoring model 2</h2><ul>${items.join('')}</ul>${alerts.join('')}<p class="mute">The sections below are recommendations: they do not change the level. Levels are not comparable with model 1.</p>`,
    );
  }
  const gaps = gated.level.nextLevelGaps;
  if (gatedComplete && gaps.length > 0) {
    out.push(
      `<h2>To reach L${gated.level.index + 1}</h2><ul>${gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`,
    );
  }

  if (diff) out.push(...diffHtml(diff));

  out.push('<h2>Dimensions</h2><table><tr><th>Dimension</th><th>Score</th><th></th></tr>');
  for (const d of report.dimensions) {
    out.push(
      d.applicable
        ? `<tr><td>${esc(d.title)}</td><td>${d.earned}/${d.max} (${pct(d.percent)})</td><td><div class="meter"><i style="width:${d.percent}%"></i></div></td></tr>`
        : `<tr><td>${esc(d.title)}</td><td class="mute" colspan="2">not applicable (excluded by configuration)</td></tr>`,
    );
  }
  out.push('</table>');

  const failing = report.checks
    .filter((c) => checkIsScored(c) && !c.passed)
    .sort((a, b) => b.points - a.points || (a.id < b.id ? -1 : 1));
  out.push(`<h2>What to fix first</h2>`);
  if (failing.length === 0) out.push('<p class="good">Every scored check passes.</p>');
  else {
    out.push('<table><tr><th>Check</th><th>Points</th><th>How to fix</th></tr>');
    for (const c of failing) {
      out.push(
        `<tr><td><b>${esc(c.id)}</b> ${esc(c.title)}<div class="mute">${esc(c.evidence)}</div></td><td>${c.points}</td><td>${esc(c.remediation)}</td></tr>`,
      );
    }
    out.push('</table>');
  }

  out.push(
    `<details><summary>All ${report.checks.length} checks</summary><table><tr><th>Status</th><th>Check</th><th>Points</th><th>Evidence</th></tr>`,
  );
  for (const c of report.checks) {
    const st = status(c);
    out.push(
      `<tr><td class="${st.cls}">${st.text}</td><td><b>${esc(c.id)}</b> ${esc(c.title)}</td><td>${c.earned}/${c.points}</td><td>${esc(c.evidence)}</td></tr>`,
    );
  }
  out.push('</table></details>');

  if (report.conflicts && report.conflicts.findings.length > 0) {
    out.push('<h2>Instruction conflicts</h2><p class="mute">Informational; not part of the score.</p><ul>');
    for (const f of report.conflicts.findings) {
      out.push(
        `<li><b>${esc(f.subject)}:</b> ${esc(f.message)}<ul>${f.sides.map((s) => `<li><code>${esc(s.file)}:${s.line}</code> ${esc(s.value)}</li>`).join('')}</ul></li>`,
      );
    }
    out.push('</ul>');
  }

  out.push(
    '<footer>Generated locally by harness-score: filesystem reads only, no network, no AI. This page has no scripts and loads nothing from the internet.</footer></main></body></html>',
  );
  return `${out.join('\n')}\n`;
}
