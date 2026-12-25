/**
 * GitHub access for `--org`: a fetch that adds the token to GitHub hosts only,
 * waits out rate limits when the wait is short, retries transient failures, and
 * the paginated repository listing.
 * @module
 */

export type Sleep = (ms: number) => Promise<void>;

export class OrgError extends Error {
  constructor(
    readonly code:
      | 'invalid-input'
      | 'not-found'
      | 'unauthorized'
      | 'rate-limited'
      | 'network'
      | 'github-error',
    message: string,
    /** For `rate-limited`: when the limit resets, as epoch seconds. */
    readonly resetAt?: number,
  ) {
    super(message);
    this.name = 'OrgError';
  }
}

export interface GithubFetchOptions {
  fetch?: typeof fetch;
  token: string | null;
  /** Hosts that may receive the token; every other host is fetched without it. */
  hosts?: string[];
  /** The host whose requests count against the REST rate limit. */
  apiHost?: string;
  sleep?: Sleep;
  /** Epoch milliseconds; a seam for tests. */
  now?: () => number;
  /** Longest rate-limit wait taken in one go; a longer one stops the run instead. */
  maxWaitMs?: number;
  onWait?: (message: string) => void;
}

export interface GithubFetch {
  fetch: typeof fetch;
  /** Set once a limit was hit whose wait exceeds `maxWaitMs`: epoch seconds, or 0 when unknown. */
  readonly limitedUntil: number | null;
  /** Number of requests sent to the API host, for the summary. */
  readonly requests: number;
}

const DEFAULT_HOSTS = ['api.github.com', 'raw.githubusercontent.com'];
const ATTEMPTS = 4;

/** Seconds to wait, or null when the response is not a rate-limit answer. */
function limitWait(res: Response, nowMs: number): { seconds: number; resetAt: number } | null {
  const retryAfter = Number(res.headers.get('retry-after'));
  const remaining = res.headers.get('x-ratelimit-remaining');
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  const limited = res.status === 429 || (res.status === 403 && (remaining === '0' || retryAfter > 0));
  if (!limited) return null;
  if (retryAfter > 0) return { seconds: retryAfter, resetAt: Math.ceil(nowMs / 1000) + retryAfter };
  if (reset > 0) return { seconds: Math.max(1, reset - Math.floor(nowMs / 1000) + 1), resetAt: reset };
  return { seconds: 60, resetAt: Math.ceil(nowMs / 1000) + 60 };
}

export function createGithubFetch(options: GithubFetchOptions): GithubFetch {
  const base = options.fetch ?? fetch.bind(globalThis);
  const hosts = new Set(options.hosts ?? DEFAULT_HOSTS);
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const maxWaitMs = options.maxWaitMs ?? 120_000;
  const state = { limitedUntil: null as number | null, requests: 0 };

  // Redirects are followed by hand so the token provably never leaves the GitHub hosts: a hop to
  // any other host is sent without it, and a hop to a non-https URL is refused.
  const followRedirects = async (
    first: URL,
    firstHeaders: Headers,
    init?: RequestInit,
  ): Promise<Response> => {
    let current = first;
    let headers = firstHeaders;
    for (let hop = 0; hop <= 3; hop++) {
      const res = await base(current.href, { ...init, headers, redirect: 'manual' });
      const location = res.headers.get('location');
      if (![301, 302, 303, 307, 308].includes(res.status) || !location) return res;
      const target = new URL(location, current);
      // Never follow into clear text, on any host: the 3xx is returned unchanged.
      if (target.protocol !== 'https:') return res;
      if (!hosts.has(target.host)) {
        headers = new Headers(headers);
        headers.delete('authorization');
      }
      current = target;
    }
    throw new Error('too many redirects');
  };
  const wrapped = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    if (!headers.has('user-agent')) headers.set('user-agent', 'harness-score');
    if (options.token && hosts.has(url.host)) headers.set('authorization', `Bearer ${options.token}`);
    const isApi = url.host === (options.apiHost ?? 'api.github.com');
    for (let attempt = 1; ; attempt++) {
      // Once a long limit is known, do not spend more requests that would be refused.
      if (state.limitedUntil !== null && isApi) {
        return new Response('{}', {
          status: 403,
          headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(state.limitedUntil) },
        });
      }
      if (isApi) state.requests++;
      let res: Response;
      try {
        res = await followRedirects(url, headers, init);
      } catch (error) {
        if (attempt >= ATTEMPTS) throw error;
        await sleep(1000 * 2 ** (attempt - 1));
        continue;
      }
      const wait = limitWait(res, now());
      if (wait) {
        if (wait.seconds * 1000 > maxWaitMs || attempt >= ATTEMPTS) {
          if (isApi) state.limitedUntil = wait.resetAt;
          return res;
        }
        options.onWait?.(`GitHub rate limit reached; waiting ${wait.seconds}s`);
        await sleep(wait.seconds * 1000);
        continue;
      }
      if ([500, 502, 503, 504].includes(res.status) && attempt < ATTEMPTS) {
        await sleep(1000 * 2 ** (attempt - 1));
        continue;
      }
      return res;
    }
  }) as typeof fetch;

  return {
    fetch: wrapped,
    get limitedUntil() {
      return state.limitedUntil;
    },
    get requests() {
      return state.requests;
    },
  };
}

