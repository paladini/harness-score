import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { resolveScanConfig } from '../src/config.js';
import { buildReport } from '../src/score.js';

type WebModule = typeof import('../web/github.js');

const cliDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(cliDir, '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-web-'));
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

let web: WebModule;

beforeAll(async () => {
  const out = path.join(tmp, 'web.mjs');
  execFileSync(process.execPath, [path.join(cliDir, 'web/build.mjs'), out], { stdio: 'pipe' });
  web = (await import(pathToFileURL(out).href)) as WebModule;
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Commit a copy of `src` as a fresh git repository. */
function commitCopy(name: string, src: string, archive = false): string {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir);
  if (archive) {
    const tar = git(src, 'archive', 'HEAD');
    execFileSync('tar', ['-x', '-C', dir], { input: tar });
  } else {
    fs.cpSync(src, dir, { recursive: true });
  }
  git(dir, 'init', '-q');
  git(dir, 'add', '-A', '-f');
  git(dir, 'commit', '-q', '-m', 'x');
  return dir;
}

/** A fetch that answers GitHub's API and raw host from a local git repository. */
function fakeGithub(dir: string, counters = { api: 0, raw: 0 }): typeof fetch {
  const sha = git(dir, 'rev-parse', 'HEAD').toString().trim();
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/commits/')) {
      counters.api++;
      return new Response(sha);
    }
    if (url.includes('/git/trees/')) {
      counters.api++;
      const tree = git(dir, 'ls-tree', '-r', '-l', '-z', 'HEAD')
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
    counters.raw++;
    const rel = decodeURIComponent(url.split(`/${sha}/`)[1]!);
    return new Response(new Uint8Array(git(dir, 'show', `HEAD:${rel}`)));
  }) as typeof fetch;
}

function normalized(report: unknown): unknown {
  return { ...(report as object), root: '<root>' };
}

describe('browser scan parity with the CLI', () => {
  const fixtures = fs.readdirSync(path.join(repoRoot, 'fixtures')).sort();

  test.each(fixtures)('fixture %s scores identically', async (name) => {
    const dir = commitCopy(`fx-${name}`, path.join(repoRoot, 'fixtures', name));
    const cli = buildReport(dir, resolveScanConfig(dir));
    const { report } = await web.scanGithubRepo(
      { owner: 'o', repo: 'r', ref: '' },
      { fetch: fakeGithub(dir) },
    );
    expect(normalized(report)).toEqual(normalized(cli));
  });

  test('this repository scores identically, reading only the files it needs', async () => {
    let dir: string;
    try {
      dir = commitCopy('self', repoRoot, true);
    } catch {
      return; // no git history available (e.g. a source tarball)
    }
    const counters = { api: 0, raw: 0 };
    const cli = buildReport(dir, resolveScanConfig(dir));
    const result = await web.scanGithubRepo(
      { owner: 'o', repo: 'r', ref: '' },
      { fetch: fakeGithub(dir, counters) },
    );
    expect(normalized(result.report)).toEqual(normalized(cli));
    expect(counters.api).toBe(2);
    expect(result.filesFetched).toBeLessThan(result.filesInTree);
  });
});

describe('browser scan errors and input', () => {
  test('parses repository inputs', () => {
    const p = web.parseRepoInput;
    expect(p('vercel/next.js')).toEqual({ owner: 'vercel', repo: 'next.js', ref: '' });
    expect(p('https://github.com/a/b.git')).toEqual({ owner: 'a', repo: 'b', ref: '' });
    expect(p('github.com/a/b/tree/feat/x?tab=1')).toEqual({ owner: 'a', repo: 'b', ref: 'feat/x' });
    expect(() => p('')).toThrow(/Enter a public/);
    expect(() => p('nope')).toThrow(/owner\/repo/);
    expect(() => p('a/b/blob/main/x.md')).toThrow(/repository root/);
  });

  test('explains rate limits with the reset time', async () => {
    const limited = (async () =>
      new Response('{}', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1900000000' },
      })) as unknown as typeof fetch;
    await expect(
      web.scanGithubRepo({ owner: 'a', repo: 'b', ref: '' }, { fetch: limited }),
    ).rejects.toMatchObject({ code: 'rate-limited', resetAt: 1900000000 });
  });

  test('reports missing or private repositories', async () => {
    const missing = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
    await expect(
      web.scanGithubRepo({ owner: 'a', repo: 'b', ref: '' }, { fetch: missing }),
    ).rejects.toMatchObject({ code: 'not-found' });
  });

  test('refuses a tree GitHub had to truncate', async () => {
    const sha = 'a'.repeat(40);
    const f = (async (u: RequestInfo | URL) =>
      String(u).includes('/commits/')
        ? new Response(sha)
        : Response.json({ truncated: true, tree: [] })) as typeof fetch;
    await expect(web.scanGithubRepo({ owner: 'a', repo: 'b', ref: '' }, { fetch: f })).rejects.toMatchObject({
      code: 'too-large',
    });
  });

  test('reports a network failure', async () => {
    const down = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    await expect(
      web.scanGithubRepo({ owner: 'a', repo: 'b', ref: '' }, { fetch: down }),
    ).rejects.toMatchObject({ code: 'network' });
  });
});
