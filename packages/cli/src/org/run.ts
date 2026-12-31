/**
 * `--org`: score every repository of a GitHub organization (or user) without
 * cloning, with the same scanner the CLI and the /try/ page run. This is the
 * one place the CLI uses the network, and it is loaded only when `--org` is
 * given. File bodies come from raw.githubusercontent.com at the scanned commit,
 * so a repository scores exactly as a local scan of that commit would.
 * @module
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { CliConfigOverrides } from '../config.js';
import { TOOL_VERSION } from '../score.js';
import type { Report } from '../types.js';
import { readCached, writeCached } from './cache.js';
import {
  createGithubFetch,
  type GithubFetch,
  listOrgRepos,
  OrgError,
  type OrgRepo,
  type Sleep,
} from './github-api.js';
import { type GhRunner, resolveGithubToken } from './token.js';

/** The slice of the bundled scanner engine (`web/github.ts` built for Node) that this module uses. */
export interface OrgEngine {
  scanGithubRepo(
    spec: { owner: string; repo: string; ref: string },
    options: {
      fetch: typeof fetch;
      config?: Pick<CliConfigOverrides, 'gate' | 'enforceMinLevel' | 'model'>;
      apiBase?: string;
      rawBase?: string;
    },
  ): Promise<{ report: Report; sha: string }>;
}

export interface OrgScanOptions {
  org: string;
  includeArchived: boolean;
  includeForks: boolean;
  /** Directory for the resume cache; null keeps nothing on disk. */
  cacheDir: string | null;
  concurrency: number;
  config: Pick<CliConfigOverrides, 'gate' | 'enforceMinLevel' | 'model'>;
  onProgress?: (message: string) => void;
  // Test seams.
  env?: Record<string, string | undefined>;
  gh?: GhRunner;
  fetch?: typeof fetch;
  engines?: OrgEngine[];
  /** Test seam: replaces the hash of the engine file in cache keys. */
  fingerprint?: string;
  sleep?: Sleep;
  maxWaitMs?: number;
  apiBase?: string;
  rawBase?: string;
}

export interface OrgSkip {
  repo: string;
  reason: 'archived' | 'fork' | 'disabled' | 'empty';
}

export interface OrgFailure {
  repo: string;
  message: string;
}

export interface OrgScanResult {
  entries: Array<{ path: string; report: Report }>;
  /** Repositories the filters selected for scanning (the denominator of the report). */
  selected: number;
  /** Topic name to the names of the scanned repositories that carry it, for `--org-group-by topics`. */
  topics: Map<string, string[]>;
  skipped: OrgSkip[];
  failed: OrgFailure[];
  /** Repositories not reached because a rate limit stopped the run. */
  notScanned: string[];
  /** Repositories answered from the resume cache. */
  cached: number;
  /** True when the report does not cover every repository the filters selected. */
  incomplete: boolean;
}

const ENGINE_FILE = 'org-engine.js';

/** Load the scanner engine as `count` independent instances (each keeps its own in-memory filesystem). */
function engineFile(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [path.join(here, ENGINE_FILE), path.join(here, '..', '..', 'dist', ENGINE_FILE)];
  const file = candidates.find((candidate) => fs.existsSync(candidate));
  if (!file)
    throw new OrgError('github-error', `scanner engine not found (${ENGINE_FILE}); reinstall harness-score`);
  return file;
}

async function loadEngines(file: string, count: number): Promise<OrgEngine[]> {
  const url = pathToFileURL(file).href;
  // A different query string makes Node evaluate the bundle again: a fresh instance per worker.
  return Promise.all(
    Array.from({ length: count }, (_, i) => import(`${url}?instance=${i}`) as Promise<OrgEngine>),
  );
}

function settingsKey(config: OrgScanOptions['config']): string {
  return JSON.stringify({
    gate: config.gate ?? null,
    enforce: config.enforceMinLevel === true,
    ...(config.model === 2 && { model: 2 }),
  });
}

