import type { TeamRepoSummary } from '../team.js';

const esc = (value: string | number): string =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * One table row, right under a repository's row, summarizing its workspace packages: how many have code of
 * their own, their average, and the lowest scoring ones. Empty when the repository has no scored packages.
 * Returns escaped HTML.
 */
export function renderPackagesHtml(repo: TeamRepoSummary): string {
  const packages = repo.packages;
  if (!packages) return '';
  const lowest = packages.lowest
    .map((p) => `<code>${esc(p.path)}</code> L${p.level} ${p.percent}%`)
    .join(' &middot; ');
  return (
    `<tr><td colspan="4" class="mute">${packages.count} package${packages.count === 1 ? '' : 's'} ` +
    `with code, average ${packages.averagePercent}%. Lowest: ${lowest}</td></tr>`
  );
}
