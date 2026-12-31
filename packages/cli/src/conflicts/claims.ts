/**
 * Claim structure for instruction files: which lines are conditional or scoped, which forbid a tool,
 * and which text a file pulls in with Claude's `@path` imports. Deterministic string rules only.
 */

import type { ScanContext } from '../types.js';

/** The same shape as a line read from a document; kept local so this module does not import the driver. */
export interface ClaimLine {
  n: number;
  text: string;
  inFence: boolean;
}

/**
 * A claim that holds only under a condition or in part of the repository ("on Windows", "in CI", "if you use
 * Docker", "inside web/"), so it cannot contradict an unconditional claim in another file.
 */
const CONDITION_RE =
  /\b(?:if|unless|whenever|only (?:on|in|for|when)|on (?:ci|windows|macos|mac|linux|ubuntu|github actions)|in (?:ci|docker|containers?|production|staging)|for (?:ci|windows|macos|linux|docker|production|release|releases))\b/i;
const SCOPE_DIR_RE =
  /\b(?:in|inside|under|within|for|from)\s+(?:the\s+)?[`*_]*[\w.-]+\/[`*_]*(?=[\s,.:;)]|$)/i;

export function isConditionalClaim(text: string): boolean {
  return CONDITION_RE.test(text) || SCOPE_DIR_RE.test(text);
}

const NEGATION_PM_RE =
  /\b(?:never|do not|don'?t|must not|should not|shouldn'?t|avoid|no)\s+(?:to\s+)?(?:use|using|run|running|install(?:ing)?\s+(?:with|using))\s+[*_`]*(npm|pnpm|yarn|bun)(?=[*_`]*\s*(?:$|[.,;:)!]|\s(?:for|in|here|anywhere|at all|on this|in this|or\s+(?:npm|pnpm|yarn|bun)(?![\w-]))(?![\w-])))/gi;

/** Package managers a file forbids ("never use npm", "do not run yarn"), with the line that says so. */
export function forbiddenPackageManagers(
  lines: ClaimLine[],
): Array<{ value: string; line: number; column: number; text: string }> {
  const out: Array<{ value: string; line: number; column: number; text: string }> = [];
  for (const { n, text, inFence } of lines) {
    if (
      inFence ||
      isConditionalClaim(text) ||
      /\b(?:instead|rather than|migrat\w+|formerly|legacy)\b/i.test(text)
    )
      continue;
    // Only the manager as a whole counts: "never use `npm publish`" forbids one command, not the tool.
    NEGATION_PM_RE.lastIndex = 0;
    for (const m of text.matchAll(NEGATION_PM_RE)) {
      out.push({ value: m[1]!.toLowerCase(), line: n, column: (m.index ?? 0) + 1, text });
    }
  }
  return out;
}

const IMPORT_RE = /^\s*(?:[-*+]\s+)?@([\w./-]+\.(?:md|mdc|txt))\s*$/;

/**
 * Lines of files imported with `@path` (Claude Code imports, up to two levels, at most five files), so an
 * import counts as part of the importing file. The imported text is attributed to the import line.
 */
export function importedLines(
  ctx: ScanContext,
  file: string,
  lines: ClaimLine[],
  readLinesOf: (content: string) => ClaimLine[],
): ClaimLine[] {
  const seen = new Set<string>([file]);
  const out: ClaimLine[] = [];
  const visit = (from: string, own: ClaimLine[], depth: number) => {
    for (const l of own) {
      if (l.inFence || seen.size > 5) continue;
      const m = IMPORT_RE.exec(l.text);
      // An absolute import names a path outside the repository, not the
      // in-repo file that happens to share its suffix.
      if (!m || m[1]!.startsWith('/')) continue;
      const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
      const target = joinPath(m[1]!.startsWith('./') || m[1]!.startsWith('../') ? dir : '', m[1]!);
      if (target.startsWith('../') || seen.has(target)) continue;
      const content = ctx.read(target);
      if (content === null) continue;
      seen.add(target);
      const imported = readLinesOf(content);
      for (const il of imported) out.push({ n: l.n, text: il.text, inFence: il.inFence });
      if (depth < 2) visit(target, imported, depth + 1);
    }
  };
  visit(file, lines, 1);
  return out;
}

function joinPath(dir: string, rel: string): string {
  const parts = dir ? dir.split('/') : [];
  for (const seg of rel.split('/')) {
    if (seg === '..') {
      // Climbing past the repository root stays visible as a leading ../
      // so the caller can refuse it instead of reading an in-repo namesake.
      if (parts.length === 0 || parts[parts.length - 1] === '..') parts.push('..');
      else parts.pop();
    } else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}
