import { toolDisplayName } from '../harness/registry.js';
import { coverageWarning, type TeamCoverage, type TeamReport, type TeamRepoSummary } from '../team.js';
import type { TeamDiff } from '../team-diff.js';
import { renderTeamPackages } from './packages.js';

const useColor = process.stdout.isTTY === true && process.env.NO_COLOR === undefined;
const paint = (code: string) => (text: string) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const bold = paint('1');
const dim = paint('2');
const yellow = paint('33');

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function tools(ids: string[]): string {
  return ids.length === 0 ? '-' : ids.map((id) => toolDisplayName(id)).join(', ');
}

/** Marker shown next to a repository that declares `reportOnly`. */
function enforcementMark(repo: TeamRepoSummary): string {
  if (!repo.enforcement) return '';
  return repo.enforcement.enforced ? ' (report-only overridden)' : ' (report-only)';
}

/** Marker shown next to a repository that hides paths with `scan.exclude`. */
function excludeMark(repo: TeamRepoSummary): string {
  const ex = repo.scanExclude;
  if (!ex) return '';
  const changed = ex.changedChecks.length > 0 ? `, changes ${ex.changedChecks.join(' ')}` : '';
  return ` (excludes ${ex.count} path${ex.count === 1 ? '' : 's'}${changed})`;
}

/** Summary sentences that explain the markers, one per policy in use. */
function enforcementNotes(team: TeamReport): string[] {
  const declared = team.repos.filter((repo) => repo.enforcement);
  const advisory = declared.filter((repo) => !repo.enforcement?.enforced).length;
  const forced = declared.length - advisory;
  const notes: string[] = [];
  if (advisory > 0) {
    notes.push(
      `Report-only: ${advisory} (scan configuration sets reportOnly; the minimum level is not enforced)`,
    );
  }
  if (forced > 0) {
    notes.push(`Report-only overridden: ${forced} (enforced by --enforce-min-level)`);
  }
  const excluding = team.repos.filter((repo) => repo.scanExclude).length;
  if (excluding > 0) {
    notes.push(`Scan exclusions: ${excluding} (scan.exclude hides paths from the checks; see the marker)`);
  }
  return notes;
}

/** Render a team report for the terminal. */
function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

function levelText(point: { level: number; percent: number } | null): string {
  return point ? `L${point.level} ${point.percent}%` : '-';
}

/** Terminal section: movement since the baseline run. */
function diffTerminal(diff: TeamDiff): string[] {
  const s = diff.summary;
  const lines: string[] = [bold('  Since the baseline')];
  const parts = [`${s.improved} improved`, `${s.regressed} regressed`, `${s.unchanged} unchanged`];
  if (s.added > 0) parts.push(`${s.added} new`);
  if (s.removed > 0) parts.push(`${s.removed} removed`);
  if (s.incomplete > 0) parts.push(`${s.incomplete} not comparable`);
  lines.push(`  ${parts.join(' · ')}`);
  if (s.averageDelta !== null) {
    lines.push(`  Average ${s.averageBefore}% → ${s.averageAfter}% (${signed(s.averageDelta)} points)`);
  }
  lines.push(
    `  Levels: ${s.levelsBefore.map((n, i) => `L${i} ${n}`).join(' ')} → ${s.levelsAfter.map((n, i) => `L${i} ${n}`).join(' ')}`,
  );
  if (diff.maturityModelChanged) {
    lines.push(
      yellow(
        `  The scoring model changed (${diff.baselineTool} → ${diff.currentTool}); some movement may come from new or changed checks, not from your repositories.`,
      ),
    );
  }
  const moved = diff.repos.filter((r) => r.change === 'regressed' || r.change === 'improved');
  const regressed = moved.filter((r) => r.change === 'regressed');
  const improved = moved.filter((r) => r.change === 'improved');
  const width = Math.max(10, ...diff.repos.map((r) => r.name.length)) + 2;
  if (regressed.length > 0) {
    lines.push('');
    lines.push(bold('  Regressed'));
    for (const r of regressed) {
      lines.push(
        yellow(
          `  ${pad(r.name, width)}${levelText(r.before)} → ${levelText(r.after)} (${signed(r.deltaPercent)})`,
        ) + (r.broke.length > 0 ? dim(`  now failing: ${r.broke.join(', ')}`) : ''),
      );
    }
  }
  if (improved.length > 0) {
    lines.push('');
    lines.push(bold('  Improved'));
    for (const r of improved) {
      lines.push(
        `  ${pad(r.name, width)}${levelText(r.before)} → ${levelText(r.after)} (${signed(r.deltaPercent)})` +
          (r.fixed.length > 0 ? dim(`  fixed: ${r.fixed.join(', ')}`) : ''),
      );
    }
  }
  for (const r of diff.repos.filter((x) => x.change === 'new' || x.change === 'removed')) {
    lines.push(dim(`  ${r.change === 'new' ? 'New' : 'Removed'}: ${r.name}`));
  }
  if (diff.checkReach.length > 0) {
    lines.push('');
    lines.push(bold('  Fixes whose reach changed'));
    for (const c of diff.checkReach.slice(0, 10)) {
      lines.push(
        `  ${pad(c.id, 8)}fails in ${c.before} → ${c.after} repositories (${signed(c.delta)}) · ${c.title}`,
      );
    }
  }
  lines.push('');
  return lines;
}

