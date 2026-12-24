/**
 * In-memory read-only filesystem that stands in for `node:fs` in the browser
 * bundle, so the unchanged scanner runs against a GitHub tree. The scanner's
 * `read()` is synchronous, so file bodies are fetched ahead of time; a read of
 * a body that is not loaded yet is recorded in `requested` so the caller can
 * fetch it and scan again.
 */

export type VfsEntry = { type: 'file'; size: number } | { type: 'symlink'; target: string } | { type: 'dir' };

export const ROOT = '/repo';

const entries = new Map<string, VfsEntry>();
const children = new Map<string, string[]>();
const bodies = new Map<string, string>();
/** Repo-relative paths whose bodies were read before being loaded. */
export const requested = new Set<string>();

export interface TreeItem {
  path: string;
  type: 'file' | 'symlink';
  size: number;
}

export function resetVfs(items: TreeItem[]): void {
  entries.clear();
  children.clear();
  bodies.clear();
  failed.clear();
  requested.clear();
  entries.set(ROOT, { type: 'dir' });
  children.set(ROOT, []);
  for (const item of items) {
    const parts = item.path.split('/');
    let parent = ROOT;
    for (let i = 0; i < parts.length - 1; i++) {
      const dir = `${parent}/${parts[i]}`;
      if (!entries.has(dir)) {
        entries.set(dir, { type: 'dir' });
        children.set(dir, []);
        children.get(parent)!.push(parts[i]!);
      }
      parent = dir;
    }
    const abs = `${ROOT}/${item.path}`;
    const name = parts[parts.length - 1]!;
    entries.set(
      abs,
      item.type === 'symlink' ? { type: 'symlink', target: '' } : { type: 'file', size: item.size },
    );
    children.get(parent)!.push(name);
  }
}

export function setSymlinkTarget(relPath: string, target: string): void {
  entries.set(`${ROOT}/${relPath}`, { type: 'symlink', target });
}

export function setBody(relPath: string, text: string): void {
  bodies.set(relPath, text);
}

const failed = new Set<string>();

export function markFailed(relPath: string): void {
  failed.add(relPath);
}

export function hasBody(relPath: string): boolean {
  return bodies.has(relPath);
}

/** Paths of every non-directory entry, repo-relative. */
export function allFilePaths(): string[] {
  const out: string[] = [];
  for (const [abs, e] of entries) if (e.type !== 'dir') out.push(abs.slice(ROOT.length + 1));
  return out;
}

export function entrySize(relPath: string): number | undefined {
  const e = entries.get(`${ROOT}/${relPath}`);
  return e?.type === 'file' ? e.size : undefined;
}

function enoent(p: string): Error {
  const err = new Error(`ENOENT: no such file or directory, '${p}'`) as NodeJS.ErrnoException;
  err.code = 'ENOENT';
  return err;
}

function normalize(p: string): string {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return `/${out.join('/')}`;
}

/** Follow symlinks to the final entry; returns the resolved absolute path. */
function resolveLinks(p: string): string {
  let current = normalize(p);
  for (let hops = 0; hops < 40; hops++) {
    // Resolve symlinked ancestors first, then the leaf.
    const parts = current.split('/').filter(Boolean);
    let acc = '';
    let changed = false;
    for (let i = 0; i < parts.length; i++) {
      acc = `${acc}/${parts[i]}`;
      const e = entries.get(acc);
      if (e?.type === 'symlink') {
        const base = acc.slice(0, acc.lastIndexOf('/')) || '/';
        const target = e.target.startsWith('/') ? e.target : `${base}/${e.target}`;
        current = normalize(`${target}/${parts.slice(i + 1).join('/')}`);
        changed = true;
        break;
      }
    }
    if (!changed) return current;
  }
  const err = new Error(`ELOOP: too many symbolic links encountered, '${p}'`) as NodeJS.ErrnoException;
  err.code = 'ELOOP';
  throw err;
}

class Dirent {
  constructor(
    readonly name: string,
    private readonly kind: VfsEntry['type'],
  ) {}
  isDirectory() {
    return this.kind === 'dir';
  }
  isFile() {
    return this.kind === 'file';
  }
  isSymbolicLink() {
    return this.kind === 'symlink';
  }
}

class Stats {
  constructor(
    private readonly kind: VfsEntry['type'],
    readonly size: number,
  ) {}
  isDirectory() {
    return this.kind === 'dir';
  }
  isFile() {
    return this.kind === 'file';
  }
  isSymbolicLink() {
    return this.kind === 'symlink';
  }
}

export function readdirSync(dir: string, _opts?: unknown): Dirent[] {
  const abs = resolveLinks(dir);
  const names = children.get(abs);
  if (!names) throw enoent(dir);
  return names.map((n) => new Dirent(n, entries.get(`${abs === '/' ? '' : abs}/${n}`)!.type));
}

export function statSync(p: string): Stats {
  const abs = resolveLinks(p);
  const e = entries.get(abs);
  if (!e) throw enoent(p);
  return new Stats(e.type, e.type === 'file' ? e.size : 0);
}

export function existsSync(p: string): boolean {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}

export function realpathSync(p: string): string {
  const abs = resolveLinks(p);
  if (!entries.has(abs)) throw enoent(p);
  return abs;
}

export function readFileSync(p: string, _enc?: unknown): string {
  const abs = resolveLinks(p);
  const e = entries.get(abs);
  if (e?.type !== 'file') throw enoent(p);
  const rel = abs.slice(ROOT.length + 1);
  if (failed.has(rel)) throw enoent(p);
  const body = bodies.get(rel);
  if (body === undefined) {
    requested.add(rel);
    const err = new Error(`EAGAIN: body not loaded yet, '${p}'`) as NodeJS.ErrnoException;
    err.code = 'EAGAIN';
    throw err;
  }
  return body;
}

export function writeFileSync(): never {
  throw new Error('read-only filesystem');
}

export function homedir(): string {
  return '/home/none';
}
