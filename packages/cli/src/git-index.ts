import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Paths listed in a git index file (versions 2–4), or null when the buffer
 * is not an index this parser understands.
 */
export function parseGitIndexPaths(buf: Buffer): Set<string> | null {
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'DIRC') return null;
  const version = buf.readUInt32BE(4);
  if (version < 2 || version > 4) return null;
  const count = buf.readUInt32BE(8);
  // SHA-1 repositories store 20-byte object ids, SHA-256 ones 32 bytes.
  for (const hashLength of [20, 32]) {
    const paths = parseEntries(buf, version, count, hashLength);
    if (paths) return paths;
  }
  return null;
}

function parseEntries(buf: Buffer, version: number, count: number, hashLength: number): Set<string> | null {
  const paths = new Set<string>();
  let offset = 12;
  let previous: Buffer = Buffer.alloc(0);
  for (let n = 0; n < count; n++) {
    const start = offset;
    const flagsAt = start + 40 + hashLength;
    if (flagsAt + 2 > buf.length) return null;
    const flags = buf.readUInt16BE(flagsAt);
    let nameAt = flagsAt + 2;
    if (flags & 0x4000) {
      if (version < 3) return null;
      nameAt += 2;
    }
    let name: Buffer;
    if (version === 4) {
      // Path is prefix-compressed: a varint of bytes to drop from the previous path, then the NUL-terminated rest.
      let p = nameAt;
      if (p >= buf.length) return null;
      let c = buf[p++]!;
      let strip = c & 0x7f;
      while (c & 0x80) {
        if (p >= buf.length || strip > 0xffffff) return null;
        c = buf[p++]!;
        strip = (strip + 1) * 128 + (c & 0x7f);
      }
      if (strip > previous.length) return null;
      const end = buf.indexOf(0, p);
      if (end === -1) return null;
      name = Buffer.concat([previous.subarray(0, previous.length - strip), buf.subarray(p, end)]);
      offset = end + 1;
    } else {
      const end = buf.indexOf(0, nameAt);
      if (end === -1) return null;
      name = buf.subarray(nameAt, end);
      // Entries are NUL-padded to a multiple of 8 bytes.
      offset = start + Math.floor((end - start + 8) / 8) * 8;
      if (offset > buf.length) return null;
    }
    const nameLength = flags & 0x0fff;
    if (nameLength !== 0x0fff && name.length !== nameLength) return null;
    previous = name;
    paths.add(name.toString('utf8'));
  }
  return paths;
}

/** The git directory a `.git` entry points at: the directory itself, or the target of a `gitdir:` file (worktrees, submodules). */
function resolveGitDir(dotGit: string): string | null {
  const stat = fs.statSync(dotGit);
  if (stat.isDirectory()) return dotGit;
  const match = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(dotGit, 'utf8'));
  return match ? path.resolve(path.dirname(dotGit), match[1]!) : null;
}

/**
 * Tracked paths relative to `root`, read from the git index of the repository
 * containing it. Null when `root` is not inside a git repository or the index
 * can't be read. A repository without an index yet tracks nothing.
 */
export function readTrackedPaths(root: string): Set<string> | null {
  try {
    let top = root;
    while (!fs.existsSync(path.join(top, '.git'))) {
      const parent = path.dirname(top);
      if (parent === top) return null;
      top = parent;
    }
    const gitDir = resolveGitDir(path.join(top, '.git'));
    if (!gitDir) return null;
    const indexPath = path.join(gitDir, 'index');
    if (!fs.existsSync(indexPath)) return new Set();
    const paths = parseGitIndexPaths(fs.readFileSync(indexPath));
    if (!paths) return null;
    const prefix = path.relative(top, root).split(path.sep).join('/');
    if (prefix === '') return paths;
    const scoped = new Set<string>();
    for (const p of paths) {
      if (p.startsWith(`${prefix}/`)) scoped.add(p.slice(prefix.length + 1));
    }
    return scoped;
  } catch {
    return null;
  }
}
