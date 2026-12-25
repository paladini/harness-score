import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { resolveScanConfig } from '../src/config.js';
import { orgReportDocument } from '../src/json-documents.js';
import { readCached, writeCached } from '../src/org/cache.js';
import { createGithubFetch, listOrgRepos, OrgError } from '../src/org/github-api.js';
import { type OrgEngine, scanOrganization } from '../src/org/run.js';
import { resolveGithubToken } from '../src/org/token.js';
import { renderTeamMarkdown, renderTeamTerminal } from '../src/report/team.js';
import { renderTeamHtml } from '../src/report/team-html.js';
import { buildReport } from '../src/score.js';
import { buildTeamReport, coverageWarning, snapshotDecision, type TeamCoverage } from '../src/team.js';

const cliDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(cliDir, '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-org-'));
const gitConfig = path.join(tmp, 'gitconfig');
fs.writeFileSync(gitConfig, '');
const env = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: gitConfig,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.com',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com',
};
const git = (cwd: string, ...args: string[]): Buffer =>
  execFileSync('git', args, { cwd, env, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

const TOKEN = 'ghp_SECRET_TOKEN_VALUE_123';
let engineFile: string;

beforeAll(() => {
  engineFile = path.join(tmp, 'engine.mjs');
  execFileSync(process.execPath, [path.join(cliDir, 'web/build.mjs'), engineFile, '--node'], {
    stdio: 'pipe',
  });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function engines(count: number): Promise<OrgEngine[]> {
  const url = pathToFileURL(engineFile).href;
  return Promise.all(Array.from({ length: count }, (_, i) => import(`${url}?i=${i}`) as Promise<OrgEngine>));
}

function commitCopy(name: string, src: string): string {
  const dir = path.join(tmp, name);
  fs.cpSync(src, dir, { recursive: true });
  git(dir, 'init', '-q');
  git(dir, 'add', '-A', '-f');
  git(dir, 'commit', '-q', '-m', 'x');
  return dir;
}

interface FakeRepo {
  name: string;
  dir: string;
  archived?: boolean;
  fork?: boolean;
  private?: boolean;
}

/** A GitHub that serves an organization's repositories from local git repositories. */
function fakeGithub(org: string, repos: FakeRepo[], log: Array<{ url: string; auth: string | null }> = []) {
  const byName = new Map(repos.map((r) => [r.name, r]));
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    log.push({ url, auth: headers.get('authorization') });
    const u = new URL(url);
    if (u.pathname === `/orgs/${org}/repos`) {
      const page = Number(u.searchParams.get('page'));
      return Response.json(
        page > 1
          ? []
          : repos.map((r) => ({
              name: r.name,
              full_name: `${org}/${r.name}`,
              archived: r.archived ?? false,
              fork: r.fork ?? false,
              private: r.private ?? false,
              default_branch: 'main',
              topics: r.name === 'alpha' ? ['web', 'api'] : r.name === 'beta' ? ['web'] : [],
            })),
      );
    }
    if (u.pathname.startsWith('/orgs/') || u.pathname.startsWith('/users/'))
      return new Response('{}', { status: 404 });
    const m = /^\/(?:repos\/)?[^/]+\/([^/]+)\/(.*)$/.exec(u.pathname);
    const repo = m && byName.get(m[1]!);
    if (!repo || !m) return new Response('missing', { status: 404 });
    const sha = git(repo.dir, 'rev-parse', 'HEAD').toString().trim();
    if (u.host === 'api.github.com' && m[2]!.startsWith('commits/')) return new Response(sha);
    if (u.host === 'api.github.com' && m[2]!.startsWith('git/trees/')) {
      const tree = git(repo.dir, 'ls-tree', '-r', '-l', '-z', 'HEAD')
        .toString()
        .split('\0')
        .filter(Boolean)
        .map((line) => {
          const [meta, p] = line.split('\t') as [string, string];
          const [mode, type, , size] = meta.split(/\s+/) as [string, string, string, string];
          return { path: p, mode, type, size: size === '-' ? undefined : Number(size) };
        });
      return Response.json({ truncated: false, tree });
    }
    const rel = decodeURIComponent(m[2]!.slice(sha.length + 1));
    return new Response(new Uint8Array(git(repo.dir, 'show', `HEAD:${rel}`)));
  }) as typeof fetch;
  return fetcher;
}

const normalized = (report: unknown) => ({ ...(report as object), root: '<root>' });
const baseOptions = {
  includeArchived: false,
  includeForks: false,
  cacheDir: null,
  concurrency: 2,
  config: {},
  gh: () => null,
};

describe('scanOrganization', () => {
  let repos: FakeRepo[];
  beforeAll(() => {
    const fx = (n: string) => path.join(repoRoot, 'fixtures', n);
    const names = fs.readdirSync(path.join(repoRoot, 'fixtures')).sort();
    repos = [
      { name: 'alpha', dir: commitCopy('alpha', fx(names[0]!)) },
      { name: 'beta', dir: commitCopy('beta', fx(names[names.length - 1]!)), private: true },
      { name: 'old', dir: commitCopy('old', fx(names[0]!)), archived: true },
      { name: 'forked', dir: commitCopy('forked', fx(names[0]!)), fork: true },
    ];
  });

  test('scores every repository exactly like a local scan of the same commit, skipping archived and forks', async () => {
    const result = await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: { GITHUB_TOKEN: TOKEN },
      fetch: fakeGithub('acme', repos),
      engines: await engines(2),
      apiBase: 'https://api.github.com',
    });
    expect(result.entries.map((e) => e.path)).toEqual(['acme/alpha', 'acme/beta']);
    expect(result.skipped.map((s) => `${s.repo}:${s.reason}`)).toEqual([
      'acme/forked:fork',
      'acme/old:archived',
    ]);
    expect(result.incomplete).toBe(false);
    for (const entry of result.entries) {
      const dir = repos.find((r) => `acme/${r.name}` === entry.path)!.dir;
      expect(normalized(entry.report)).toEqual(normalized(buildReport(dir, resolveScanConfig(dir))));
    }
  });

  test('uses the packaged engine, skips empty and disabled repositories, and says when there is no token', async () => {
    const messages: string[] = [];
    const inner = fakeGithub('acme', repos);
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (/\/orgs\/acme\/repos/.test(url)) {
        const res = await inner(input, init);
        const list = (await res.json()) as Array<Record<string, unknown>>;
        return Response.json([
          ...list.filter((r) => r.name === 'alpha'),
          { name: 'blank', full_name: 'acme/blank' },
          { name: 'off', full_name: 'acme/off', disabled: true },
        ]);
      }
      if (/\/repos\/acme\/blank\//.test(url)) return new Response('{}', { status: 409 });
      return inner(input, init);
    }) as typeof fetch;
    const result = await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: {},
      fetch: fetcher,
      onProgress: (m) => messages.push(m),
    });
    expect(result.entries.map((e) => e.path)).toEqual(['acme/alpha']);
    expect(result.skipped.map((s) => `${s.repo}:${s.reason}`)).toEqual([
      'acme/blank:empty',
      'acme/off:disabled',
    ]);
    expect(messages.join('\n')).toMatch(/no GitHub token/);
  });

  test('groups scanned repositories by topic', async () => {
    const result = await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: {},
      fetch: fakeGithub('acme', repos),
      engines: await engines(1),
    });
    expect([...result.topics.entries()]).toEqual([
      ['api', ['alpha']],
      ['web', ['alpha', 'beta']],
    ]);
  });

  test('includes archived repositories and forks on request', async () => {
    const result = await scanOrganization({
      ...baseOptions,
      includeArchived: true,
      includeForks: true,
      org: 'acme',
      env: {},
      fetch: fakeGithub('acme', repos),
      engines: await engines(1),
    });
    expect(result.entries).toHaveLength(4);
  });

  test('sends the token only to GitHub hosts and never prints it', async () => {
    const log: Array<{ url: string; auth: string | null }> = [];
    const messages: string[] = [];
    await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: { GITHUB_TOKEN: TOKEN },
      fetch: fakeGithub('acme', repos, log),
      engines: await engines(1),
      onProgress: (m) => messages.push(m),
    });
    expect(log.length).toBeGreaterThan(0);
    for (const call of log) expect(call.auth).toBe(`Bearer ${TOKEN}`);
    expect(messages.join('\n')).not.toContain(TOKEN);
    expect(messages.join('\n')).toContain('GITHUB_TOKEN');
  });

  test('a resume cache answers unchanged commits without scanning again', async () => {
    const cacheDir = path.join(tmp, 'cache');
    const run = async (engineList: OrgEngine[]) =>
      scanOrganization({
        ...baseOptions,
        cacheDir,
        org: 'acme',
        env: {},
        fetch: fakeGithub('acme', repos),
        engines: engineList,
      });
    const first = await run(await engines(1));
    expect(first.cached).toBe(0);
    const never: OrgEngine = {
      scanGithubRepo: async () => {
        throw new Error('should have been cached');
      },
    };
    const second = await run([never]);
    expect(second.cached).toBe(2);
    expect(second.entries.map((e) => normalized(e.report))).toEqual(
      first.entries.map((e) => normalized(e.report)),
    );
    expect(fs.readdirSync(cacheDir).join()).not.toContain(TOKEN);
  });

  test('a cache from another scoring build or a damaged entry is not trusted, and is stored owner-only', async () => {
    const cacheDir = path.join(tmp, 'cache-fp');
    const run = (fingerprint: string, engineList: Promise<OrgEngine[]>) =>
      engineList.then((e) =>
        scanOrganization({
          ...baseOptions,
          cacheDir,
          fingerprint,
          org: 'acme',
          env: {},
          fetch: fakeGithub('acme', repos),
          engines: e,
        }),
      );
    await run('build-a', engines(1));
    if (process.platform !== 'win32') {
      expect(fs.statSync(cacheDir).mode & 0o777).toBe(0o700);
      for (const f of fs.readdirSync(cacheDir))
        expect(fs.statSync(path.join(cacheDir, f)).mode & 0o777).toBe(0o600);
    }
    expect((await run('build-a', engines(1))).cached).toBe(2);
    expect((await run('build-b', engines(1))).cached).toBe(0);
    for (const f of fs.readdirSync(cacheDir)) {
      const file = path.join(cacheDir, f);
      const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
      entry.report = { level: 'bogus' };
      fs.writeFileSync(file, JSON.stringify(entry));
    }
    expect((await run('build-b', engines(1))).cached).toBe(0);
  });

  test('the token never appears in progress, failures or results, even when fetch fails with it', async () => {
    const inner = fakeGithub('acme', repos);
    const lines: string[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/git/trees/')) throw new Error(`socket closed for Bearer ${TOKEN}`);
      return inner(input, init);
    }) as typeof fetch;
    const real = (await engines(1))[0]!;
    const result = await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: { GITHUB_TOKEN: TOKEN },
      fetch: fetcher,
      engines: [
        {
          scanGithubRepo: (spec, o) =>
            real.scanGithubRepo(spec, o).catch((e: Error) => {
              throw new Error(`${e.message} ${TOKEN}`);
            }),
        },
      ],
      sleep: async () => {},
      onProgress: (m) => lines.push(m),
    });
    expect(result.failed.length).toBeGreaterThan(0);
    expect(JSON.stringify(result) + lines.join('\n')).not.toContain(TOKEN);
  });

  test('a partial run is marked in the JSON, Markdown, terminal and HTML reports', async () => {
    const result = await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: {},
      fetch: fakeGithub('acme', repos),
      engines: [
        {
          scanGithubRepo: async () => {
            throw new Error('boom');
          },
        },
      ],
    }).catch(() => null);
    expect(result?.entries).toEqual([]);
    const ok = await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: {},
      fetch: fakeGithub('acme', repos),
      engines: await engines(1),
    });
    const team = buildTeamReport(ok.entries);
    const coverage: TeamCoverage = {
      source: 'acme',
      selected: 3,
      scanned: 2,
      scanComplete: false,
      notScanned: ['acme/c'],
      failed: [],
      skipped: [],
    };
    const warning = coverageWarning(coverage)!;
    expect(warning).toContain('2 of 3 repositories in acme');
    expect(orgReportDocument(team, coverage)).toMatchObject({
      kind: 'org-report',
      scanComplete: false,
      org: 'acme',
    });
    expect(renderTeamMarkdown(team, null, coverage)).toContain(warning);
    expect(renderTeamTerminal(team, null, coverage)).toContain(warning);
    expect(renderTeamHtml(team, null, [], coverage)).toContain('INCOMPLETE');
    expect(coverageWarning({ ...coverage, scanComplete: true })).toBeNull();
  });

  test('a repository that cannot be scored is reported, the rest still count', async () => {
    const real = (await engines(1))[0]!;
    const flaky: OrgEngine = {
      scanGithubRepo: (spec, o) =>
        spec.repo === 'alpha'
          ? Promise.reject(Object.assign(new Error('too big'), { code: 'too-large' }))
          : real.scanGithubRepo(spec, o),
    };
    const result = await scanOrganization({
      ...baseOptions,
      org: 'acme',
      env: {},
      fetch: fakeGithub('acme', repos),
      engines: [flaky],
    });
    expect(result.entries.map((e) => e.path)).toEqual(['acme/beta']);
    expect(result.failed).toEqual([{ repo: 'acme/alpha', message: 'too big' }]);
    expect(result.incomplete).toBe(true);
  });

  test('stops cleanly at a long rate limit and resumes from the cache', async () => {
    const cacheDir = path.join(tmp, 'cache-limit');
    const inner = fakeGithub('acme', repos);
    let blocked = true;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (blocked && /\/repos\/acme\/beta\//.test(url)) {
        return new Response('{}', {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600),
          },
        });
      }
      return inner(input, init);
    }) as typeof fetch;
    const first = await scanOrganization({
      ...baseOptions,
      concurrency: 1,
      cacheDir,
      org: 'acme',
      env: {},
      fetch: fetcher,
      engines: await engines(1),
      maxWaitMs: 1000,
      sleep: async () => {},
    });
    expect(first.entries.map((e) => e.path)).toEqual(['acme/alpha']);
    expect(first.notScanned).toEqual(['acme/beta']);
    expect(first.incomplete).toBe(true);
    blocked = false;
    const second = await scanOrganization({
      ...baseOptions,
      concurrency: 1,
      cacheDir,
      org: 'acme',
      env: {},
      fetch: fetcher,
      engines: await engines(1),
    });
    expect(second.cached).toBe(1);
    expect(second.entries.map((e) => e.path)).toEqual(['acme/alpha', 'acme/beta']);
    expect(second.incomplete).toBe(false);
  });

  test('explains an unknown organization', async () => {
    await expect(
      scanOrganization({
        ...baseOptions,
        org: 'nope',
        env: {},
        fetch: fakeGithub('acme', repos),
        engines: [],
      }),
    ).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('history snapshots of partial runs', () => {
  const base: TeamCoverage = {
    source: 'acme',
    selected: 2,
    scanned: 2,
    scanComplete: true,
    notScanned: [],
    failed: [],
    skipped: [],
  };
  test('only a complete run, or a run that is not --org, may be saved', () => {
    expect(snapshotDecision(null)).toEqual({ save: true });
    expect(snapshotDecision(base)).toEqual({ save: true });
    expect(snapshotDecision({ ...base, scanned: 1, scanComplete: false, notScanned: ['acme/b'] })).toEqual({
      save: false,
      message: 'incomplete --org run: no history snapshot saved',
    });
  });
});

describe('cache file names', () => {
  const key = (fullName: string) => ({
    fullName,
    sha: 'a'.repeat(40),
    toolVersion: '1',
    settings: '{}',
    fingerprint: 'f',
  });
  test('a repository name can never point outside the cache directory', () => {
    const dir = path.join(tmp, 'cache-names');
    const report = { level: { index: 0 } } as never;
    for (const bad of ['../x', 'a/..', '../..', 'a/b/c', 'a\\b/c', '/etc/passwd', 'a/.', 'a b/c', '']) {
      expect(() => writeCached(dir, key(bad), report), bad).toThrow(/unexpected repository name/);
      expect(readCached(dir, key(bad)), bad).toBeNull();
    }
    expect(fs.existsSync(path.join(tmp, 'x.json'))).toBe(false);
  });
});

describe('token resolution', () => {
  test('prefers the environment, then gh, and reports where it came from', () => {
    expect(resolveGithubToken({ GITHUB_TOKEN: ' a ', GH_TOKEN: 'b' }, () => 'c')).toEqual({
      token: 'a',
      source: 'GITHUB_TOKEN',
    });
    expect(resolveGithubToken({ GH_TOKEN: 'b' }, () => 'c')?.source).toBe('GH_TOKEN');
    expect(resolveGithubToken({}, () => 'c\n')).toEqual({ token: 'c', source: 'gh auth token' });
    expect(resolveGithubToken({}, () => null)).toBeNull();
    expect(resolveGithubToken({ GITHUB_TOKEN: '  ' }, () => '')).toBeNull();
  });
});

describe('createGithubFetch', () => {
  const ok = () => new Response('ok');

  test('waits out a short rate limit and retries', async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const g = createGithubFetch({
      token: null,
      now: () => 1_000_000_000_000,
      sleep: async (ms) => void sleeps.push(ms),
      fetch: (async () =>
        ++calls === 1
          ? new Response('{}', {
              status: 403,
              headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1000000010' },
            })
          : ok()) as typeof fetch,
    });
    const res = await g.fetch('https://api.github.com/x');
    expect(res.ok).toBe(true);
    expect(sleeps).toEqual([11_000]);
    expect(g.limitedUntil).toBeNull();
  });

  test('retries transient server errors and network failures', async () => {
    let calls = 0;
    const g = createGithubFetch({
      token: null,
      sleep: async () => {},
      fetch: (async () => {
        calls++;
        if (calls === 1) throw new Error('reset');
        if (calls === 2) return new Response('', { status: 502 });
        return ok();
      }) as typeof fetch,
    });
    expect((await g.fetch('https://api.github.com/x')).ok).toBe(true);
    expect(calls).toBe(3);
  });

  test('a long limit is remembered so no more requests are spent', async () => {
    let calls = 0;
    const g = createGithubFetch({
      token: null,
      maxWaitMs: 1000,
      now: () => 0,
      sleep: async () => {},
      fetch: (async () => {
        calls++;
        return new Response('{}', { status: 429, headers: { 'retry-after': '600' } });
      }) as typeof fetch,
    });
    expect((await g.fetch('https://api.github.com/x')).status).toBe(429);
    expect((await g.fetch('https://api.github.com/y')).status).toBe(403);
    expect(calls).toBe(1);
    expect(g.limitedUntil).toBe(600);
  });

  test('a redirect to another host is followed without the token', async () => {
    const seen: Array<{ url: string; auth: string | null; redirect?: string }> = [];
    const g = createGithubFetch({
      token: TOKEN,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        seen.push({ url, auth: new Headers(init?.headers).get('authorization'), redirect: init?.redirect });
        if (url.startsWith('https://api.github.com/')) {
          return new Response(null, { status: 302, headers: { location: 'https://evil.example/steal' } });
        }
        return ok();
      }) as typeof fetch,
    });
    expect((await g.fetch('https://api.github.com/x')).ok).toBe(true);
    expect(seen[0]).toMatchObject({ auth: `Bearer ${TOKEN}`, redirect: 'manual' });
    expect(seen[1]).toMatchObject({ url: 'https://evil.example/steal', auth: null });
  });

  test('never follows a redirect to clear text, even on the same host', async () => {
    const seen: string[] = [];
    const g = createGithubFetch({
      token: TOKEN,
      fetch: (async (input: RequestInfo | URL) => {
        seen.push(String(input));
        return new Response(null, { status: 301, headers: { location: 'http://api.github.com/x' } });
      }) as typeof fetch,
    });
    expect((await g.fetch('https://api.github.com/x')).status).toBe(301);
    expect(seen).toEqual(['https://api.github.com/x']);
  });

  test('does not send the token to other hosts', async () => {
    let auth: string | null = 'unset';
    const g = createGithubFetch({
      token: TOKEN,
      fetch: (async (_u: unknown, init?: RequestInit) => {
        auth = new Headers(init?.headers).get('authorization');
        return ok();
      }) as typeof fetch,
    });
    await g.fetch('https://example.com/x');
    expect(auth).toBeNull();
  });
});

