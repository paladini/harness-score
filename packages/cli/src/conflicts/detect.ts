/**
 * Finds contradictions between the always-on instruction files of a repository
 * (AGENTS.md, CLAUDE.md, Copilot instructions, always-applied Cursor rules...).
 *
 * Deterministic and conservative: every detector reads literal statements,
 * ignores negated, example and language-specific lines, and only reports when
 * two files each state exactly one value and the values differ. A file that
 * mixes values for the same topic is skipped for that topic, because the
 * scanner cannot tell which one wins. Nothing here is scored.
 */

import { CONTEXT_ROOT_FILES } from '../harness/registry.js';
import type { ConflictFinding, ConflictKind, ConflictReport, ConflictSide, ScanContext } from '../types.js';
import { compareLexically, parseFrontmatter } from '../util.js';

/** One literal statement found in a document. */
interface Statement {
  file: string;
  line: number;
  column: number;
  text: string;
  /** Normalized value used for comparison. */
  value: string;
  /** Display value. */
  label: string;
}

const ROOT_RULE_FILES = [
  '.github/copilot-instructions.md',
  '.cursorrules',
  '.windsurfrules',
  '.clinerules',
  '.rules',
  '.windsurf/global_rules.md',
  '.devin/global_rules.md',
];

const ALWAYS_ON_RULE_RE = /^\.(?:cursor\/rules\/.+\.mdc|claude\/rules\/.+\.md)$/;

/** Lines that describe, compare or exclude something rather than instruct. */
const SKIP_LINE_RE =
  /\b(?:not|never|don'?t|do not|doesn'?t|instead of|rather than|avoid|deprecated|legacy|no longer|migrat\w+|replac\w+|switch\w*|formerly|used to|unlike|versus|vs\.?|for example|example|such as|alternatively)\b|<!--/i;
const EXAMPLE_RE = /\be\.g\.|\bi\.e\./i;

