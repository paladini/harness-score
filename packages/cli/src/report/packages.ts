import type { TeamReport } from '../team.js';
import type { PackageReport, PackageResult } from '../types.js';

const TERMINAL_ROWS = 30;

function weakest(pkg: PackageResult): string {
  const dims = pkg.dimensions.filter((d) => d.applicable);
  if (dims.length === 0) return '-';
  const low = dims.reduce((a, b) => (b.percent < a.percent ? b : a));
  return `${low.title} ${low.percent}%`;
}

/** Packages that need the most attention first; path breaks ties so output is stable. */
function byNeed(report: PackageReport): PackageResult[] {
  return [...report.packages].sort(
    (a, b) =>
      Number(a.noOwnCode) - Number(b.noOwnCode) ||
      a.score.percent - b.score.percent ||
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
  );
}

function summaryLine(report: PackageReport): string {
  const levels = report.levels.map((n, i) => `L${i}: ${n}`).join(' · ');
  const counted = report.packages.length - report.withoutOwnCode;
  const empty =
    report.withoutOwnCode > 0 ? `; ${report.withoutOwnCode} with no source of their own are left out` : '';
  return counted === 0
    ? `${report.packages.length} package(s), none with source of their own`
    : `${counted} package(s) with code, average ${report.averagePercent}% (${levels})${empty}`;
}

/** The score as the package earned it, always next to what it earns on its own files alone. */
function scoreText(pkg: PackageResult): string {
  if (pkg.noOwnCode) return 'inherits everything (no source of its own)';
  return `L${pkg.level.index} · ${pkg.score.percent}% (own files: L${pkg.ownLevel.index} · ${pkg.ownScore.percent}%)`;
}

function noPackages(report: PackageReport): string {
  return report.tools.length === 0
    ? 'No workspace definition found (package.json workspaces, pnpm-workspace.yaml, Cargo.toml, go.work, settings.gradle, pom.xml, ...), so there are no packages to score.'
    : `Workspace definition found (${report.tools.join(', ')}) but it declares no package folder that exists in the scan.`;
}

export function renderPackagesTerminal(report: PackageReport): string[] {
  const lines = ['  Packages (in addition to the repository score above)'];
  if (report.packages.length === 0) return [...lines, `  ${noPackages(report)}`, ''];
  lines.push(`  ${report.tools.join(', ')}: ${summaryLine(report)}`);
  if (!report.complete)
    lines.push('  ! The repository scan was incomplete, so the package list may be missing packages.');
  const rows = byNeed(report);
  const width = Math.min(48, Math.max(...rows.slice(0, TERMINAL_ROWS).map((r) => r.path.length)));
  for (const pkg of rows.slice(0, TERMINAL_ROWS)) {
    lines.push(
      `    ${pkg.path.padEnd(width)}  ${scoreText(pkg)}${pkg.noOwnCode ? '' : `  weakest: ${weakest(pkg)}`}`,
    );
  }
  if (rows.length > TERMINAL_ROWS) {
    lines.push(
      `    ... and ${rows.length - TERMINAL_ROWS} more (lowest scores shown first; use --json or --md for all)`,
    );
  }
  lines.push('', `  ${report.inheritance}`, '');
  return lines;
}

export function renderPackagesMarkdown(report: PackageReport): string[] {
  const lines = [
    '',
    '## Packages',
    '',
    '_In addition to the repository score; the repository score does not change._',
    '',
  ];
  if (report.packages.length === 0) return [...lines, noPackages(report)];
  lines.push(`${report.tools.join(', ')}: ${summaryLine(report)}.`, '');
  if (!report.complete)
    lines.push('> The repository scan was incomplete, so the package list may be missing packages.', '');
  lines.push(
    '| Package | Level | Score | Own files only | Weakest dimension | Failing checks |',
    '| --- | --- | --- | --- | --- | --- |',
  );
  for (const pkg of byNeed(report)) {
    const failing = pkg.failedChecks.length === 0 ? '-' : pkg.failedChecks.map((id) => `\`${id}\``).join(' ');
    lines.push(
      pkg.noOwnCode
        ? `| \`${pkg.path}\` | - | - | - | inherits everything (no source of its own) | ${failing} |`
        : `| \`${pkg.path}\` | L${pkg.level.index} | ${pkg.score.percent}% | L${pkg.ownLevel.index} · ${pkg.ownScore.percent}% | ${weakest(pkg)} | ${failing} |`,
    );
  }
  lines.push('', `**What a package inherits.** ${report.inheritance}`);
  return lines;
}

/** Per-repository package summary for team reports; empty when no repository has packages. */
export function renderTeamPackages(team: TeamReport, format: 'terminal' | 'markdown'): string[] {
  const repos = team.repos.filter((r) => r.packages);
  if (repos.length === 0) return [];
  const lowest = (r: (typeof repos)[number]) =>
    r.packages!.lowest.map((p) => `${p.path} L${p.level} ${p.percent}%`).join(', ');
  if (format === 'markdown') {
    return [
      '',
      '## Packages',
      '',
      '| Repository | Packages | Average | Lowest packages |',
      '| --- | --- | --- | --- |',
      ...repos.map(
        (r) =>
          `| ${r.name.replace(/\|/g, '\\|')} | ${r.packages!.count} | ${r.packages!.averagePercent}% | ${lowest(r).replace(/\|/g, '\\|')} |`,
      ),
    ];
  }
  return [
    '  Packages (per repository)',
    ...repos.map(
      (r) =>
        `  ${r.name}: ${r.packages!.count} packages, average ${r.packages!.averagePercent}%. Lowest: ${lowest(r)}`,
    ),
    '',
  ];
}