/** One repository as listed by the GitHub API. */
export interface OrgRepo {
  name: string;
  fullName: string;
  archived: boolean;
  fork: boolean;
  disabled: boolean;
  private: boolean;
  defaultBranch: string;
  /** GitHub topics, sorted. */
  topics: string[];
}

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

export function validateOwner(name: string): void {
  if (!OWNER.test(name)) {
    throw new OrgError('invalid-input', `"${name}" is not a GitHub organization or user name`);
  }
}

interface ApiRepo {
  name: string;
  full_name: string;
  archived?: boolean;
  fork?: boolean;
  disabled?: boolean;
  private?: boolean;
  default_branch?: string;
  topics?: string[];
}

async function listPages(
  f: typeof fetch,
  apiBase: string,
  route: string,
  query: string,
): Promise<ApiRepo[] | 'not-found'> {
  const out: ApiRepo[] = [];
  for (let page = 1; page <= 100; page++) {
    let res: Response;
    try {
      res = await f(`${apiBase}${route}?${query}&per_page=100&page=${page}`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
    } catch {
      throw new OrgError('network', 'Could not reach GitHub. Check your connection and try again.');
    }
    if (res.status === 404) return 'not-found';
    if (res.status === 401) {
      throw new OrgError(
        'unauthorized',
        'GitHub rejected the token (401). Check GITHUB_TOKEN or run `gh auth login`.',
      );
    }
    if (res.status === 403 && res.headers.has('x-github-sso')) {
      throw new OrgError(
        'unauthorized',
        'This organization requires SAML SSO: authorize the token for it on GitHub, then run again.',
      );
    }
    if (!res.ok) {
      const reset = Number(res.headers.get('x-ratelimit-reset')) || undefined;
      if (res.status === 403 || res.status === 429) {
        throw new OrgError('rate-limited', 'GitHub rate limit reached while listing repositories.', reset);
      }
      throw new OrgError('github-error', `GitHub answered ${res.status} while listing repositories.`);
    }
    const batch = (await res.json()) as ApiRepo[];
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

/**
 * List every repository the token can see for an organization, or the public
 * ones of a user account when no such organization exists. Sorted by name.
 */
export async function listOrgRepos(
  f: typeof fetch,
  owner: string,
  apiBase = 'https://api.github.com',
): Promise<OrgRepo[]> {
  validateOwner(owner);
  let raw = await listPages(f, apiBase, `/orgs/${owner}/repos`, 'type=all');
  if (raw === 'not-found') raw = await listPages(f, apiBase, `/users/${owner}/repos`, 'type=owner');
  if (raw === 'not-found') {
    throw new OrgError(
      'not-found',
      `"${owner}" was not found on GitHub (or it is private and the token cannot see it).`,
    );
  }
  return raw
    .map((r) => ({
      name: r.name,
      fullName: r.full_name,
      archived: r.archived === true,
      fork: r.fork === true,
      disabled: r.disabled === true,
      private: r.private === true,
      defaultBranch: r.default_branch ?? '',
      topics: [...(r.topics ?? [])].sort(),
    }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
