import fs from 'node:fs';
import path from 'node:path';

const CANDIDATES = [
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.github/copilot-instructions.md',
  'README.md',
  'package.json',
];

function gitRootOf(start: string): string {
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    if (path.dirname(dir) === dir) return start;
  }
}

/**
 * File a CI finding is anchored on: the first existing harness entry point of
 * `rootAbs`, as a POSIX path relative to `baseDir` (default: the Git root of
 * `rootAbs`, which is how GitHub and GitLab resolve report paths). `.` when
 * none exists.
 */
export function harnessAnchor(rootAbs: string, baseDir: string = gitRootOf(rootAbs)): string {
  const found = CANDIDATES.find((file) => fs.existsSync(path.join(rootAbs, file))) ?? '.';
  const relative = path.relative(baseDir, path.join(rootAbs, found)).split(path.sep).join('/');
  return relative === '' ? '.' : relative;
}
