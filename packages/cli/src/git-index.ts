import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

interface ParsedIndex {
  /** Entry paths in index order. Split-index entries that replace a shared entry have an empty path. */
  names: string[];
  /** Present for a split index: the shared index id and the raw bitmaps that follow it. */
  link?: { sharedId: string; bitmaps: Buffer };
}

/**
 * A git index file (versions 2–4), or null when its checksum doesn't match, it is malformed, or it uses a format
 * this parser doesn't support.
 */
function parseIndex(buf: Buffer): ParsedIndex | null {
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'DIRC') return null;
  const version = buf.readUInt32BE(4);
  if (version < 2 || version > 4) return null;
  const count = buf.readUInt32BE(8);
  // The file ends with a checksum of everything before it: SHA-1 (20 bytes) or SHA-256 (32 bytes), matching the
  // repository's object ids.
  for (const [algorithm, hashLength] of [
    ['sha1', 20],
    ['sha256', 32],
  ] as const) {
    if (buf.length < 12 + hashLength) continue;
    const checksum = buf.subarray(buf.length - hashLength);
    // index.skipHash writes an all-zero checksum, which git accepts without verifying.
    const skipped = checksum.every((byte) => byte === 0);
    const payload = buf.subarray(0, buf.length - hashLength);
    if (!skipped && !createHash(algorithm).update(payload).digest().equals(checksum)) continue;
    const parsed = parseWithHashLength(buf, version, count, hashLength);
    if (parsed) return parsed;
  }
  return null;
}

function parseWithHashLength(
  buf: Buffer,
  version: number,
  count: number,
  hashLength: number,
): ParsedIndex | null {
  const names: string[] = [];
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
    names.push(name.toString('utf8'));
  }

  // Extensions follow the entries; the file ends with a checksum of hashLength bytes.
  const parsed: ParsedIndex = { names };
  const end = buf.length - hashLength;
  while (offset < end) {
    if (offset + 8 > end) return null;
    const signature = buf.toString('latin1', offset, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + buf.readUInt32BE(offset + 4);
    if (dataEnd > end) return null;
    if (signature === 'link') {
      if (dataEnd - dataStart < hashLength) return null;
      parsed.link = {
        sharedId: buf.toString('hex', dataStart, dataStart + hashLength),
        bitmaps: buf.subarray(dataStart + hashLength, dataEnd),
      };
    } else if (signature !== 'sdir' && /^[a-z]/.test(signature)) {
      // A lowercase signature marks an extension readers must understand to get the entry list right.
      return null;
    }
    offset = dataEnd;
  }
  return offset === end ? parsed : null;
}

/**
 * Positions below `limit` set in a git EWAH bitmap at the start of `buf`, or
 * null when it is malformed. Each 64-bit word is read as two 32-bit halves.
 */
function ewahSetBits(buf: Buffer, limit: number): Set<number> | null {
  if (buf.length < 8) return null;
  const wordCount = buf.readUInt32BE(4);
  if (buf.length < 8 + wordCount * 8 + 4) return null;
  const word = (i: number) => ({ hi: buf.readUInt32BE(8 + i * 8), lo: buf.readUInt32BE(12 + i * 8) });
  const bits = new Set<number>();
  let pos = 0;
  let i = 0;
  while (i < wordCount && pos < limit) {
    // Run-length word: bit 0 is the run's value, bits 1–32 its length in words, bits 33–63 the literal words after it.
    const { hi, lo } = word(i++);
    const runBits = ((lo >>> 1) + (hi & 1) * 2 ** 31) * 64;
    if (lo & 1) for (let p = pos; p < Math.min(pos + runBits, limit); p++) bits.add(p);
    pos += runBits;
    for (let k = hi >>> 1; k > 0; k--) {
      if (i >= wordCount) return null;
      const literal = word(i++);
      for (let b = 0; b < 64; b++) {
        const set = b < 32 ? (literal.lo >>> b) & 1 : (literal.hi >>> (b - 32)) & 1;
        if (set && pos + b < limit) bits.add(pos + b);
      }
      pos += 64;
    }
  }
  return bits;
}

/** Paths in the index at `indexPath`, merged with its shared index when split-index is on; null when unreadable. */
function readIndexPaths(indexPath: string): Set<string> | null {
  const main = parseIndex(fs.readFileSync(indexPath));
  if (!main) return null;
  const paths = new Set(main.names.filter((name) => name !== ''));
  if (!main.link) return main.names.includes('') ? null : paths;
  if (/^0+$/.test(main.link.sharedId)) return paths;
  const shared = parseIndex(
    fs.readFileSync(path.join(path.dirname(indexPath), `sharedindex.${main.link.sharedId}`)),
  );
  if (!shared || shared.link) return null;
  // The first bitmap marks shared entries this index deletes; the second (replacements) keeps their paths.
  const deleted =
    main.link.bitmaps.length > 0 ? ewahSetBits(main.link.bitmaps, shared.names.length) : new Set();
  if (!deleted) return null;
  shared.names.forEach((name, i) => {
    if (!deleted.has(i)) paths.add(name);
  });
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
 * Paths git tracks, relative to `root`. Empty when `root` isn't inside a git
 * repository (nothing is tracked) or the repository has no index yet. Null
 * when there is a repository but its index can't be read or uses a format
 * this parser doesn't support, so tracking state is unknown.
 */
export function readTrackedPaths(root: string): Set<string> | null {
  let top = root;
  while (!fs.existsSync(path.join(top, '.git'))) {
    const parent = path.dirname(top);
    if (parent === top) return new Set();
    top = parent;
  }
  try {
    const gitDir = resolveGitDir(path.join(top, '.git'));
    if (!gitDir) return null;
    const indexPath = path.join(gitDir, 'index');
    if (!fs.existsSync(indexPath)) return new Set();
    const paths = readIndexPaths(indexPath);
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

/** Whether `relPath` is in `tracked`, counting files inside a sparse index's collapsed directory entries (`dir/`). */
export function isTrackedPath(tracked: ReadonlySet<string>, relPath: string): boolean {
  if (tracked.has(relPath)) return true;
  for (let i = relPath.indexOf('/'); i !== -1; i = relPath.indexOf('/', i + 1)) {
    if (tracked.has(relPath.slice(0, i + 1))) return true;
  }
  return false;
}
