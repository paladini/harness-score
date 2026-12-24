/** Browser replacement for `src/git-index.ts`: every path in the fetched tree is tracked. */
import { allFilePaths } from './vfs.js';

export function readTrackedPaths(_root: string): Set<string> | null {
  return new Set(allFilePaths());
}

export function isTrackedPath(tracked: ReadonlySet<string>, relPath: string): boolean {
  return tracked.has(relPath);
}
