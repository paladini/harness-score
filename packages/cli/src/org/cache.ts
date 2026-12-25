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
  /** Identifies the scoring code that produced the report (a hash of the scanner engine). */
  fingerprint: string;
}

interface CacheFile extends CacheKey {
  report: Report;
}

/** Structural check so a damaged or foreign file is rescanned instead of trusted. */
function looksLikeReport(value: unknown): value is Report {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  const level = r.level as Record<string, unknown> | undefined;
  const score = r.score as Record<string, unknown> | undefined;
  return (
    typeof level?.index === 'number' &&
    typeof score?.percent === 'number' &&
    Array.isArray(r.checks) &&
    Array.isArray(r.dimensions) &&
    typeof r.gate === 'string' &&
    typeof (r.tool as { version?: unknown } | undefined)?.version === 'string'
  );
}

const FULL_NAME = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

/** The cache file of a repository; throws for a name that could point outside the cache directory. */
function fileFor(dir: string, fullName: string): string {
  const [owner, repo] = fullName.split('/');
  if (!FULL_NAME.test(fullName) || [owner, repo].some((part) => part === '.' || part === '..')) {
    throw new Error(`refusing to cache unexpected repository name: ${JSON.stringify(fullName)}`);
  }
  return path.join(dir, `${owner}__${repo}.json`);
}

export function readCached(dir: string, key: CacheKey): Report | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(fileFor(dir, key.fullName), 'utf8')) as CacheFile;
    if (
      parsed.fullName === key.fullName &&
      parsed.sha === key.sha &&
      parsed.toolVersion === key.toolVersion &&
      parsed.settings === key.settings &&
      parsed.fingerprint === key.fingerprint &&
      looksLikeReport(parsed.report)
    ) {
      return parsed.report;
    }
  } catch {
    // Missing or unreadable entries are simply scanned again.
  }
  return null;
}

export function writeCached(dir: string, key: CacheKey, report: Report): void {
  // Reports of private repositories live here: owner-only.
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = fileFor(dir, key.fullName);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ ...key, report } satisfies CacheFile)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tmp, target);
}
