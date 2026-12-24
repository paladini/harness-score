import { toolDisplayName } from '../harness/registry.js';
import type { TeamReport, TeamRepoSummary } from '../team.js';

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
  return notes;
}

/** Render a team report for the terminal. */
export function renderTeamTerminal(team: TeamReport): string {
  const { summary } = team;
  const lines: string[] = [];
  lines.push('');
  lines.push(
    bold(`  harness-score team ${team.tool.version}`) +
      dim(` · ${summary.repoCount} repositories · gate: ${team.gate}`),
  );
  lines.push('');
  const nameWidth = Math.max(10, ...team.repos.map((r) => r.name.length)) + 2;
  const scoreText = (repo: TeamReport['repos'][number]) =>
    `${repo.score.earned}/${repo.score.max} (${repo.score.percent}%)`;
  const scoreWidth = Math.max(5, ...team.repos.map((r) => scoreText(r).length)) + 2;
  lines.push(dim(`  ${pad('Repository', nameWidth)}${pad('Level', 7)}${pad('Score', scoreWidth)}Tools`));
  for (const repo of team.repos) {
    const score = scoreText(repo);
    const level = repo.complete ? `L${repo.level.index}` : 'n/a';
    const line = `  ${pad(repo.name, nameWidth)}${pad(level, 7)}${pad(score, scoreWidth)}${tools(repo.detectedHarnesses)}${enforcementMark(repo)}`;
    lines.push(repo.complete ? line : yellow(`${line}  (incomplete scan)`));
  }
  lines.push('');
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
  return lines.join('\n');
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|');
}

/** Render a team report as GitHub-flavored Markdown. */
export function renderTeamMarkdown(team: TeamReport): string {
  const { summary } = team;
  const out: string[] = [];
  out.push(`# Harness Score — team report`);
  out.push('');
  out.push(`${summary.repoCount} repositories · gate: ${team.gate} · harness-score ${team.tool.version}`);
  out.push('');
  out.push('| Repository | Level | Score | Tools |');
  out.push('| --- | --- | --- | --- |');
  for (const repo of team.repos) {
    const level = repo.complete ? `L${repo.level.index} ${repo.level.name}` : 'incomplete scan';
    out.push(
      `| ${cell(repo.name)} | ${cell(level + enforcementMark(repo))} | ${repo.score.earned}/${repo.score.max} (${repo.score.percent}%) | ${cell(tools(repo.detectedHarnesses))} |`,
    );
  }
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
  return out.join('\n');
}
