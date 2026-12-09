import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { isTrackedPath, readTrackedPaths } from '../src/git-index.js';
import { createScanContext } from '../src/scan.js';
import { check } from './helpers.js';

const tmpDirs: string[] = [];

// Keep the developer's own git config (index.version, hooks, …) out of these repos.
// An empty file rather than os.devNull: on Windows that is \\.\nul, which git can't open as a config file.
const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-gitconfig-'));
const emptyConfig = path.join(configDir, 'gitconfig');
fs.writeFileSync(emptyConfig, '');
const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: emptyConfig,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

function git(cwd: string, ...args: string[]): void {
  // Pipe stderr so a failing git command reports why in the test error.
  execFileSync('git', args, { cwd, env: GIT_ENV, stdio: ['ignore', 'ignore', 'pipe'] });
}

function mkDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-git-'));
  tmpDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

function mkRepo(files: Record<string, string>): string {
  const dir = mkDir(files);
  git(dir, 'init', '-q');
  return dir;
}

const readIndex = (dir: string) => fs.readFileSync(path.join(dir, '.git', 'index'));

/** Damage the trailing checksum of an index file while leaving its entries intact. */
function flipChecksumByte(file: string): void {
  const buf = fs.readFileSync(file);
  buf[buf.length - 1]! ^= 0xff;
  fs.writeFileSync(file, buf);
}

const sharedIndexes = (dir: string) =>
  fs
    .readdirSync(path.join(dir, '.git'))
    .filter((name) => name.startsWith('sharedindex.'))
    .map((name) => path.join(dir, '.git', name));

/** A repository whose index is split: every file below sits in the shared index. */
function mkSplitRepo(files: Record<string, string>): string {
  const dir = mkRepo(files);
  // Stop git from folding the main index back into a new shared index on small changes.
  git(dir, 'config', 'splitIndex.maxPercentChange', '100');
  git(dir, 'add', '-A');
  git(dir, 'update-index', '--split-index');
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true, maxRetries: 3 });
  }
});

afterAll(() => {
  fs.rmSync(configDir, { recursive: true, force: true });
});

