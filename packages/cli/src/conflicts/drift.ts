/**
 * Instruction text that has drifted from the repository or from its own copies:
 * a path or npm script that no longer exists, and near-identical files that differ.
 * Reuses the reference analysis; every filter errs towards silence.
 */

import { analyzeRepository } from '../references/analyze.js';
import { findNpmScriptReferences } from '../references/npm-scripts.js';
import type { ConflictFinding, ConflictSide, ScanContext } from '../types.js';
import { compareLexically } from '../util.js';

/** Directories whose instruction files describe something other than this repository's own layout. */
const FOREIGN_DIR_RE =
  /(?:^|\/)(?:i18n|locales?|translations?|archived?|templates?|vendor|third[-_]party|node_modules|fixtures?|examples?|samples?|\.?skills|\.agents\/skills)\//i;

const MAX_PER_FILE = 5;
/** Path segments the scanner skips (or that are generated or separate repositories), so absence proves nothing. */
const UNLISTED_SEGMENT_RE =
  /(?:^|\/)(?:node_modules|dist|build|out|coverage|target|vendor|__pycache__|\.venv|venv|\.next|\.nuxt|\.cache|\.git|[^/]+\.wiki)(?:\/|$)/i;
const GENERATED_RE = /\b(?:auto-?generated|generated (?:by|from|file)|do not edit|synced? from)\b/i;
/** A line that only names the tool or file it is for, so two copies may legitimately differ there. */
const NAMING_RE =
  /\b(?:AGENTS|CLAUDE|GEMINI)(?:\.md)?\b|\b(?:copilot|codex|claude|gemini|cursor|windsurf)\b/i;

/** Root .gitignore entries as regexes (no negation support: a repo that negates is treated as not ignoring). */
function ignoreMatchers(ctx: ScanContext): RegExp[] {
  const out: RegExp[] = [];
  const lines = [...(ctx.read('.gitignore')?.split(/\r?\n/) ?? [])];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const anchored = line.startsWith('/') || line.slice(0, -1).includes('/');
    const body = line
      .replace(/^\//, '')
      .replace(/\/$/, '')
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '\uE000')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]')
      .replace(/\uE000/g, '.*');
    out.push(new RegExp(`^${anchored ? '' : '(?:.*/)?'}${body}(?:/|$)`));
  }
  const modules = ctx.read('.gitmodules') ?? '';
  for (const m of modules.matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)) {
    const sub = m[1] as string;
    out.push(new RegExp(`^${sub.replace(/[.+^${}()|[\]\\]/g, '\\$&')}(?:/|$)`));
  }
  return out;
}

function side(file: string, line: number, column: number, text: string, value: string): ConflictSide {
  return { file, line, column, text: text.trim().slice(0, 160), value };
}

