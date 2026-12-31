import { toolDisplayName } from '../harness/registry.js';
import { coverageWarning, type TeamCoverage, type TeamReport } from '../team.js';
import type { TeamDiff } from '../team-diff.js';
import { renderPackagesHtml } from './packages-html.js';

/** One saved run, for the trend chart. */
export interface TrendPoint {
  date: string;
  team: TeamReport;
}

/** Escape text for HTML (shared with the single-repository report). */
export const esc = (value: string | number): string =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);

/** Stylesheet shared by the team and single-repository reports. */
export const CSS = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1c2128;--mute:#5b6572;--line:#d8dee4;--card:#f6f8fa;--good:#1a7f37;--bad:#cf222e;--accent:#0969da}
@media(prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--mute:#8b949e;--line:#30363d;--card:#161b22;--good:#3fb950;--bad:#f85149;--accent:#58a6ff}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:980px;margin:0 auto;padding:32px 20px 64px}h1{margin:0 0 4px;font-size:26px}h2{margin:36px 0 12px;font-size:18px}
.sub{color:var(--mute);margin:0 0 24px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:14px}.card b{display:block;font-size:26px}.card span{color:var(--mute);font-size:13px}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--mute);font-weight:600;font-size:13px}
.good{color:var(--good)}.bad{color:var(--bad)}.mute{color:var(--mute)}.bar{display:flex;height:10px;border-radius:5px;overflow:hidden;background:var(--line);min-width:120px}
.bar i{display:block;height:100%}.l0{background:#8b949e}.l1{background:#d29922}.l2{background:#bf8700}.l3{background:#2da44e}.l4{background:#1a7f37}
svg{max-width:100%;height:auto}.note{border-left:3px solid var(--accent);padding:6px 12px;background:var(--card);margin:12px 0}code{font-family:ui-monospace,monospace;font-size:13px}
footer{margin-top:48px;color:var(--mute);font-size:13px}
`;

function levelBar(levels: number[]): string {
  const total = levels.reduce((a, b) => a + b, 0);
  if (total === 0) return '<div class="bar"></div>';
  const parts = levels.map((n, i) =>
    n === 0 ? '' : `<i class="l${i}" style="width:${(n / total) * 100}%" title="L${i}: ${n}"></i>`,
  );
  return `<div class="bar">${parts.join('')}</div>`;
}

function trendSvg(points: TrendPoint[]): string {
  const data = points
    .map((p) => ({ date: p.date, value: p.team.summary.averagePercent }))
    .filter((p): p is { date: string; value: number } => p.value !== null);
  if (data.length < 2)
    return '<p class="mute">Not enough history yet: save a snapshot with <code>--history</code> on each run to see the trend.</p>';
  const w = 720;
  const h = 200;
  const pad = 36;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (data.length - 1);
  const y = (v: number) => h - pad - (v / 100) * (h - pad * 2);
  const line = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`)
    .join(' ');
  const dots = data
    .map(
      (d, i) =>
        `<circle cx="${x(i).toFixed(1)}" cy="${y(d.value).toFixed(1)}" r="4" fill="var(--accent)"><title>${esc(d.date)}: ${d.value}%</title></circle>`,
    )
    .join('');
  const grid = [0, 50, 100]
    .map(
      (v) =>
        `<line x1="${pad}" x2="${w - pad}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="4" y="${y(v) + 4}" fill="var(--mute)" font-size="11">${v}%</text>`,
    )
    .join('');
  const first = data[0]!;
  const last = data[data.length - 1]!;
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Average score over time">${grid}<path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2"/>${dots}<text x="${pad}" y="${h - 8}" fill="var(--mute)" font-size="11">${esc(first.date)}</text><text x="${w - pad}" y="${h - 8}" fill="var(--mute)" font-size="11" text-anchor="end">${esc(last.date)}</text></svg>`;
}

/** Render a team report as one self-contained HTML page: no scripts, no external requests, safe to email or archive. */
export function renderTeamHtml(
  team: TeamReport,
  diff: TeamDiff | null = null,
  history: TrendPoint[] = [],
  coverage: TeamCoverage | null = null,
): string {
  const s = team.summary;
  const out: string[] = [];
  out.push(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Harness Score: team report</title><style>${CSS}</style></head><body><main>`,
  );
  out.push(
    `<h1>Harness Score: team report</h1><p class="sub">${s.repoCount} repositories · gate: ${esc(team.gate)} · harness-score ${esc(team.tool.version)}${team.model === 2 ? ' · scoring model 2 (experimental)' : ''}</p>`,
  );
  const warning = coverageWarning(coverage);
  if (warning) {
    out.push(`<p class="sub" style="color:#b45309;font-weight:600">${esc(warning)}</p>`);
  }
  out.push('<div class="cards">');
  out.push(
    `<div class="card"><b>${s.averagePercent === null ? '-' : `${s.averagePercent}%`}</b><span>average score${diff?.summary.averageDelta ? ` (${signed(diff.summary.averageDelta)} since baseline)` : ''}</span></div>`,
  );
  out.push(
    `<div class="card"><b>${s.lowestLevel === null ? '-' : `L${s.lowestLevel}`}</b><span>lowest level</span></div>`,
  );
  out.push(
    `<div class="card"><b>${s.completeCount}/${s.repoCount}</b><span>repositories scanned completely</span></div>`,
  );
  if (diff) {
    out.push(
      `<div class="card"><b class="${diff.summary.regressed > 0 ? 'bad' : 'good'}">${diff.summary.regressed}</b><span>regressed since baseline</span></div>`,
    );
    out.push(
      `<div class="card"><b class="good">${diff.summary.improved}</b><span>improved since baseline</span></div>`,
    );
  }
  out.push('</div>');
  out.push(
    `<h2>Level spread</h2>${levelBar(s.levels)}<p class="mute">${s.levels.map((n, i) => `L${i}: ${n}`).join(' · ')}</p>`,
  );

  if (history.length > 0) out.push(`<h2>Average score over time</h2>${trendSvg(history)}`);

  if (diff) {
    out.push('<h2>Since the baseline</h2>');
    if (diff.maturityModelChanged) {
      out.push(
        `<div class="note">The scoring model changed (${esc(diff.baselineTool)} → ${esc(diff.currentTool)}), so part of the movement may come from new or changed checks, not from your repositories.</div>`,
      );
    }
    const moved = diff.repos.filter((r) => r.change === 'regressed' || r.change === 'improved');
    if (moved.length > 0) {
      out.push(
        '<table><tr><th>Repository</th><th>Change</th><th>Level</th><th>Now failing</th><th>Fixed</th></tr>',
      );
      for (const r of [...moved].sort((a, b) =>
        a.change === b.change ? 0 : a.change === 'regressed' ? -1 : 1,
      )) {
        const cls = r.change === 'regressed' ? 'bad' : 'good';
        out.push(
          `<tr><td>${esc(r.name)}</td><td class="${cls}">${r.change} (${signed(r.deltaPercent)} pts)</td><td>L${r.before?.level} → L${r.after?.level}</td><td>${esc(r.broke.join(', ') || '-')}</td><td>${esc(r.fixed.join(', ') || '-')}</td></tr>`,
        );
      }
      out.push('</table>');
    } else out.push('<p class="mute">No repository moved.</p>');
    const added = diff.repos.filter((r) => r.change === 'new').map((r) => r.name);
    const removed = diff.repos.filter((r) => r.change === 'removed').map((r) => r.name);
    if (added.length > 0) out.push(`<p class="mute">New: ${esc(added.join(', '))}</p>`);
    if (removed.length > 0) out.push(`<p class="mute">Removed: ${esc(removed.join(', '))}</p>`);
  }

  if (team.groups && team.groups.length > 0) {
    out.push(
      '<h2>Teams</h2><table><tr><th>Team</th><th>Repositories</th><th>Average</th><th>Lowest</th><th>Levels</th></tr>',
    );
    for (const g of team.groups) {
      out.push(
        `<tr><td>${esc(g.name)}${g.missing.length > 0 ? `<div class="mute">not found: ${esc(g.missing.join(', '))}</div>` : ''}</td><td>${g.repos.length}</td><td>${g.averagePercent === null ? '-' : `${g.averagePercent}%`}</td><td>${g.lowestLevel === null ? '-' : `L${g.lowestLevel}`}</td><td>${levelBar(g.levels)}</td></tr>`,
      );
    }
    out.push('</table>');
  }

  if (s.topFailingChecks.length > 0) {
    out.push(
      '<h2>Fixes that help the most repositories</h2><table><tr><th>Check</th><th>Fails in</th><th>Points</th><th>How to fix</th></tr>',
    );
    for (const c of s.topFailingChecks) {
      out.push(
        `<tr><td><b>${esc(c.id)}</b> ${esc(c.title)}</td><td>${c.failedIn}/${c.scoredIn}</td><td>${c.points}</td><td>${esc(c.remediation)}</td></tr>`,
      );
    }
    out.push('</table>');
  }

  out.push(
    '<h2>Repositories</h2><table><tr><th>Repository</th><th>Level</th><th>Score</th><th>Tools</th></tr>',
  );
  for (const r of team.repos) {
    const level = r.complete
      ? `L${r.level.index} ${esc(r.level.name)}`
      : '<span class="bad">incomplete scan</span>';
    const tools =
      r.detectedHarnesses.length === 0
        ? '-'
        : esc(r.detectedHarnesses.map((id) => toolDisplayName(id)).join(', '));
    out.push(
      `<tr><td>${esc(r.name)}${r.scanExclude ? `<div class="mute">excludes ${r.scanExclude.count} path${r.scanExclude.count === 1 ? '' : 's'}${r.scanExclude.changedChecks.length > 0 ? `, changes ${esc(r.scanExclude.changedChecks.join(' '))}` : ''}</div>` : ''}</td><td>${level}</td><td>${r.score.earned}/${r.score.max} (${r.score.percent}%)</td><td>${tools}</td></tr>`,
    );
    if (r.packages) out.push(renderPackagesHtml(r));
  }
  out.push('</table>');
  out.push(
    '<footer>Generated locally by harness-score: filesystem reads only, no network, no AI. This page has no scripts and loads nothing from the internet.</footer>',
  );
  out.push('</main></body></html>');
  return `${out.join('\n')}\n`;
}
