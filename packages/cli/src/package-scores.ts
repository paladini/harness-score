import type { ResolvedSeverity } from './config.js';
import { filterGlob } from './references/glob.js';
import { checkIsScored, computeLevel, runChecks, scoreDimensions } from './score.js';
import type { PackageCheckOrigin, PackageReport, PackageResult, ScanContext } from './types.js';
import { compareLexically } from './util.js';
import { discoverWorkspaces } from './workspaces.js';

/**
 * What a package inherits from the repository root. A package is scored as if it were a repository made of
 * its own files plus the root's shared harness: every file directly at the root (AGENTS.md, CLAUDE.md,
 * linter and test configuration, lockfiles, the root manifest) and everything under hidden root folders
 * (`.github/`, `.claude/`, `.cursor/`, `.husky/`, ...). A file the package has itself wins over the root file
 * with the same name. Source, tests and docs folders of the root and of other packages are never inherited.
 */
export const INHERITANCE_RULE =
  'A package is scored on its own files plus what it inherits from the repository root: files directly at the ' +
  'root (AGENTS.md, CLAUDE.md, tool configuration, the root manifest) and everything under hidden root folders ' +
  '(.github, .claude, .cursor, .husky, ...). A package file wins over the root file with the same name. ' +
  'Other packages and root source folders are not inherited. Each package also shows its score on its own files alone, ' +
  'and a package with no source file of its own is listed as inheriting everything and left out of the averages.';

/** A package with none of these has no code of its own, so its score is the root's harness, not its own. */
const SOURCE_FILE_RE =
  /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|vue|svelte|py|go|rs|java|kt|kts|scala|groovy|cs|fs|vb|rb|php|swift|dart|ex|exs|erl|clj|hs|ml|c|cc|cpp|cxx|h|hpp|m|mm|lua|r|jl|sh|tf|sol)$/i;

const dirOf = (file: string): string => file.slice(0, Math.max(0, file.lastIndexOf('/')));

function isInheritable(file: string): boolean {
  return !file.includes('/') || file.startsWith('.');
}

/**
 * Matches against the inherited root files, shared by every package: the same pattern is filtered over the same
 * list once, not once per package. Results are exactly what `files.filter` would return for those files.
 */
export class InheritedMatches {
  private regex = new Map<string, string[]>();
  private glob = new Map<string, string[] | null>();
  constructor(readonly files: string[]) {}
  matching(re: RegExp): string[] {
    const key = `${re.flags}/${re.source}`;
    let hit = this.regex.get(key);
    if (!hit) {
      hit = this.files.filter((f) => re.test(f));
      this.regex.set(key, hit);
    }
    return hit;
  }
  matchingGlob(pattern: string): string[] | null {
    if (!this.glob.has(pattern)) this.glob.set(pattern, filterGlob(pattern, this.files));
    return this.glob.get(pattern)!;
  }
}

/** Sorted union of two sorted lists, without duplicates (the package's own path wins over the inherited one). */
function mergeSorted(own: string[], inherited: string[], ownSet: Set<string>): string[] {
  const rest = inherited.filter((f) => !ownSet.has(f));
  if (rest.length === 0) return own;
  if (own.length === 0) return rest;
  return [...own, ...rest].sort(compareLexically);
}

/** A scan context made of the package's own files (re-rooted) and, optionally, the inherited root files. */
export function packageContext(
  root: ScanContext,
  dir: string,
  own: string[],
  inherited: InheritedMatches | null,
): ScanContext {
  const prefix = `${dir}/`;
  const ownSet = new Set(own);
  const extra = inherited ? inherited.files.filter((f) => !ownSet.has(f)) : [];
  const files = extra.length === 0 ? own : [...own, ...extra].sort(compareLexically);
  const extraSet = new Set(extra);
  let dirs: Set<string> | null = null;
  const dirIndex = (): Set<string> => {
    if (dirs) return dirs;
    dirs = new Set();
    for (const f of files) for (let d = dirOf(f); d && !dirs.has(d); d = dirOf(d)) dirs.add(d);
    return dirs;
  };
  const real = (rel: string): string => (extraSet.has(rel) ? rel : prefix + rel);
  const known = new Set(files);
  return {
    root: `${root.root}/${dir}`,
    files,
    truncated: root.truncated,
    incompleteReasons: root.incompleteReasons,
    has: (p) => known.has(p),
    hasDirectory: (p) => dirIndex().has(p.replace(/\/+$/, '')),
    read: (p) => (known.has(p) ? root.read(real(p)) : null),
    matching: (re) =>
      inherited
        ? mergeSorted(
            own.filter((f) => re.test(f)),
            inherited.matching(re),
            ownSet,
          )
        : files.filter((f) => re.test(f)),
    matchingGlob: (pattern) => {
      if (!inherited) return filterGlob(pattern, files);
      const mine = filterGlob(pattern, own);
      const theirs = inherited.matchingGlob(pattern);
      return mine === null || theirs === null ? null : mergeSorted(mine, theirs, ownSet);
    },
    isTracked: (p) => root.isTracked?.(real(p)),
  };
}

