/**
 * Score a public GitHub repository in the browser with the same scanner the
 * CLI runs. Reads the tree from the GitHub REST API (two unauthenticated
 * calls) and file bodies from raw.githubusercontent.com, which is not subject
 * to the REST API rate limit.
 */
import { type CliConfigOverrides, resolveScanConfig } from '../src/config.js';
import { buildReport } from '../src/score.js';
import type { Report } from '../src/types.js';
import {
  allFilePaths,
  entrySize,
  hasBody,
  markFailed,
  ROOT,
  requested,
  resetVfs,
  setBody,
  setSymlinkTarget,
  type TreeItem,
} from './vfs.js';

export interface RepoSpec {
  owner: string;
  repo: string;
  /** Branch, tag or commit; empty means the default branch. */
  ref: string;
}

export type ScanErrorCode =
  'invalid-input' | 'not-found' | 'rate-limited' | 'too-large' | 'network' | 'github-error';

export class ScanError extends Error {
  constructor(
    readonly code: ScanErrorCode,
    message: string,
    /** For `rate-limited`: when the limit resets, as epoch seconds. */
    readonly resetAt?: number,
  ) {
    super(message);
    this.name = 'ScanError';
  }
}

export interface WebScanOptions {
  fetch?: typeof fetch;
  /** Optional GitHub token, sent only to api.github.com to raise the rate limit. */
  token?: string;
  onProgress?: (message: string) => void;
  /** Test seam: where file bodies come from. */
  rawBase?: string;
  apiBase?: string;
  /** Gate and enforcement overrides, the same ones the CLI applies (`--gate`, `--enforce-min-level`). */
  config?: Pick<CliConfigOverrides, 'gate' | 'enforceMinLevel'>;
}

export interface WebScanResult {
  report: Report;
  repo: RepoSpec;
  /** Full commit SHA that was scanned. */
  sha: string;
  filesInTree: number;
  filesFetched: number;
  apiCalls: number;
}

const NAME = /^[A-Za-z0-9_.-]+$/;
/** The scanner never reads a body larger than this (same constant as the CLI). */
export const MAX_FETCHES = 3000;
const MAX_ROUNDS = 60;
/**
 * Bodies fetched per round, in the order the scanner asked for them. A check that stops at its first match
 * keeps asking for the rest while its earlier reads are unloaded, so a small batch keeps the read count
 * close to what the CLI reads instead of fetching every candidate file.
 */
const BATCH = 150;
const CONCURRENCY = 16;

/** Accepts `owner/repo`, a github.com URL, a `.git` URL or a `/tree/<ref>` URL. */
export function parseRepoInput(input: string): RepoSpec {
  let s = input.trim();
  if (!s) throw new ScanError('invalid-input', 'Enter a public GitHub repository, e.g. vercel/next.js');
  s = s.replace(/^git@github\.com:/i, '').replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '');
  s = s.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const parts = s.split('/');
  const owner = parts[0] ?? '';
  const repo = (parts[1] ?? '').replace(/\.git$/i, '');
  if (!NAME.test(owner) || !NAME.test(repo) || repo === '.' || repo === '..') {
    throw new ScanError('invalid-input', `"${input.trim()}" is not a GitHub repository. Use owner/repo.`);
  }
  let ref = '';
  if (parts[2] === 'tree' || parts[2] === 'commit') ref = parts.slice(3).join('/');
  else if (parts.length > 2) {
    throw new ScanError('invalid-input', 'Paste the repository root (owner/repo), not a file or sub-page.');
  }
  return { owner, repo, ref };
}

function rawUrl(base: string, spec: RepoSpec, sha: string, relPath: string): string {
  return `${base}/${spec.owner}/${spec.repo}/${sha}/${relPath.split('/').map(encodeURIComponent).join('/')}`;
}

async function api(
  f: typeof fetch,
  url: string,
  headers: Record<string, string>,
  spec: RepoSpec,
): Promise<Response> {
  let res: Response;
  try {
    res = await f(url, { headers });
  } catch {
    throw new ScanError('network', 'Could not reach GitHub. Check your connection and try again.');
  }
  if (res.ok) return res;
  const remaining = res.headers.get('x-ratelimit-remaining');
  const reset = Number(res.headers.get('x-ratelimit-reset')) || undefined;
  if (res.status === 429 || (res.status === 403 && (remaining === '0' || res.headers.has('retry-after')))) {
    const when = reset ? ` Try again after ${new Date(reset * 1000).toLocaleTimeString()}.` : '';
    throw new ScanError(
      'rate-limited',
      `GitHub's anonymous API limit (60 requests per hour per IP) is used up.${when} You can also paste a token below or run the CLI locally.`,
      reset,
    );
  }
  if (res.status === 404 || res.status === 403 || res.status === 401) {
    throw new ScanError(
      'not-found',
      `${spec.owner}/${spec.repo}${spec.ref ? `@${spec.ref}` : ''} was not found or is not public. Private repositories need the CLI.`,
    );
  }
  if (res.status === 409) {
    throw new ScanError('not-found', `${spec.owner}/${spec.repo} is empty.`);
  }
  throw new ScanError('github-error', `GitHub answered ${res.status}. Try again in a minute.`);
}