/** Render a team report for the terminal. */
export function renderTeamTerminal(
  team: TeamReport,
  diff: TeamDiff | null = null,
  coverage: TeamCoverage | null = null,
): string {
  const { summary } = team;
  const lines: string[] = [];
  lines.push('');
  lines.push(
    bold(`  harness-score team ${team.tool.version}`) +
      dim(
        ` · ${summary.repoCount} repositories · gate: ${team.gate}${team.model === 2 ? ' · scoring model 2 (experimental)' : ''}`,
      ),
  );
  const warning = coverageWarning(coverage);
  if (warning) lines.push(yellow(`  ${warning}`));
  lines.push('');
  const nameWidth = Math.max(10, ...team.repos.map((r) => r.name.length)) + 2;
  const scoreText = (repo: TeamReport['repos'][number]) =>
    `${repo.score.earned}/${repo.score.max} (${repo.score.percent}%)`;
  const scoreWidth = Math.max(5, ...team.repos.map((r) => scoreText(r).length)) + 2;
  lines.push(dim(`  ${pad('Repository', nameWidth)}${pad('Level', 7)}${pad('Score', scoreWidth)}Tools`));
  for (const repo of team.repos) {
    const score = scoreText(repo);
    const level = repo.complete ? `L${repo.level.index}` : 'n/a';
    const line = `  ${pad(repo.name, nameWidth)}${pad(level, 7)}${pad(score, scoreWidth)}${tools(repo.detectedHarnesses)}${enforcementMark(repo)}${excludeMark(repo)}`;
    lines.push(repo.complete ? line : yellow(`${line}  (incomplete scan)`));
  }
  lines.push('');
  lines.push(...renderTeamPackages(team, 'terminal'));
  lines.push(bold('  Summary'));
  lines.push(
    `  Levels: ${summary.levels.map((n, i) => `L${i} ${n}`).join(' · ')}` +
      (summary.averagePercent === null ? '' : ` · average ${summary.averagePercent}%`) +
      (summary.lowestLevel === null ? '' : ` · lowest L${summary.lowestLevel}`),
  );
  if (summary.completeCount < summary.repoCount) {
    lines.push(
      yellow(`  ${summary.repoCount - summary.completeCount} incomplete scan(s) left out of the summary.`),
    );
  }
  for (const note of enforcementNotes(team)) lines.push(yellow(`  ${note}`));
  if (summary.harnesses.length > 0) {
    lines.push(`  Tools: ${summary.harnesses.map((h) => `${toolDisplayName(h.id)} ${h.repos}`).join(' · ')}`);
  }
  if (team.groups && team.groups.length > 0) {
    lines.push('');
    lines.push(bold('  Teams'));
    const gw = Math.max(8, ...team.groups.map((g) => g.name.length)) + 2;
    for (const g of team.groups) {
      lines.push(
        `  ${pad(g.name, gw)}${g.repos.length} repos · ` +
          (g.averagePercent === null
            ? 'no complete scans'
            : `average ${g.averagePercent}% · lowest L${g.lowestLevel}`) +
          (g.missing.length > 0 ? yellow(`  (not found: ${g.missing.join(', ')})`) : ''),
      );
    }
  }
  if (summary.topFailingChecks.length > 0) {
    lines.push('');
    lines.push(bold('  Fixes with the widest reach'));
    for (const check of summary.topFailingChecks) {
      lines.push(
        `  ${pad(check.id, 8)}fails in ${check.failedIn}/${check.scoredIn} · ${check.points} pts · ${check.title}`,
      );
      lines.push(dim(`          → ${check.remediation}`));
    }
  }
  lines.push('');
  if (diff) lines.push(...diffTerminal(diff));
  return lines.join('\n');
}