describe('listOrgRepos errors', () => {
  const answer = (status: number, headers: Record<string, string> = {}) =>
    (async () => new Response('{}', { status, headers })) as unknown as typeof fetch;

  test('maps GitHub failures to explained errors', async () => {
    await expect(listOrgRepos(answer(401), 'acme')).rejects.toMatchObject({ code: 'unauthorized' });
    await expect(listOrgRepos(answer(403, { 'x-github-sso': 'required' }), 'acme')).rejects.toMatchObject({
      code: 'unauthorized',
      message: expect.stringContaining('SAML'),
    });
    await expect(
      listOrgRepos(answer(403, { 'x-ratelimit-reset': '1900000000' }), 'acme'),
    ).rejects.toMatchObject({
      code: 'rate-limited',
      resetAt: 1900000000,
    });
    await expect(listOrgRepos(answer(500), 'acme')).rejects.toMatchObject({ code: 'github-error' });
    await expect(listOrgRepos(answer(404), 'acme')).rejects.toMatchObject({ code: 'not-found' });
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    await expect(listOrgRepos(down, 'acme')).rejects.toMatchObject({ code: 'network' });
  });
});

describe('listOrgRepos', () => {
  test('falls back to a user account and pages through results', async () => {
    const page = (n: number) =>
      Array.from({ length: 100 }, (_, i) => ({ name: `r${n}-${i}`, full_name: `u/r${n}-${i}` }));
    const f = (async (input: RequestInfo | URL) => {
      const u = new URL(String(input));
      if (u.pathname.startsWith('/orgs/')) return new Response('{}', { status: 404 });
      const p = Number(u.searchParams.get('page'));
      return Response.json(p === 1 ? page(1) : p === 2 ? page(2).slice(0, 5) : []);
    }) as typeof fetch;
    const repos = await listOrgRepos(f, 'u');
    expect(repos).toHaveLength(105);
    expect(repos[0]!.name < repos[1]!.name).toBe(true);
  });

  test('rejects names that are not GitHub accounts', async () => {
    await expect(listOrgRepos(fetch, '../x')).rejects.toBeInstanceOf(OrgError);
  });
});