/** A language or file-type cue: the statement is probably scoped to part of the repo. */
const SCOPE_CUE_RE =
  /\b(?:python|py|javascript|js|typescript|ts|tsx|jsx|go|golang|rust|java|kotlin|swift|ruby|php|c\+\+|c#|csharp|yaml|yml|json|toml|markdown|md|makefile|html|css|scss|sql|shell|bash|backend|frontend|front-end|back-end|docs?|tests?|legacy|packages?\/|apps?\/)\b|\.\w{1,5}\b/i;

/** Documents compared with each other: always-on instructions at the repository root. */
export function findGlobalInstructionFiles(ctx: ScanContext): string[] {
  const found = new Set<string>();
  for (const file of CONTEXT_ROOT_FILES) if (ctx.has(file)) found.add(file);
  for (const file of ROOT_RULE_FILES) if (ctx.has(file)) found.add(file);
  for (const file of ctx.matching(ALWAYS_ON_RULE_RE)) {
    if (file.includes('/') && !file.startsWith('.cursor/') && !file.startsWith('.claude/')) continue;
    const content = ctx.read(file);
    if (content === null) continue;
    const fm = parseFrontmatter(content);
    if (file.endsWith('.mdc')) {
      if (fm?.alwaysApply?.trim() === 'true') found.add(file);
    } else if (!fm?.paths?.trim() && !/^paths\s*:/m.test(content.slice(0, 600))) {
      found.add(file);
    }
  }
  return [...found].sort(compareLexically);
}

interface Line {
  n: number;
  text: string;
  inFence: boolean;
}

function readLines(content: string): Line[] {
  const raw = content.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const lines: Line[] = [];
  let start = 0;
  if (raw[0]?.trim() === '---') {
    const end = raw.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end > 0) start = end + 1;
  }
  let fence: string | null = null;
  for (let i = start; i < raw.length; i++) {
    const text = raw[i]!;
    const marker = /^\s*(```+|~~~+)/.exec(text)?.[1];
    if (marker) {
      if (fence === null) fence = marker[0]!;
      else if (marker[0] === fence) fence = null;
      continue;
    }
    lines.push({ n: i + 1, text, inFence: fence !== null });
  }
  return lines;
}

function unique(statements: Statement[]): Map<string, Statement[]> {
  const byValue = new Map<string, Statement[]>();
  for (const s of statements) {
    const list = byValue.get(s.value) ?? [];
    list.push(s);
    byValue.set(s.value, list);
  }
  return byValue;
}

/** For each file, the single statement that represents it, or nothing when the file mixes values. */
function singleValuePerFile(statements: Statement[]): Statement[] {
  const perFile = new Map<string, Statement[]>();
  for (const s of statements) perFile.set(s.file, [...(perFile.get(s.file) ?? []), s]);
  const result: Statement[] = [];
  for (const list of perFile.values()) {
    if (unique(list).size === 1) result.push(list[0]!);
  }
  return result.sort((a, b) => compareLexically(a.file, b.file));
}

function side(s: Statement): ConflictSide {
  return { file: s.file, line: s.line, column: s.column, text: s.text.trim().slice(0, 160), value: s.label };
}

// --- package manager --------------------------------------------------------------------------

const PM_COMMAND_RE =
  /(?<![\w./-])(npm|pnpm|yarn|bun)\s+(?:install|i|ci|add|run|test|build|lint|start|dev|exec|format|typecheck)\b/g;
const PM_PROSE_RE =
  /\b(?:use[sd]?|using|prefer|always use|managed with|package manager is)\s+[*_`]*(npm|pnpm|yarn|bun)(?!\w)[*_`]*(?=\s*(?:$|[.,;:)])|\s+(?:for|to|as|when|everywhere|only|instead)\b)/gi;

function packageManagerStatements(file: string, lines: Line[]): Statement[] {
  const out: Statement[] = [];
  for (const { n, text } of lines) {
    if (
      SKIP_LINE_RE.test(text) ||
      EXAMPLE_RE.test(text) ||
      /(?:\s-g\b|--global|\bnpm\s+(?:publish|login|pack|version)\b)/.test(text)
    )
      continue;
    for (const re of [PM_COMMAND_RE, PM_PROSE_RE]) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const pm = m[1]!.toLowerCase();
        out.push({ file, line: n, column: (m.index ?? 0) + 1, text, value: pm, label: pm });
      }
    }
  }
  return out;
}

function manifestPackageManager(ctx: ScanContext): { value: string; line: number } | null {
  const text = ctx.read('package.json');
  if (text === null) return null;
  const m = /"packageManager"\s*:\s*"(npm|pnpm|yarn|bun)@/.exec(text);
  if (!m) return null;
  return { value: m[1]!, line: text.slice(0, m.index).split('\n').length };
}

// --- indentation ------------------------------------------------------------------------------

const INDENT_PATTERNS: Array<{ re: RegExp; value: (m: RegExpExecArray) => string | null }> = [
  { re: /\b(\d)[ -]?spaces?\s+(?:for\s+|of\s+)?indent/i, value: (m) => `${m[1]} spaces` },
  { re: /\bindent(?:ation|ed|ing)?\b[^.\n]{0,25}?\b(\d)[ -]?spaces?\b/i, value: (m) => `${m[1]} spaces` },
  {
    re: /\buse\s+tabs\b|\btabs\s+for\s+indent|\bindent(?:ation|ed|ing)?\b[^.\n]{0,25}?\btabs\b/i,
    value: () => 'tabs',
  },
];

function indentationStatements(file: string, lines: Line[]): Statement[] {
  const out: Statement[] = [];
  for (const { n, text, inFence } of lines) {
    if (inFence || SKIP_LINE_RE.test(text) || SCOPE_CUE_RE.test(text.replace(/\bindent\w*/gi, ''))) continue;
    const found = new Set<string>();
    let first: { value: string; index: number } | null = null;
    for (const p of INDENT_PATTERNS) {
      const m = p.re.exec(text);
      const value = m ? p.value(m) : null;
      if (m && value) {
        found.add(value);
        first ??= { value, index: m.index };
      }
    }
    if (found.size === 1 && first) {
      out.push({ file, line: n, column: first.index + 1, text, value: first.value, label: first.value });
    }
  }
  return out;
}

// --- runtime version --------------------------------------------------------------------------

const RUNTIMES: Array<{ id: string; name: string; re: RegExp }> = [
  {
    id: 'node',
    name: 'Node.js',
    re: /\bnode(?:\.js)?\s*(?:>=|\u2265)?\s*v?(\d{1,2})(?:\.\d+)*(\+|\s*(?:or\s+(?:newer|higher|later)))?/gi,
  },
  {
    id: 'python',
    name: 'Python',
    re: /\bpython\s*(3\.\d{1,2})(?:\.\d+)*(\+|\s*(?:or\s+(?:newer|higher|later)))?/gi,
  },
  { id: 'go', name: 'Go', re: /\bGo\s+(1\.\d{1,2})(?:\.\d+)*(\+|\s*(?:or\s+(?:newer|higher|later)))?/g },
  {
    id: 'java',
    name: 'Java',
    re: /\b(?:java|jdk)\s*(\d{1,2})(\+|\s*(?:or\s+(?:newer|higher|later)))?(?!\w|\.\d)/gi,
  },
  {
    id: 'ruby',
    name: 'Ruby',
    re: /\bruby\s+(\d\.\d{1,2})(?:\.\d+)*(\+|\s*(?:or\s+(?:newer|higher|later)))?/gi,
  },
];

/** Statements prescribing a runtime, only on lines that talk about requirements. */
const RUNTIME_CUE_RE =
  /\b(?:require[sd]?|use|using|version|target|minimum|min|runtime|supports?|needs?|install|>=)\b|>=/i;

interface RuntimeStatement extends Statement {
  runtime: string;
  min: boolean;
  version: number[];
}

function runtimeStatements(file: string, lines: Line[]): RuntimeStatement[] {
  const out: RuntimeStatement[] = [];
  for (const { n, text } of lines) {
    if (SKIP_LINE_RE.test(text) || !RUNTIME_CUE_RE.test(text) || /\b(?:matrix|also|both|ci)\b/i.test(text))
      continue;
    for (const r of RUNTIMES) {
      r.re.lastIndex = 0;
      const matches = [...text.matchAll(r.re)];
      if (matches.length !== 1) continue; // several versions on one line: a range or a list, not a statement
      const m = matches[0]!;
      const min = Boolean(m[2]) || /(?:>=|\u2265)/.test(m[0]) || />=\s*$/.test(text.slice(0, m.index ?? 0));
      out.push({
        file,
        line: n,
        column: (m.index ?? 0) + 1,
        text,
        value: `${r.id}:${m[1]}:${min ? 'min' : 'exact'}`,
        label: `${r.name} ${m[1]}${min ? '+' : ''}`,
        runtime: r.id,
        min,
        version: m[1]!.split('.').map(Number),
      });
    }
  }
  return out;
}

function compareVersion(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

// --- labelled commands ------------------------------------------------------------------------

const LABELLED_COMMAND_RE =
  /^\s*(?:[-*+]\s+|\d+\.\s+)?\**(?:run\s+)?(tests?(?:\s+command)?|testing|lint(?:ing)?|build|format(?:ting)?|type-?check)\**\s*[:\u2013\u2014-]\s*\**`([^`]+)`/i;

const CATEGORY: Record<string, string> = {
  test: 'test',
  tests: 'test',
  testing: 'test',
  'test command': 'test',
  'tests command': 'test',
  lint: 'lint',
  linting: 'lint',
  build: 'build',
  format: 'format',
  formatting: 'format',
  typecheck: 'typecheck',
  'type-check': 'typecheck',
};

/** Reduce a command to the part that does not depend on the package manager. */
function normalizeCommand(command: string): string {
  const tokens = command.trim().replace(/\s+/g, ' ').split(' ');
  const pm = tokens[0];
  if (pm && /^(?:npm|pnpm|yarn|bun)$/.test(pm)) {
    let rest = tokens.slice(1);
    if (rest[0] === 'run' || rest[0] === 'run-script') rest = rest.slice(1);
    return `script ${rest.join(' ')}`.trim();
  }
  return tokens.join(' ');
}

function commandsCompatible(a: string, b: string): boolean {
  // Same command with extra flags or targets is not a contradiction.
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

function labelledCommandStatements(file: string, lines: Line[]): Array<Statement & { category: string }> {
  const out: Array<Statement & { category: string }> = [];
  for (const { n, text, inFence } of lines) {
    if (inFence || SKIP_LINE_RE.test(text.replace(/`[^`]*`/g, ''))) continue;
    const m = LABELLED_COMMAND_RE.exec(text);
    if (!m) continue;
    const category = CATEGORY[m[1]!.toLowerCase().replace(/\s+/g, ' ')]!;
    const command = m[2]!;
    if (/^\S+\/$/.test(command.trim())) continue; // a directory, not a command
    out.push({
      file,
      line: n,
      column: text.indexOf('`', m[0].length - command.length - 2) + 2,
      text,
      value: `${category}:${normalizeCommand(command)}`,
      label: command,
      category,
    });
  }
  return out;
}

// --- driver -----------------------------------------------------------------------------------

function pairs<T>(items: T[]): Array<[T, T]> {
  const out: Array<[T, T]> = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) out.push([items[i]!, items[j]!]);
  return out;
}

export function buildConflictReport(ctx: ScanContext): ConflictReport {
  const files = findGlobalInstructionFiles(ctx);
  const findings: ConflictFinding[] = [];
  const add = (kind: ConflictKind, subject: string, message: string, sides: ConflictSide[]) => {
    findings.push({ kind, subject, message, sides });
  };

  const parsed = new Map<string, Line[]>();
  for (const file of files) {
    const content = ctx.read(file);
    if (content !== null) parsed.set(file, readLines(content));
  }
  const readable = [...parsed.keys()];
  const collect = <T extends Statement>(fn: (file: string, lines: Line[]) => T[]): T[] =>
    readable.flatMap((file) => fn(file, parsed.get(file)!));

  // Package manager
  // A file that names another package manager anywhere is ambiguous (bun as script runner, pnpm for installs...).
  const mentions = (file: string, name: string) =>
    parsed.get(file)!.some((l) => new RegExp(`(?<![\\w@/.-])${name}(?![\\w-])`, 'i').test(l.text));
  const pm = singleValuePerFile(collect(packageManagerStatements));
  for (const [a, b] of pairs(pm)) {
    if (a.value !== b.value && !mentions(a.file, b.value) && !mentions(b.file, a.value)) {
      add('package-manager', 'package manager', `${a.file} uses ${a.value}, ${b.file} uses ${b.value}.`, [
        side(a),
        side(b),
      ]);
    }
  }
  const manifest = manifestPackageManager(ctx);
  if (manifest) {
    for (const s of pm) {
      if (s.value !== manifest.value && !mentions(s.file, manifest.value)) {
        add(
          'package-manager',
          'package manager',
          `${s.file} uses ${s.value}, package.json declares packageManager ${manifest.value}.`,
          [
            side(s),
            {
              file: 'package.json',
              line: manifest.line,
              column: 1,
              text: `"packageManager": "${manifest.value}@..."`,
              value: manifest.value,
            },
          ],
        );
      }
    }
  }

  // Indentation
  const indent = singleValuePerFile(collect(indentationStatements));
  for (const [a, b] of pairs(indent)) {
    if (a.value !== b.value) {
      add('indentation', 'indentation', `${a.file} asks for ${a.label}, ${b.file} asks for ${b.label}.`, [
        side(a),
        side(b),
      ]);
    }
  }

  // Runtime versions
  const runtime = collect(runtimeStatements);
  for (const id of new Set(runtime.map((s) => s.runtime))) {
    const per = singleValuePerFile(runtime.filter((s) => s.runtime === id)) as RuntimeStatement[];
    for (const [a, b] of pairs(per)) {
      const cmp = compareVersion(a.version, b.version);
      let conflict: boolean;
      if (a.min === b.min) conflict = cmp !== 0;
      else {
        // An exact version below a stated minimum can never satisfy it.
        const [floor, exact] = a.min ? [a, b] : [b, a];
        conflict = compareVersion(exact.version, floor.version) < 0;
      }
      if (conflict) {
        add(
          'runtime-version',
          a.label.split(' ')[0]!,
          `${a.file} says ${a.label}, ${b.file} says ${b.label}.`,
          [side(a), side(b)],
        );
      }
    }
  }

  // Labelled commands
  const commands = collect(labelledCommandStatements);
  for (const category of new Set(commands.map((c) => c.category))) {
    const per = singleValuePerFile(commands.filter((c) => c.category === category));
    for (const [a, b] of pairs(per)) {
      if (!commandsCompatible(a.value.slice(category.length + 1), b.value.slice(category.length + 1))) {
        add(
          'command',
          `${category} command`,
          `${a.file} runs \`${a.label}\`, ${b.file} runs \`${b.label}\` for ${category}.`,
          [side(a), side(b)],
        );
      }
    }
  }

  findings.sort(
    (x, y) =>
      compareLexically(x.kind, y.kind) ||
      compareLexically(x.sides[0]!.file, y.sides[0]!.file) ||
      x.sides[0]!.line - y.sides[0]!.line,
  );
  const byKind: Record<string, number> = {};
  for (const f of findings) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;
  return {
    summary: {
      documentsCompared: readable.length,
      conflicts: findings.length,
      byKind,
      scanComplete: !ctx.truncated,
    },
    documents: readable,
    findings,
  };
}