function diffMarkdown(diff: TeamDiff): string[] {
  const s = diff.summary;
  const out: string[] = ['## Since the baseline', ''];
  out.push(
    `- ${s.improved} improved, ${s.regressed} regressed, ${s.unchanged} unchanged` +
      (s.added > 0 ? `, ${s.added} new` : '') +
      (s.removed > 0 ? `, ${s.removed} removed` : '') +
      (s.incomplete > 0 ? `, ${s.incomplete} not comparable` : ''),
  );
  if (s.averageDelta !== null) {
    out.push(`- Average score: ${s.averageBefore}% → ${s.averageAfter}% (${signed(s.averageDelta)} points)`);
  }
  out.push(
    `- Levels: ${s.levelsBefore.map((n, i) => `L${i}: ${n}`).join(', ')} → ${s.levelsAfter.map((n, i) => `L${i}: ${n}`).join(', ')}`,
  );
  if (diff.maturityModelChanged) {
    out.push(
      `- The scoring model changed (${diff.baselineTool} → ${diff.currentTool}); some movement may come from new or changed checks.`,
    );
  }
  const moved = diff.repos.filter((r) => r.change === 'regressed' || r.change === 'improved');
  if (moved.length > 0) {
    out.push(
      '',
      '| Repository | Change | Before | After | Now failing | Fixed |',
      '| --- | --- | --- | --- | --- | --- |',
    );
    for (const r of [...moved].sort((a, b) =>
      a.change === b.change ? 0 : a.change === 'regressed' ? -1 : 1,
    )) {
      out.push(
        `| ${cell(r.name)} | ${r.change} (${signed(r.deltaPercent)}) | ${levelText(r.before)} | ${levelText(r.after)} | ${r.broke.join(', ') || '-'} | ${r.fixed.join(', ') || '-'} |`,
      );
    }
  }
  if (diff.checkReach.length > 0) {
    out.push('', '| Check | Fails in before | Fails in now | Change |', '| --- | --- | --- | --- |');
    for (const c of diff.checkReach.slice(0, 10)) {
      out.push(`| ${c.id} ${cell(c.title)} | ${c.before} | ${c.after} | ${signed(c.delta)} |`);
    }
  }
  out.push('');
  return out;
}

function cell(text: string): string {
  return text.replace(/\r?\n|\r/g, ' ').replace(/\|/g, '\\|');
}

/** Render a team report as GitHub-flavored Markdown. */
export function renderTeamMarkdown(
  team: TeamReport,
  diff: TeamDiff | null = null,
  coverage: TeamCoverage | null = null,
): string {
  const { summary } = team;
  const out: string[] = [];
  out.push(`# Harness Score — team report`);
  out.push('');
  out.push(
    `${summary.repoCount} repositories · gate: ${team.gate} · harness-score ${team.tool.version}${team.model === 2 ? ' · scoring model 2 (experimental)' : ''}`,
  );
  out.push('');
  const warning = coverageWarning(coverage);
  if (warning) {
    out.push(`> **${warning}**`);
    out.push('');
  }
  out.push('| Repository | Level | Score | Tools |');
  out.push('| --- | --- | --- | --- |');
  for (const repo of team.repos) {
    const level = repo.complete ? `L${repo.level.index} ${repo.level.name}` : 'incomplete scan';
    out.push(
      `| ${cell(repo.name)} | ${cell(level + enforcementMark(repo) + excludeMark(repo))} | ${repo.score.earned}/${repo.score.max} (${repo.score.percent}%) | ${cell(tools(repo.detectedHarnesses))} |`,
    );
  }
  out.push(...renderTeamPackages(team, 'markdown'));
  out.push('');
  out.push('## Summary');
  out.push('');
  out.push(`- Levels: ${summary.levels.map((n, i) => `L${i}: ${n}`).join(', ')}`);
  if (summary.averagePercent !== null) out.push(`- Average score: ${summary.averagePercent}%`);
  if (summary.lowestLevel !== null) out.push(`- Lowest level: L${summary.lowestLevel}`);
  if (summary.completeCount < summary.repoCount) {
    out.push(`- Incomplete scans left out: ${summary.repoCount - summary.completeCount}`);
  }
  for (const note of enforcementNotes(team)) out.push(`- ${note}`);
  if (summary.harnesses.length > 0) {
    out.push(`- Tools: ${summary.harnesses.map((h) => `${toolDisplayName(h.id)} (${h.repos})`).join(', ')}`);
  }
  if (team.groups && team.groups.length > 0) {
    out.push('');
    out.push('## Teams');
    out.push('');
    out.push('| Team | Repositories | Average | Lowest level |', '| --- | --- | --- | --- |');
    for (const g of team.groups) {
      out.push(
        `| ${cell(g.name)} | ${g.repos.length} | ${g.averagePercent === null ? '-' : `${g.averagePercent}%`} | ${g.lowestLevel === null ? '-' : `L${g.lowestLevel}`} |`,
      );
    }
  }
  if (summary.topFailingChecks.length > 0) {
    out.push('');
    out.push('## Fixes with the widest reach');
    out.push('');
    out.push('| Check | Fails in | Points | Fix |');
    out.push('| --- | --- | --- | --- |');
    for (const check of summary.topFailingChecks) {
      out.push(
        `| [${check.id}](${check.docsUrl}) ${cell(check.title)} | ${check.failedIn}/${check.scoredIn} | ${check.points} | ${cell(check.remediation)} |`,
      );
    }
  }
  out.push('');
  if (diff) out.push(...diffMarkdown(diff));
  return out.join('\n');
}
