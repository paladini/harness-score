/**
 * `harness-score explain <check>` and `harness-score --list-checks`: what a check looks for, why it matters to an
 * agent, how to pass it and which files count. The structure comes from the check catalog itself, the "analyzes
 * exactly" text from the English documentation (catalog.generated.json), the rest from guide.ts. Nothing is
 * read from the repository being scanned, so the output is identical on every run.
 * @module
 */
import { ALL_CHECKS } from '../checks/index.js';
import { SCHEMA_VERSION } from '../schema-version.js';
import { DOCS_BASE_URL } from '../score.js';
import type { DimensionId } from '../types.js';
import { DIMENSIONS } from '../types.js';
import analyzes from './catalog.generated.json' with { type: 'json' };
import { CHECK_GUIDES } from './guide.js';

export { fixFor } from './guide.js';

/** Everything the CLI can say about one check, independent of any repository. */
export interface CheckExplanation {
  id: string;
  dimension: DimensionId;
  dimensionTitle: string;
  title: string;
  points: number;
  /** What the check looks for and which files count, as the documentation states it. */
  analyzes: string;
  /** What goes wrong for an AI coding agent when the check fails. */
  why: string;
  /** The one-sentence remediation shown in every report. */
  remediation: string;
  /** Paste-ready instruction: the same text a report carries in `fix`. */
  fix: string;
  docsUrl: string;
}

export function explainAll(): CheckExplanation[] {
  return ALL_CHECKS.map((check) => ({
    id: check.id,
    dimension: check.dimension,
    dimensionTitle: DIMENSIONS.find((d) => d.id === check.dimension)?.title ?? check.dimension,
    title: check.title,
    points: check.points,
    analyzes: (analyzes as Record<string, string>)[check.id] ?? '',
    why: CHECK_GUIDES[check.id]?.why ?? '',
    remediation: check.remediation,
    fix: CHECK_GUIDES[check.id]?.fix ?? '',
    docsUrl: `${DOCS_BASE_URL}#${check.id.toLowerCase()}`,
  }));
}

/** Find a check by id, ignoring case and a missing dash ("ctx01"). */
export function findCheck(query: string): CheckExplanation | undefined {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return explainAll().find((c) => norm(c.id) === norm(query));
}

/** Ids close to `query`: same prefix, or sharing its number, for "did you mean". */
export function suggestChecks(query: string): string[] {
  const q = query.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const prefix = q.replace(/[0-9]/g, '');
  const digits = q.replace(/[^0-9]/g, '');
  return explainAll()
    .filter((c) => (prefix && c.id.replace(/[^A-Z]/g, '') === prefix) || (digits && c.id.endsWith(digits)))
    .map((c) => c.id);
}

/** Plain-text rendering of a single check. */
export function renderExplanation(check: CheckExplanation): string {
  return [
    `${check.id} · ${check.title}`,
    `${check.points} ${check.points === 1 ? 'pt' : 'pts'} · ${check.dimensionTitle}`,
    '',
    'What it looks for and which files count',
    `  ${check.analyzes}`,
    '',
    'Why it matters to an agent',
    `  ${check.why}`,
    '',
    'How to pass',
    `  ${check.fix}`,
    '',
    `Docs: ${check.docsUrl}`,
    '',
  ].join('\n');
}

/** Plain-text table of every check, grouped by dimension. */
export function renderCheckList(checks: CheckExplanation[]): string {
  const lines: string[] = [];
  for (const dim of DIMENSIONS) {
    const own = checks.filter((c) => c.dimension === dim.id);
    if (own.length === 0) continue;
    lines.push(`${dim.title} (${own.reduce((sum, c) => sum + c.points, 0)} pts)`);
    for (const c of own)
      lines.push(
        `  ${c.id.padEnd(7)} ${String(c.points).padStart(2)} ${c.points === 1 ? 'pt ' : 'pts'}  ${c.title}`,
      );
    lines.push('');
  }
  lines.push(
    'Run "harness-score explain <ID>" for what a check looks for, why it matters and how to pass it.',
  );
  lines.push('');
  return lines.join('\n');
}

/** The `explain` and `--list-checks` JSON documents. */
export function explanationDocument(check: CheckExplanation) {
  return { schemaVersion: SCHEMA_VERSION, kind: 'check-explanation' as const, check };
}

export function checkListDocument(checks: CheckExplanation[]) {
  return { schemaVersion: SCHEMA_VERSION, kind: 'check-list' as const, checks };
}

export interface ExplainIo {
  out: (text: string) => void;
  err: (text: string) => void;
}

/**
 * Run `explain` (args after the word) or `--list-checks`. Returns the exit code: 0 on success, 2 for invalid
 * usage or an unknown check id.
 */
export function runExplain(args: string[], io: ExplainIo, listOnly = false): number {
  const json = args.includes('--json');
  const rest = args.filter((a) => a !== '--json' && a !== '--list-checks');
  const unknown = rest.find((a) => a.startsWith('-'));
  if (unknown) {
    io.err(`harness-score: explain: unknown option: ${unknown}\n`);
    return 2;
  }
  if (listOnly || rest.length === 0) {
    if (!listOnly) {
      io.err('harness-score: explain needs a check id, for example: harness-score explain CTX-01\n');
      io.err('Run "harness-score --list-checks" to see every id.\n');
      return 2;
    }
    const checks = explainAll();
    io.out(json ? `${JSON.stringify(checkListDocument(checks), null, 2)}\n` : renderCheckList(checks));
    return 0;
  }
  if (rest.length > 1) {
    io.err('harness-score: explain takes a single check id\n');
    return 2;
  }
  const check = findCheck(rest[0]!);
  if (!check) {
    const near = suggestChecks(rest[0]!);
    io.err(
      `harness-score: unknown check "${rest[0]}"${near.length > 0 ? `. Did you mean ${near.join(', ')}?` : ''}\n`,
    );
    io.err('Run "harness-score --list-checks" to see every id.\n');
    return 2;
  }
  io.out(json ? `${JSON.stringify(explanationDocument(check), null, 2)}\n` : renderExplanation(check));
  return 0;
}