async function pool<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]!;
      await work(item);
    }
  });
  await Promise.all(runners);
}

/** Fetch a public repository's tree and score it with the CLI's scanner. */
export async function scanGithubRepo(spec: RepoSpec, options: WebScanOptions = {}): Promise<WebScanResult> {
  const f = options.fetch ?? fetch.bind(globalThis);
  const apiBase = options.apiBase ?? 'https://api.github.com';
  const rawBase = options.rawBase ?? 'https://raw.githubusercontent.com';
  const progress = options.onProgress ?? (() => {});
  const baseHeaders: Record<string, string> = options.token
    ? { Authorization: `Bearer ${options.token}` }
    : {};
  let apiCalls = 0;

  progress('Resolving commit…');
  const ref = spec.ref || 'HEAD';
  const shaRes = await api(
    f,
    `${apiBase}/repos/${spec.owner}/${spec.repo}/commits/${encodeURIComponent(ref)}`,
    { ...baseHeaders, Accept: 'application/vnd.github.sha' },
    spec,
  );
  apiCalls++;
  const sha = (await shaRes.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(sha))
    throw new ScanError('github-error', 'GitHub returned an unexpected commit id.');

  progress('Listing files…');
  const treeRes = await api(
    f,
    `${apiBase}/repos/${spec.owner}/${spec.repo}/git/trees/${sha}?recursive=1`,
    { ...baseHeaders, Accept: 'application/vnd.github+json' },
    spec,
  );
  apiCalls++;
  const tree = (await treeRes.json()) as {
    truncated?: boolean;
    tree: Array<{ path: string; mode: string; type: string; size?: number }>;
  };
  if (tree.truncated) {
    throw new ScanError(
      'too-large',
      'This repository is too large for GitHub to list in one request. Run the CLI locally: npx harness-score .',
    );
  }
  const items: TreeItem[] = [];
  for (const node of tree.tree) {
    if (node.type !== 'blob') continue; // trees are implied; commits are submodules
    items.push({ path: node.path, type: node.mode === '120000' ? 'symlink' : 'file', size: node.size ?? 0 });
  }
  resetVfs(items);

  const fetchBody = async (relPath: string): Promise<string | null> => {
    try {
      const res = await f(rawUrl(rawBase, spec, sha, relPath));
      if (!res.ok) return null;
      // ignoreBOM keeps a leading BOM, exactly like Node's utf8 decoding in the CLI.
      return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await res.arrayBuffer());
    } catch {
      return null;
    }
  };

  const symlinks = items.filter((i) => i.type === 'symlink');
  let filesFetched = 0;
  if (symlinks.length > 0) {
    progress('Resolving symlinks…');
    await pool(symlinks, CONCURRENCY, async (item) => {
      const target = await fetchBody(item.path);
      filesFetched++;
      setSymlinkTarget(item.path, target ?? '.');
    });
  }

  let report: Report | null = null;
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    requested.clear();
    progress(round === 1 ? 'Scanning…' : `Reading ${filesFetched} files…`);
    const config = resolveScanConfig(ROOT, options.config ?? {});
    report = buildReport(ROOT, config);
    const missing = [...requested].filter((p) => !hasBody(p));
    const need = missing.slice(0, BATCH);
    if (missing.length === 0) break;
    if (filesFetched + need.length > MAX_FETCHES) {
      throw new ScanError(
        'too-large',
        `This repository needs more than ${MAX_FETCHES} files read to score. Run the CLI locally: npx harness-score .`,
      );
    }
    await pool(need, CONCURRENCY, async (relPath) => {
      const size = entrySize(relPath);
      const body = size === undefined ? null : await fetchBody(relPath);
      filesFetched++;
      if (filesFetched % 25 === 0) progress(`Reading files… ${filesFetched}`);
      if (body === null) markFailed(relPath);
      else setBody(relPath, body);
    });
    report = null;
  }
  if (!report) {
    throw new ScanError('github-error', 'The scan did not settle. Run the CLI locally for this repository.');
  }
  return {
    report,
    repo: spec,
    sha,
    filesInTree: allFilePaths().length,
    filesFetched,
    apiCalls,
  };
}

export { renderCard } from '../src/report/card.js';