/** Scores every workspace package the repository declares. Never changes the repository score. */
export function buildPackageReport(
  root: ScanContext,
  severities: Map<string, ResolvedSeverity>,
): PackageReport {
  const { tools, packages } = discoverWorkspaces(root);
  const byDir = new Map(packages.map((p) => [p.path, [] as string[]]));
  const inheritable: string[] = [];
  for (const file of root.files) {
    if (isInheritable(file)) inheritable.push(file);
    // The deepest declared package that contains the file owns it.
    for (let d = dirOf(file); d; d = dirOf(d)) {
      const bucket = byDir.get(d);
      if (bucket) {
        bucket.push(file.slice(d.length + 1));
        break;
      }
    }
  }

  const shared = new InheritedMatches(inheritable);
  const results: PackageResult[] = packages.map((pkg) => {
    const own = byDir.get(pkg.path)!;
    const ownOnly = runChecks(packageContext(root, pkg.path, own, null), severities);
    const merged = runChecks(packageContext(root, pkg.path, own, shared), severities);
    const checks = merged;
    const origins: Record<string, PackageCheckOrigin> = {};
    merged.forEach((check, i) => {
      if (check.passed) origins[check.id] = ownOnly[i]!.passed ? 'package' : 'inherited';
    });
    const dimensions = scoreDimensions(checks);
    const scored = checks.filter(checkIsScored);
    const earned = scored.reduce((sum, c) => sum + c.earned, 0);
    const max = scored.reduce((sum, c) => sum + c.points, 0);
    const percent = max === 0 ? 0 : Math.round((earned / max) * 100);
    // The same package judged on its own files only: what it would score without the root's help.
    const ownDimensions = scoreDimensions(ownOnly);
    const ownScored = ownOnly.filter(checkIsScored);
    const ownEarned = ownScored.reduce((sum, c) => sum + c.earned, 0);
    const ownMax = ownScored.reduce((sum, c) => sum + c.points, 0);
    const ownPercent = ownMax === 0 ? 0 : Math.round((ownEarned / ownMax) * 100);
    const inheritedPoints = scored
      .filter((c) => origins[c.id] === 'inherited')
      .reduce((sum, c) => sum + c.points, 0);
    return {
      path: pkg.path,
      name: pkg.name,
      source: pkg.source,
      files: own.length,
      level: computeLevel(dimensions, percent),
      score: { earned, max, percent },
      ownLevel: computeLevel(ownDimensions, ownPercent),
      ownScore: { earned: ownEarned, max: ownMax, percent: ownPercent },
      inheritedPoints,
      noOwnCode: !own.some((f) => SOURCE_FILE_RE.test(f)),
      dimensions,
      checks,
      origins,
      failedChecks: scored.filter((c) => !c.passed).map((c) => c.id),
    };
  });

  const counted = results.filter((r) => !r.noOwnCode);
  const levels: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const r of counted) levels[r.level.index as 0 | 1 | 2 | 3 | 4] += 1;
  return {
    tools,
    packages: results,
    complete: !root.truncated && (root.incompleteReasons?.length ?? 0) === 0,
    averagePercent:
      counted.length === 0
        ? null
        : Math.round(counted.reduce((sum, r) => sum + r.score.percent, 0) / counted.length),
    withoutOwnCode: results.length - counted.length,
    levels,
    inheritance: INHERITANCE_RULE,
  };
}
