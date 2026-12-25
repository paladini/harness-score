/**
 * Team history: plain JSON snapshots in a folder the user owns.
 *
 * `--history <dir>` writes one file per day, `<dir>/YYYY-MM-DD.json`, holding
 * the team report plus the date. A second run on the same day replaces that
 * day's file. Nothing else is stored and nothing leaves the machine.
 * @module
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { newerSchemaVersion } from './schema-version.js';
import type { TeamReport } from './team.js';
import { looksLikeTeamReport } from './team-diff.js';

const SNAPSHOT_NAME = /^(\d{4}-\d{2}-\d{2})\.json$/;

/** One saved run. */
export interface TeamSnapshot {
  /** UTC date, YYYY-MM-DD. */
  date: string;
  team: TeamReport;
}

/** Write today's snapshot and return its path. */
export function saveSnapshot(dir: string, team: TeamReport, date: string): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${date}.json`);
  fs.writeFileSync(file, `${JSON.stringify({ recordedAt: date, ...team }, null, 2)}\n`, 'utf8');
  return file;
}

function snapshotFiles(dir: string): Array<{ date: string; file: string }> {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((name) => ({ name, match: SNAPSHOT_NAME.exec(name) }))
    .filter((entry): entry is { name: string; match: RegExpExecArray } => entry.match !== null)
    .map((entry) => ({ date: entry.match[1]!, file: path.join(dir, entry.name) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Path of the newest snapshot dated strictly before `date`, or null. */
export function latestBefore(dir: string, date: string): string | null {
  const earlier = snapshotFiles(dir).filter((entry) => entry.date < date);
  return earlier.length === 0 ? null : earlier[earlier.length - 1]!.file;
}

/** Paths of the snapshots dated strictly before `date`, newest first. */
export function earlierSnapshots(dir: string, date: string): string[] {
  return snapshotFiles(dir)
    .filter((entry) => entry.date < date)
    .reverse()
    .map((entry) => entry.file);
}

/** Every readable snapshot in the folder, oldest first. Files that are not team reports are skipped. */
export function loadSnapshots(dir: string): TeamSnapshot[] {
  const out: TeamSnapshot[] = [];
  for (const { date, file } of snapshotFiles(dir)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (newerSchemaVersion(parsed) === null && looksLikeTeamReport(parsed))
        out.push({ date, team: parsed });
    } catch {
      // an unreadable file is not a snapshot
    }
  }
  return out;
}