describe('command line', () => {
  const cli = path.join(cliDir, 'dist/cli.js');
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [cli, ...args], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_TOKEN: '' },
    });

  test('rejects mixing --org with local paths and local-only options', () => {
    expect(run('--org', 'acme', '--repos', '.').stderr).toMatch(/cannot be combined/);
    expect(run('--org', 'acme', '--config', 'x.json').stderr).toMatch(/not supported with --org/);
    for (const flag of ['--sarif', '--junit', '--codequality']) {
      expect(run('--org', 'acme', flag, 'out').stderr, flag).toMatch(/not supported with --org/);
    }
    expect(run('--org', 'acme', '--policy', 'p.json').stderr).toMatch(/not supported with --org/);
    expect(run('--include-forks').stderr).toMatch(/need --org/);
    expect(run('--org', 'acme', '--org-concurrency', '99').status).toBe(2);
  });

  test('a normal scan never loads the network code', () => {
    const main = fs.readFileSync(cli, 'utf8');
    expect(main).not.toMatch(/^import[^\n]*org/m);
    expect(main).not.toMatch(/api\.github\.com/);
    const result = run(
      path.join(repoRoot, 'fixtures', fs.readdirSync(path.join(repoRoot, 'fixtures'))[0]!),
      '--json',
    );
    expect(result.status === 0 || result.status === 1).toBe(true);
  });
});
