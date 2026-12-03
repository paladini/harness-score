import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { readTrackedPaths } from '../src/git-index.js';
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

function mkRepo(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-git-'));
  tmpDirs.push(dir);
  git(dir, 'init', '-q');
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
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
});
