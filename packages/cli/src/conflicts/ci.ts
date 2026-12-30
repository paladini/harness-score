/**
 * Compares the package manager that instruction files give for a job (test, lint, build, typecheck) with
 * the one the repository's own CI uses for the same job. Reads GitHub-style workflow files line by line.
 */

import type { ScanContext } from '../types.js';

export interface CiCommand {
  file: string;
  line: number;
  text: string;
  manager: string;
}

/** CI that runs in a sub-package, a filtered workspace or inside a quoted wrapper says nothing about the repository-wide command. */
const SUBSCOPE_RE = /\bcd\s|--prefix|--filter|--workspaces?\b|\s-w\s|\s-C\s|working-directory|["']/;
const WORKFLOW_RE = /^\.(?:github|forgejo|gitea)\/workflows\/[^/]+\.ya?ml$/;
const JOB_WORDS: Record<string, string> = {
  test: 'test',
  tests: 'test',
  lint: 'lint',
  build: 'build',
  typecheck: 'typecheck',
  'type-check': 'typecheck',
  format: 'format',
};
const CI_COMMAND_RE =
  /(?<![\w./-])(npm|pnpm|yarn|bun)\s+(?:run\s+|run-script\s+)?(test|tests|lint|build|typecheck|type-check|format)(?![\w:.-])/;

/** The package manager each CI workflow uses for each job, only from plain `run:` lines (no matrix, no condition). */
export function ciCommandsByJob(ctx: ScanContext): Map<string, CiCommand[]> {
  const out = new Map<string, CiCommand[]>();
  for (const file of ctx.files.filter((f) => WORKFLOW_RE.test(f))) {
    const content = ctx.read(file);
    // A matrix usually runs several variants (managers, OSes): the job says nothing about a single manager.
    // Release and deploy workflows build for shipping, not for the developer loop the instructions describe.
    if (/release|publish|deploy|nightly|docker/i.test(file)) continue;
    if (content === null || /\bmatrix\s*:/.test(content) || /\bpackage[-_]manager\b/i.test(content)) continue;
    content.split(/\r?\n/).forEach((text, i) => {
      if (SUBSCOPE_RE.test(text) || /^\s*#/.test(text) || /\bif\s*:/.test(text) || /\buses\s*:/.test(text))
        return;
      const m = CI_COMMAND_RE.exec(text);
      if (!m) return;
      const job = JOB_WORDS[m[2]!];
      if (!job) return;
      out.set(job, [...(out.get(job) ?? []), { file, line: i + 1, text: text.trim(), manager: m[1]! }]);
    });
  }
  return out;
}