describe('HYG-03 with a real git index', () => {
  test('fails on a committed .env that .gitignore lists afterwards', async () => {
    const dir = mkRepo({ '.env': 'API_KEY=sk_live_example' });
    git(dir, 'add', '.env');
    git(dir, 'commit', '-qm', 'add env');
    fs.writeFileSync(path.join(dir, '.gitignore'), '.env\n');

    const result = (await check('HYG-03')).run(createScanContext(dir));
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('tracked by git: .env');
  });

  test('passes on an untracked .env that .gitignore lists', async () => {
    const dir = mkRepo({ '.env': 'API_KEY=sk_live_example', '.gitignore': '.env\n', 'README.md': '# x\n' });
    git(dir, 'add', '-A');

    const ctx = createScanContext(dir);
    expect(ctx.isTracked?.('.env')).toBe(false);
    expect(ctx.isTracked?.('README.md')).toBe(true);
    expect((await check('HYG-03')).run(ctx).passed).toBe(true);
  });

  test('fails when the repository index cannot be read', async () => {
    const dir = mkRepo({ '.env': 'API_KEY=sk_live_example', '.gitignore': '.env\n' });
    fs.writeFileSync(path.join(dir, '.git', 'index'), 'not an index');

    const ctx = createScanContext(dir);
    expect(ctx.isTracked?.('.env')).toBeUndefined();
    const result = (await check('HYG-03')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('Could not read the git index');
    expect(result.evidence).toContain('.env');
  });

  test('fails closed when the index checksum is damaged', async () => {
    const dir = mkRepo({ '.env': 'API_KEY=sk_live_example' });
    git(dir, 'add', '.env');
    git(dir, 'commit', '-qm', 'add env');
    fs.writeFileSync(path.join(dir, '.gitignore'), '.env\n');
    flipChecksumByte(path.join(dir, '.git', 'index'));

    const ctx = createScanContext(dir);
    expect(ctx.isTracked?.('.env')).toBeUndefined();
    const result = (await check('HYG-03')).run(ctx);
    expect(result.passed).toBe(false);
    expect(result.evidence).toContain('Could not read the git index');
  });

  test('falls back to .gitignore outside a git repository', async () => {
    const ctx = createScanContext(mkDir({ '.env': 'API_KEY=sk_live_example', '.gitignore': '.env\n' }));
    expect(ctx.isTracked?.('.env')).toBe(false);
    expect((await check('HYG-03')).run(ctx).passed).toBe(true);
  });
});

describe('readTrackedPaths', () => {
  const files = {
    'README.md': '# x\n',
    'apps/web/.env': 'A=1\n',
    'apps/web/src/index.ts': 'export {};\n',
    [`deep/${'a'.repeat(120)}/file.txt`]: 'x\n',
  };

  test.each([2, 3, 4])('reads index version %i', (version) => {
    const dir = mkRepo(files);
    git(dir, 'add', '-A');
    git(dir, 'update-index', `--index-version=${version}`);
    const expected = Object.keys(files);
    if (version === 3) {
      // Intent-to-add entries carry the extended flags that only version 3 has.
      fs.writeFileSync(path.join(dir, 'intent.txt'), 'x\n');
      git(dir, 'add', '-N', 'intent.txt');
      expected.push('intent.txt');
    }
    expect(fs.readFileSync(path.join(dir, '.git', 'index')).readUInt32BE(4)).toBe(version);
    expect([...readTrackedPaths(dir)!].sort()).toEqual(expected.sort());
  });

  test('scopes paths to a subdirectory scan root', () => {
    const dir = mkRepo(files);
    git(dir, 'add', '-A');
    expect([...readTrackedPaths(path.join(dir, 'apps/web'))!].sort()).toEqual(['.env', 'src/index.ts']);
  });

  test('follows a gitdir file in a linked worktree', () => {
    const dir = mkRepo({ '.env': 'A=1\n' });
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'init');
    const worktree = path.join(dir, 'wt');
    git(dir, 'worktree', 'add', '-q', worktree);
    expect(fs.statSync(path.join(worktree, '.git')).isFile()).toBe(true);
    expect(readTrackedPaths(worktree)).toEqual(new Set(['.env']));
  });

  test('treats a repository without an index as tracking nothing', () => {
    expect(readTrackedPaths(mkRepo({ '.env': 'A=1\n' }))).toEqual(new Set());
  });

  test('returns null for a corrupt index', () => {
    const dir = mkRepo({});
    fs.writeFileSync(path.join(dir, '.git', 'index'), 'not an index');
    expect(readTrackedPaths(dir)).toBeNull();
  });

  test('returns an empty set outside a git repository', () => {
    expect(readTrackedPaths(mkDir({ '.env': 'A=1\n' }))).toEqual(new Set());
  });

  // 150 files so the split-index delete bitmap spans several 64-bit words.
  const many = Object.fromEntries(
    Array.from({ length: 150 }, (_, i) => [`f${String(i).padStart(3, '0')}.txt`, 'x\n']),
  );

  test('merges the shared index of a split index', () => {
    const dir = mkSplitRepo({ '.env': 'A=1\n', ...many });
    fs.writeFileSync(path.join(dir, 'new.txt'), 'x\n');
    git(dir, 'add', 'new.txt');

    const index = readIndex(dir);
    expect(index.includes('link')).toBe(true);
    expect(index.includes('.env')).toBe(false);
    expect(readTrackedPaths(dir)).toEqual(new Set(['.env', 'new.txt', ...Object.keys(many)]));
  });

  test('drops shared entries that a split index deletes', () => {
    const dir = mkSplitRepo({ '.env': 'A=1\n', ...many });
    git(dir, 'rm', '-q', '--cached', '.env', 'f100.txt');

    const index = readIndex(dir);
    expect(index.includes('link')).toBe(true);
    expect(index.includes('f000.txt')).toBe(false);
    const expected = new Set(Object.keys(many));
    expected.delete('f100.txt');
    expect(readTrackedPaths(dir)).toEqual(expected);
  });

  test('returns null when the shared index of a split index is missing', () => {
    const dir = mkSplitRepo({ '.env': 'A=1\n' });
    for (const file of sharedIndexes(dir)) fs.rmSync(file);
    expect(readTrackedPaths(dir)).toBeNull();
  });

  test('returns null when the main index checksum is damaged', () => {
    const dir = mkRepo({ '.env': 'A=1\n' });
    git(dir, 'add', '-A');
    flipChecksumByte(path.join(dir, '.git', 'index'));
    expect(readTrackedPaths(dir)).toBeNull();
  });

  test('returns null when the shared index checksum is damaged', () => {
    const dir = mkSplitRepo({ '.env': 'A=1\n' });
    const shared = sharedIndexes(dir);
    expect(shared).toHaveLength(1);
    flipChecksumByte(shared[0]!);
    expect(readTrackedPaths(dir)).toBeNull();
  });

  test('accepts the all-zero checksum that index.skipHash writes', () => {
    const dir = mkRepo({ '.env': 'A=1\n' });
    git(dir, 'config', 'index.skipHash', 'true');
    git(dir, 'add', '-A');
    expect(
      readIndex(dir)
        .subarray(-20)
        .every((byte) => byte === 0),
    ).toBe(true);
    expect(readTrackedPaths(dir)).toEqual(new Set(['.env']));
  });

  test('reads the SHA-256 checksum of a SHA-256 repository', () => {
    const dir = mkDir({ '.env': 'A=1\n' });
    git(dir, 'init', '-q', '--object-format=sha256');
    git(dir, 'add', '-A');
    expect(readTrackedPaths(dir)).toEqual(new Set(['.env']));
  });

  test('counts files inside a sparse index directory entry as tracked', () => {
    const dir = mkRepo({ 'keep/a.txt': 'x\n', 'secrets/.env': 'A=1\n' });
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'init');
    git(dir, 'sparse-checkout', 'init', '--cone', '--sparse-index');
    git(dir, 'sparse-checkout', 'set', 'keep');

    const tracked = readTrackedPaths(dir)!;
    expect(tracked.has('secrets/')).toBe(true);
    expect(isTrackedPath(tracked, 'secrets/.env')).toBe(true);
    expect(isTrackedPath(tracked, 'keep/a.txt')).toBe(true);
    expect(isTrackedPath(tracked, 'other/.env')).toBe(false);
  });

  // A hand-built empty version 2 index carrying one extension, then its SHA-1 checksum.
  test.each([
    ['abcd', null],
    ['ABCD', new Set()],
  ])('treats unknown extension %j as %j', (signature, expected) => {
    const dir = mkRepo({});
    const header = Buffer.from('DIRC\0\0\0\x02\0\0\0\0', 'latin1');
    const extension = Buffer.alloc(8);
    extension.write(signature, 'latin1');
    const payload = Buffer.concat([header, extension]);
    const checksum = createHash('sha1').update(payload).digest();
    fs.writeFileSync(path.join(dir, '.git', 'index'), Buffer.concat([payload, checksum]));
    expect(readTrackedPaths(dir)).toEqual(expected);
  });
});
