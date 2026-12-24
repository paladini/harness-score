/**
 * Resume cache for `--org`: one JSON file per repository, keyed by the commit
 * that was scanned. A later run reuses an entry only when the commit, the
 * tool version and the scan settings are unchanged, so a resumed run gives the
 * same report as a fresh one. Holds reports only: never a token.
 * @module
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Report } from '../types.js';

export interface CacheKey {
  fullName: string;
  sha: string;
  toolVersion: string;
  /** Anything else that changes the report, e.g. the gate. */
  settings: string;
}

interface CacheFile extends CacheKey {
  report: Report;
}

function fileFor(dir: string, fullName: string): string {
  return path.join(dir, `${fullName.replace('/', '__')}.json`);
}

export function readCached(dir: string, key: CacheKey): Report | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(fileFor(dir, key.fullName), 'utf8')) as CacheFile;
    if (
      parsed.fullName === key.fullName &&
      parsed.sha === key.sha &&
      parsed.toolVersion === key.toolVersion &&
      parsed.settings === key.settings
    ) {
      return parsed.report;
    }
  } catch {
    // Missing or unreadable entries are simply scanned again.
  }
  return null;
}

export function writeCached(dir: string, key: CacheKey, report: Report): void {
  fs.mkdirSync(dir, { recursive: true });
  const target = fileFor(dir, key.fullName);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ ...key, report } satisfies CacheFile)}\n`, 'utf8');
  fs.renameSync(tmp, target);
}