/** Score the repositories of `options.org`. Throws OrgError for problems that stop the whole run. */
export async function scanOrganization(options: OrgScanOptions): Promise<OrgScanResult> {
  const env = options.env ?? process.env;
  const resolved = resolveGithubToken(env, options.gh);
  // Nothing that reaches the user's screen or the result may carry the token, whatever produced the text.
  const redact = (text: string) => (resolved ? text.split(resolved.token).join('***') : text);
  const emit = options.onProgress ?? (() => {});
  const progress = (message: string) => emit(redact(message));
  if (resolved) progress(`using a GitHub token from ${resolved.source}`);
  else {
    progress(
      'no GitHub token found (GITHUB_TOKEN, GH_TOKEN or `gh auth login`): public repositories only, 60 requests per hour',
    );
  }
  const apiBase = options.apiBase ?? 'https://api.github.com';
  const rawBase = options.rawBase ?? 'https://raw.githubusercontent.com';
  const github: GithubFetch = createGithubFetch({
    fetch: options.fetch,
    token: resolved?.token ?? null,
    hosts: [new URL(apiBase).host, new URL(rawBase).host],
    apiHost: new URL(apiBase).host,
    sleep: options.sleep,
    maxWaitMs: options.maxWaitMs,
    onWait: progress,
  });

  const listed = await listOrgRepos(github.fetch, options.org, apiBase);
  const skipped: OrgSkip[] = [];
  const queue: OrgRepo[] = [];
  for (const repo of listed) {
    if (repo.disabled) skipped.push({ repo: repo.fullName, reason: 'disabled' });
    else if (repo.archived && !options.includeArchived)
      skipped.push({ repo: repo.fullName, reason: 'archived' });
    else if (repo.fork && !options.includeForks) skipped.push({ repo: repo.fullName, reason: 'fork' });
    else queue.push(repo);
  }
  progress(
    `${listed.length} repositories listed, ${queue.length} to scan` +
      (skipped.length > 0 ? ` (${skipped.length} skipped: archived, forks or disabled)` : ''),
  );

  let fingerprint = options.fingerprint ?? 'injected';
  let engines = options.engines;
  if (!engines) {
    const file = engineFile();
    fingerprint = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
    engines = await loadEngines(file, Math.max(1, Math.min(options.concurrency, queue.length || 1)));
  }
  const settings = settingsKey(options.config);
  const entries: OrgScanResult['entries'] = [];
  const failed: OrgFailure[] = [];
  const notScanned: string[] = [];
  let cached = 0;
  let done = 0;
  let next = 0;

  const resolveSha = async (repo: OrgRepo): Promise<string | null> => {
    try {
      const res = await github.fetch(`${apiBase}/repos/${repo.fullName}/commits/HEAD`, {
        headers: { Accept: 'application/vnd.github.sha' },
      });
      if (!res.ok) return null;
      const sha = (await res.text()).trim();
      return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
    } catch {
      return null;
    }
  };

  const worker = async (engine: OrgEngine): Promise<void> => {
    while (next < queue.length) {
      const repo = queue[next++]!;
      if (github.limitedUntil !== null) {
        notScanned.push(repo.fullName);
        continue;
      }
      const label = () => `[${++done}/${queue.length}] ${repo.fullName}`;
      try {
        if (options.cacheDir) {
          const sha = await resolveSha(repo);
          if (sha) {
            const hit = readCached(options.cacheDir, {
              fullName: repo.fullName,
              sha,
              toolVersion: TOOL_VERSION,
              settings,
              fingerprint,
            });
            if (hit) {
              entries.push({ path: repo.fullName, report: hit });
              cached++;
              progress(`${label()} (cached)`);
              continue;
            }
          }
        }
        const result = await engine.scanGithubRepo(
          { owner: options.org, repo: repo.name, ref: '' },
          { fetch: github.fetch, config: options.config, apiBase, rawBase },
        );
        if (options.cacheDir) {
          writeCached(
            options.cacheDir,
            { fullName: repo.fullName, sha: result.sha, toolVersion: TOOL_VERSION, settings, fingerprint },
            result.report,
          );
        }
        entries.push({ path: repo.fullName, report: result.report });
        progress(label());
      } catch (error) {
        const code = (error as { code?: string }).code;
        const message = redact(error instanceof Error ? error.message : String(error));
        if (code === 'rate-limited' || github.limitedUntil !== null) {
          notScanned.push(repo.fullName);
          progress(`${label()} stopped by the GitHub rate limit`);
        } else if (/is empty\.?$/.test(message)) {
          skipped.push({ repo: repo.fullName, reason: 'empty' });
          progress(`${label()} skipped: empty repository`);
        } else {
          failed.push({ repo: repo.fullName, message });
          progress(`${label()} failed: ${message}`);
        }
      }
    }
  };
  await Promise.all(engines.map(worker));

  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  entries.sort((a, b) => byName(a.path, b.path));
  failed.sort((a, b) => byName(a.repo, b.repo));
  notScanned.sort(byName);
  skipped.sort((a, b) => byName(a.repo, b.repo));
  if (github.limitedUntil !== null) {
    const when =
      github.limitedUntil > 0 ? ` until ${new Date(github.limitedUntil * 1000).toISOString()}` : '';
    progress(
      `GitHub rate limit reached; stopped${when}. ${notScanned.length} repositories not scanned` +
        (options.cacheDir
          ? '; run the same command again to continue where this stopped.'
          : '; use --org-cache <dir> to resume.'),
    );
  }
  const topics = new Map<string, string[]>();
  const scannedNames = new Set(entries.map((e) => e.path));
  for (const repo of queue) {
    if (!scannedNames.has(repo.fullName)) continue;
    for (const topic of repo.topics) topics.set(topic, [...(topics.get(topic) ?? []), repo.name]);
  }
  return {
    entries,
    topics,
    selected: queue.length,
    skipped,
    failed,
    notScanned,
    cached,
    incomplete: failed.length > 0 || notScanned.length > 0,
  };
}
