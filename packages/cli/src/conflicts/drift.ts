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
const GENERATED_RE = /\b(?:auto-?generated|generated (?:by|from|file)|do not edit|synced? from)\b/i;
/** A line that only names the tool or file it is for, so two copies may legitimately differ there. */
const NAMING_RE =
  /\b(?:AGENTS|CLAUDE|GEMINI)(?:\.md)?\b|\b(?:copilot|codex|claude|gemini|cursor|windsurf)\b/i;

function side(file: string, line: number, column: number, text: string, value: string): ConflictSide {
  return { file, line, column, text: text.trim().slice(0, 160), value };
}

/** Paths and npm scripts cited in instruction files that do not exist. */
export function missingReferenceFindings(ctx: ScanContext): ConflictFinding[] {
  if (ctx.truncated) return [];
  const findings: ConflictFinding[] = [];
  const seen = new Set<string>();
  const perFile = new Map<string, number>();
  for (const ref of analyzeRepository(ctx).references) {
    if (ref.state !== 'inconsistent') continue;
    if (ref.form !== 'file-path' && ref.form !== 'directory-path') continue;
    if (ref.sourceArtifactKind !== 'context-instruction' && ref.sourceArtifactKind !== 'scoped-rule')
      continue;
    if (FOREIGN_DIR_RE.test(ref.sourceArtifact) || ref.rawText.startsWith('/') || ref.rawText.includes('://'))
      continue;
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
      if (onlyA.length + onlyB.length === 0) continue;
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
