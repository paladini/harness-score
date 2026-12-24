/**
 * Group repositories by team, from a plain JSON file you keep next to your
 * repositories:
 *
 *   { "teams": { "Payments": ["api", "ledger"], "Web": ["site", "app"] } }
 *
 * Repositories are named by folder name. A repository may belong to several
 * teams; one that appears in none is listed under "Unassigned".
 * @module
 */
import * as fs from 'node:fs';
import type { TeamReport, TeamRepoSummary } from './team.js';

export interface TeamGroupSummary {
  name: string;
  repos: string[];
  completeCount: number;
  levels: [number, number, number, number, number];
  averagePercent: number | null;
  lowestLevel: number | null;
  /** Repository names listed in the file that were not scanned. */
  missing: string[];
}

export const UNASSIGNED = 'Unassigned';

/** Parse and validate a teams file. Throws with a message that names the problem. */
export function readTeamsFile(file: string): Map<string, string[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`could not read/parse ${file}: ${String(error)}`);
  }
  const teams = (parsed as { teams?: unknown } | null)?.teams;
  const usage = `${file}: expected {"teams": {"<team name>": ["<repository folder>", ...]}}`;
  // JSON objects list integer-like keys ("2024") first, whatever the file order. A list of
  // {"name", "repos"} entries keeps the order exactly; the object form is the short way to write it.
  let entries: Array<[string, unknown]>;
  if (Array.isArray(teams)) {
    entries = teams.map((entry: unknown) => {
      const item = entry as { name?: unknown; repos?: unknown } | null;
      if (!item || typeof item.name !== 'string') throw new Error(usage);
      return [item.name, item.repos];
    });
  } else if (teams && typeof teams === 'object') {
    entries = Object.entries(teams);
  } else {
    throw new Error(usage);
  }
  // A Map keeps every name, including "__proto__", and the order of the entries.
  const out = new Map<string, string[]>();
  for (const [name, repos] of entries) {
    if (name === UNASSIGNED) throw new Error(`${file}: "${UNASSIGNED}" is reserved`);
    if (out.has(name)) throw new Error(`${file}: team "${name}" is listed twice`);
    if (!Array.isArray(repos) || repos.some((r) => typeof r !== 'string')) {
      throw new Error(`${file}: team "${name}" must be a list of repository folder names`);
    }
    out.set(name, [...new Set(repos as string[])].sort());
  }
  return out;
}

function summarize(name: string, repos: TeamRepoSummary[], missing: string[]): TeamGroupSummary {
  const complete = repos.filter((r) => r.complete);
  const levels: TeamGroupSummary['levels'] = [0, 0, 0, 0, 0];
  for (const r of complete) levels[r.level.index as 0 | 1 | 2 | 3 | 4] += 1;
  const sum = complete.reduce((n, r) => n + r.score.percent, 0);
  return {
    name,
    repos: repos.map((r) => r.name),
    completeCount: complete.length,
    levels,
    averagePercent: complete.length === 0 ? null : Math.round(sum / complete.length),
    lowestLevel: complete.length === 0 ? null : Math.min(...complete.map((r) => r.level.index)),
    missing,
  };
}

/** Summarize each team in `teams`, in file order, followed by the unassigned repositories when any. */
export function groupTeamReport(team: TeamReport, teams: Map<string, string[]>): TeamGroupSummary[] {
  const byName = new Map(team.repos.map((r) => [r.name, r]));
  const assigned = new Set<string>();
  const groups = [...teams.entries()].map(([name, names]) => {
    const found = names.filter((n) => byName.has(n));
    for (const n of found) assigned.add(n);
    return summarize(
      name,
      found.map((n) => byName.get(n)!),
      names.filter((n) => !byName.has(n)),
    );
  });
  const rest = team.repos.filter((r) => !assigned.has(r.name));
  if (rest.length > 0) groups.push(summarize(UNASSIGNED, rest, []));
  return groups;
}