/** Paths and npm scripts cited in instruction files that do not exist. */
export function missingReferenceFindings(ctx: ScanContext): ConflictFinding[] {
  if (ctx.truncated) return [];
  const findings: ConflictFinding[] = [];
  const seen = new Set<string>();
  const perFile = new Map<string, number>();
  const ignored = ignoreMatchers(ctx);
  for (const ref of analyzeRepository(ctx).references) {
    if (ref.state !== 'inconsistent') continue;
    if (ref.form !== 'file-path' && ref.form !== 'directory-path') continue;
    if (ref.sourceArtifactKind !== 'context-instruction' && ref.sourceArtifactKind !== 'scoped-rule')
      continue;
    // Only root-level files: links in nested files and scoped rules were wrong about half the time when read
    // (relative to the wrong directory, copied files, other repositories), root files about a third.
    if (ref.sourceArtifact.includes('/')) continue;
    // Dot-directories other than the ones agent tools use are local scratch space (.memory-bank, .scratch, .repos).
    if (
      /^(?:\.\/)?\.(?!github\/|cursor\/|claude\/|agents\/|codex\/|roo\/|kiro\/|gemini\/|windsurf\/|skills\/|specify\/|vscode\/|devcontainer\/|husky\/|changeset\/)[^/]+\//.test(
        ref.rawText,
      )
    )
      continue;
    if (FOREIGN_DIR_RE.test(ref.sourceArtifact) || ref.rawText.startsWith('/') || ref.rawText.includes('://'))
      continue;
    // `@path` is an import, `%20` a URL-encoded name, `*`/`{` a glob: none is a plain stale path.
    // Targets inside directories the scanner never lists (build/, dist/, node_modules/, .wiki) look missing
    // although they may exist, so they are not evidence.
    if (/^@|%[0-9a-f]{2}|[*{}]/i.test(ref.rawText) || UNLISTED_SEGMENT_RE.test(ref.rawText)) continue;
    // Agents resolve most paths from the repository root: a link written from a sub-directory that does exist
    // at the root is imprecise for a Markdown renderer, but it is not a stale reference.
    const fromRoot = ref.rawText.replace(/^\.\//, '').replace(/[?#].*$/, '');
    if (!fromRoot.startsWith('../') && (ctx.has(fromRoot) || ctx.hasDirectory?.(fromRoot.replace(/\/$/, ''))))
      continue;
    // Gitignored paths and submodules exist only on a developer's machine or in another repository.
    const target = (ref.normalizedTarget ?? fromRoot).replace(/^\.\//, '');
    if (ignored.some((re) => re.test(target) || re.test(fromRoot))) continue;
    const key = `${ref.sourceArtifact}\0${ref.normalizedTarget ?? ref.rawText}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // A file with dozens of stale links is one problem: show the first few.
    const count = (perFile.get(ref.sourceArtifact) ?? 0) + 1;
    perFile.set(ref.sourceArtifact, count);
    if (count > MAX_PER_FILE) continue;
    findings.push({
      kind: 'missing-reference',
      subject: ref.form === 'directory-path' ? 'directory' : 'file',
      message: `${ref.sourceArtifact} points to ${ref.rawText}, which does not exist.`,
      sides: [
        side(
          ref.sourceArtifact,
          ref.position.line,
          ref.position.column,
          ref.rawText,
          ref.normalizedTarget ?? ref.rawText,
        ),
      ],
    });
  }

  const seenScripts = new Set<string>();
  for (const script of findNpmScriptReferences(ctx)) {
    if (script.state !== 'not-declared') continue;
    const key = `${script.sourceArtifact}\0${script.script}`;
    if (seenScripts.has(key)) continue;
    seenScripts.add(key);
    findings.push({
      kind: 'missing-script',
      subject: 'npm script',
      message: `${script.sourceArtifact} runs npm script "${script.script}", which package.json does not declare.`,
      sides: [
        side(
          script.sourceArtifact,
          script.position.line,
          script.position.column,
          script.script,
          script.script,
        ),
      ],
    });
  }
  return findings;
}

function distinctiveLines(content: string): Map<string, number> {
  const lines = new Map<string, number>();
  const raws = content.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  // Front matter belongs to the tool that reads the file, so two copies may legitimately differ there.
  const frontMatterEnd =
    raws[0]?.trim() === '---' ? raws.findIndex((l, i) => i > 0 && l.trim() === '---') : -1;
  raws.forEach((raw, i) => {
    if (i <= frontMatterEnd) return;
    const line = raw
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u2013\u2014]/g, '-')
      .trim();
    if (line !== '' && !lines.has(line)) lines.set(line, i + 1);
  });
  return lines;
}

/** Instruction files that are near copies of each other but differ in content, not only in their title. */
export function divergedCopyFindings(ctx: ScanContext, files: string[]): ConflictFinding[] {
  const parsed = files.flatMap((file) => {
    const content = ctx.read(file);
    if (content === null || content.length < 300 || GENERATED_RE.test(content.slice(0, 1000))) return [];
    return [{ file, lines: distinctiveLines(content) }];
  });
  const findings: ConflictFinding[] = [];
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const a = parsed[i]!;
      const b = parsed[j]!;
      const shared = [...a.lines.keys()].filter((l) => b.lines.has(l)).length;
      const share = shared / (a.lines.size + b.lines.size - shared);
      if (share < 0.8 || share === 1) continue;
      const content = (l: string) => !l.startsWith('#') && !NAMING_RE.test(l);
      const onlyA = [...a.lines.keys()].filter((l) => !b.lines.has(l) && content(l));
      const onlyB = [...b.lines.keys()].filter((l) => !a.lines.has(l) && content(l));
      // One differing line is usually a wording or naming tweak, not drift: measured on the corpus, 1 of 4 such pairs was real.
      if (onlyA.length + onlyB.length < 2) continue;
      const sides: ConflictSide[] = [];
      if (onlyA[0]) sides.push(side(a.file, a.lines.get(onlyA[0])!, 1, onlyA[0], 'only here'));
      if (onlyB[0]) sides.push(side(b.file, b.lines.get(onlyB[0])!, 1, onlyB[0], 'only here'));
      findings.push({
        kind: 'diverged-copy',
        subject: 'copies',
        message: `${a.file} and ${b.file} share ${Math.round(share * 100)}% of their lines but differ in ${onlyA.length + onlyB.length} line(s).`,
        sides,
      });
    }
  }
  return findings.sort((x, y) => compareLexically(x.message, y.message));
}
