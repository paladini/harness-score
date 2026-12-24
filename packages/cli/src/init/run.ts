import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolveScanConfig } from '../config.js';
import { createScanContext } from '../scan.js';
import { buildReportFromContext } from '../score.js';
import type { Report, ScanContext } from '../types.js';
import { compareLexically } from '../util.js';
import { detectFacts } from './facts.js';
import { type GeneratedFile, type NotGenerated, planGeneration } from './generate.js';

export interface InitOptions {
  root: string;
  write: boolean;
  force: boolean;
}

export type FileAction = 'create' | 'overwrite' | 'skip-exists' | 'skip-symlink';

export interface InitResult {
  root: string;
  written: boolean;
  files: Array<{ path: string; action: FileAction; content: string; basis: string[] }>;
  notGenerated: NotGenerated[];
  before: { level: number; levelName: string; percent: number };
  after: { level: number; levelName: string; percent: number };
  /** Failed checks that this command cannot fix, highest points first. */
  remaining: Array<{ id: string; title: string; points: number }>;
}

/** A scan context that also sees files that do not exist on disk yet, so the preview can score them. */
function withVirtualFiles(base: ScanContext, virtual: Map<string, string>): ScanContext {
  if (virtual.size === 0) return base;
  const files = [...new Set([...base.files, ...virtual.keys()])].sort(compareLexically);
  const cache = new Map<string, string[]>();
  return {
    ...base,
    files,
    has: (rel) => virtual.has(rel) || base.has(rel),
    hasDirectory: (rel) => files.some((f) => f.startsWith(`${rel.replace(/\/$/, '')}/`)),
    read: (rel) => virtual.get(rel) ?? base.read(rel),
    matching(re) {
      const key = re.toString();
      let hit = cache.get(key);
      if (!hit) {
        hit = files.filter((f) => re.test(f));
        cache.set(key, hit);
      }
      return hit;
    },
    matchingGlob: undefined,
    isTracked: (rel) => (virtual.has(rel) ? false : base.isTracked?.(rel)),
  };
}

function summary(report: Report): InitResult['before'] {
  return { level: report.level.index, levelName: report.level.name, percent: report.score.percent };
}

function existsAsFile(abs: string): 'file' | 'symlink' | 'none' {
  try {
    const stat = fs.lstatSync(abs);
    return stat.isSymbolicLink() ? 'symlink' : 'file';
  } catch {
    return 'none';
  }
}

/** True when the file's parent directories stay inside the root, with no symbolic link on the way. */
function parentsAreReal(root: string, rel: string): boolean {
  let current = root;
  for (const segment of path.dirname(rel).split('/')) {
    if (segment === '.') continue;
    current = path.join(current, segment);
    const state = existsAsFile(current);
    if (state === 'none') return true;
    if (state === 'symlink') return false;
  }
  return true;
}

function actionFor(root: string, file: GeneratedFile, force: boolean): FileAction {
  if (!parentsAreReal(root, file.path)) return 'skip-symlink';
  const state = existsAsFile(path.join(root, file.path));
  if (state === 'none') return 'create';
  if (state === 'symlink') return 'skip-symlink';
  return force ? 'overwrite' : 'skip-exists';
}

export function planInit(options: InitOptions): InitResult {
  const root = path.resolve(options.root);
  const config = resolveScanConfig(root, {});
  const ctx = createScanContext(root, { includePaths: config.scan?.includePaths ?? [] });
  const before = buildReportFromContext(ctx, ctx, config, undefined);
  const facts = detectFacts(ctx, path.basename(root));
  const gitRepo = fs.existsSync(path.join(root, '.git'));
  const plan = planGeneration(facts, gitRepo);

  const files = plan.files.map((file) => ({
    path: file.path,
    action: actionFor(root, file, options.force),
    content: file.content,
    basis: file.basis,
  }));
  const virtual = new Map<string, string>();
  for (const f of files)
    if (f.action === 'create' || f.action === 'overwrite') virtual.set(f.path, f.content);
  const projected = withVirtualFiles(ctx, virtual);
  const after = buildReportFromContext(projected, projected, config, undefined);

  const remaining = after.checks
    .filter((c) => !c.passed && c.applicable !== false && c.severity !== 'off')
    .map((c) => ({ id: c.id, title: c.title, points: c.points }))
    .sort((a, b) => b.points - a.points || compareLexically(a.id, b.id));
  return {
    root,
    written: false,
    files,
    notGenerated: plan.notGenerated,
    before: summary(before),
    after: summary(after),
    remaining,
  };
}

/** Write the planned files. Refuses to follow symlinks and never touches a path outside the root. */
export function applyInit(result: InitResult): InitResult {
  for (const file of result.files) {
    if (file.action !== 'create' && file.action !== 'overwrite') continue;
    const abs = path.join(result.root, file.path);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, file.content, { encoding: 'utf8', flag: file.action === 'create' ? 'wx' : 'w' });
  }
  return { ...result, written: true };
}

export function renderInit(result: InitResult): string {
  const out: string[] = [];
  const verb = result.written ? 'Wrote' : 'Would write';
  out.push(
    `harness-score init: ${result.written ? 'applied' : 'preview (nothing written; add --write to apply)'}`,
    '',
  );
  for (const f of result.files) {
    if (f.action === 'create' || f.action === 'overwrite') {
      out.push(`${verb} ${f.path}${f.action === 'overwrite' ? ' (overwriting, --force)' : ''}`);
      out.push(`  built from: ${f.basis.join('; ')}`);
      if (!result.written) {
        for (const line of f.content.trimEnd().split('\n')) out.push(`  + ${line}`);
      }
    } else if (f.action === 'skip-exists') {
      out.push(`Skipped ${f.path}: already exists (use --force to overwrite)`);
    } else {
      out.push(`Skipped ${f.path}: it or a parent directory is a symbolic link`);
    }
    out.push('');
  }
  for (const n of result.notGenerated) out.push(`Not generated ${n.path}: ${n.reason}`);
  if (result.notGenerated.length > 0) out.push('');
  const b = result.before;
  const a = result.after;
  out.push(`Score: L${b.level} ${b.levelName} (${b.percent}%) -> L${a.level} ${a.levelName} (${a.percent}%)`);
  if (result.remaining.length > 0) {
    out.push('', 'Still needs a human (init only writes what it can read from the repository):');
    for (const r of result.remaining.slice(0, 6)) out.push(`  ${r.id} ${r.title} (${r.points} pts)`);
  }
  return `${out.join('\n')}\n`;
}
