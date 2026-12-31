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
import { ciCommandsByJob } from './ci.js';
import { forbiddenPackageManagers, importedLines, isConditionalClaim } from './claims.js';
import { divergedCopyFindings, missingReferenceFindings } from './drift.js';
import {
  editorconfigIndent,
  LOCKFILE_NAMES,
  lockfilePackageManager,
  runtimeReferences,
} from './references.js';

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

const NESTED_FILE_RE = /^(?:[^/]+\/)+(?:AGENTS|CLAUDE)\.md$/;
const NESTED_SKIP_DIR_RE =
  /(?:^|\/)(?:\.[^/]+|node_modules|vendor|third[-_]party|fixtures?|__fixtures__|testdata|examples?|samples?|templates?|configs?|archetypes?|docs?|documentation|website|wiki)\//i;
const MAX_NESTED_FILES = 100;

/** AGENTS.md and CLAUDE.md in sub-directories: they apply to part of the tree and must not contradict the root. */
export function findNestedInstructionFiles(ctx: ScanContext): string[] {
  return ctx
    .matching(NESTED_FILE_RE)
    .filter((f) => !NESTED_SKIP_DIR_RE.test(f))
    .sort(compareLexically)
    .slice(0, MAX_NESTED_FILES);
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
  let fence: { char: string; length: number } | null = null;
  for (let i = start; i < raw.length; i++) {
    const text = raw[i]!;
    const marker = /^\s*(```+|~~~+)(.*)$/.exec(text);
    if (marker) {
      const run = marker[1]!;
      const rest = marker[2]!;
      if (fence === null) {
        // A backtick fence's info string cannot contain backticks (CommonMark).
        if (!(run[0] === '`' && rest.includes('`'))) {
          fence = { char: run[0]!, length: run.length };
          continue;
        }
      } else if (run[0] === fence.char && run.length >= fence.length && rest.trim() === '') {
        // Only a run at least as long as the opener, with no info string,
        // closes the block: a shorter nested fence is example text.
        fence = null;
        continue;
      } else {
        // A nested fence marker is example metadata (its info string can
        // carry a title like "yarn test"), never an instruction line.
        continue;
      }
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

/** Installing a package manager itself ('npm install -g pnpm', corepack) is not a statement about which one the repo uses. */
const GLOBAL_INSTALL_RE = /(?:\s-g\b|--global|\bcorepack\b)/i;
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
      isConditionalClaim(text) ||
      /(?:\s-g\b|--global|\bnpm\s+(?:publish|login|pack|version)\b)/.test(text)
    )
      continue;
    for (const re of [PM_COMMAND_RE, PM_PROSE_RE]) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        // "npm install @scope/pkg" installs a dependency for whoever reads it, which says nothing about this repo.
        if (/^\s+(?:install|i|add)\s+[@\w][^\s]*/.test(text.slice((m.index ?? 0) + m[1]!.length))) continue;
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

const NUMBER_WORDS: Record<string, string> = { two: '2', three: '3', four: '4', eight: '8' };
const SPACES = String.raw`(\d|two|three|four|eight)[ -]?spaces?`;
const spacesValue = (n: string) => `${NUMBER_WORDS[n.toLowerCase()] ?? n} spaces`;
/** A bare "2 spaces" counts only on a line that is about code style. */
const STYLE_CUE_RE =
  /\b(?:indent\w*|prettier|code style|style|formatt?(?:ing|er)?|quotes|semicolons|whitespace|tabs?)\b/i;

const INDENT_PATTERNS: Array<{ re: RegExp; value: (m: RegExpExecArray) => string | null }> = [
  {
    re: new RegExp(String.raw`\b${SPACES}\s+(?:for\s+|of\s+)?indent`, 'i'),
    value: (m) => spacesValue(m[1]!),
  },
  {
    re: new RegExp(String.raw`\bindent(?:ation|ed|ing)?\b[^.\n]{0,25}?\b${SPACES}\b`, 'i'),
    value: (m) => spacesValue(m[1]!),
  },
  {
    re: new RegExp(String.raw`\b${SPACES}\b`, 'i'),
    value: (m) => (STYLE_CUE_RE.test(m.input) ? spacesValue(m[1]!) : null),
  },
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

/** A line that lists requirements: "- **Language**: Go 1.23+", "Python 3.10+", a table row. */
const REQUIREMENT_LINE_RE =
  /^\s*(?:[-*+]\s+|\d+\.\s+|\|\s*)?\**(?:language|languages|runtime|requirements?|prerequisites?|stack|node(?:\.js)?|python|go|java|ruby)\b/i;
const MIN_MARKER_RE = /\d\+|>=|\u2265|\bor\s+(?:newer|higher|later)\b/i;

function runtimeStatements(file: string, lines: Line[]): RuntimeStatement[] {
  const out: RuntimeStatement[] = [];
  for (const { n, text, inFence } of lines) {
    if (inFence) continue;
    const stated = RUNTIME_CUE_RE.test(text) || MIN_MARKER_RE.test(text) || REQUIREMENT_LINE_RE.test(text);
    if (
      SKIP_LINE_RE.test(text) ||
      isConditionalClaim(text) ||
      !stated ||
      /\b(?:matrix|also|both|ci)\b/i.test(text)
    )
      continue;
    for (const r of RUNTIMES) {
      r.re.lastIndex = 0;
      const matches = [...text.matchAll(r.re)];
      if (matches.length !== 1) continue; // several versions on one line: a range or a list, not a statement
      const m = matches[0]!;
      if (/^\s*(?:-|\u2013|\u2014|to|through)\s*\d/i.test(text.slice((m.index ?? 0) + m[0].length))) continue; // a range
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
    if (/^\S+\/$/.test(command.trim()) || /\s\|\s/.test(command)) continue; // a directory or a pipeline, not a command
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
    if (content === null) continue;
    const own = readLines(content);
    parsed.set(file, [...own, ...importedLines(ctx, file, own, readLines)]);
  }
  const readable = [...parsed.keys()];
  const collect = <T extends Statement>(fn: (file: string, lines: Line[]) => T[]): T[] =>
    readable.flatMap((file) => fn(file, parsed.get(file)!));

  const nestedParsed = new Map<string, Line[]>();
  for (const file of findNestedInstructionFiles(ctx)) {
    const content = ctx.read(file);
    if (content !== null) nestedParsed.set(file, readLines(content));
  }
  const nested = [...nestedParsed.keys()];
  const collectNested = <T extends Statement>(fn: (file: string, lines: Line[]) => T[]): T[] =>
    nested.flatMap((file) => fn(file, nestedParsed.get(file)!));
  const linesOf = (file: string) => parsed.get(file) ?? nestedParsed.get(file) ?? [];

  // Package manager
  // A file that names another package manager anywhere is ambiguous (bun as script runner, pnpm for installs...).
  const mentions = (file: string, name: string) =>
    linesOf(file).some(
      (l) =>
        !GLOBAL_INSTALL_RE.test(l.text) && new RegExp(`(?<![\\w@/.-])${name}(?![\\w-])`, 'i').test(l.text),
    );
  const pm = singleValuePerFile(collect(packageManagerStatements));
  // A sub-directory with its own package.json or lockfile is a separate project: it may use another manager.
  const ownsJsProject = (file: string) => {
    const parts = file.split('/').slice(0, -1);
    for (let i = parts.length; i > 0; i--) {
      const dir = parts.slice(0, i).join('/');
      if (['package.json', ...LOCKFILE_NAMES].some((f) => ctx.has(`${dir}/${f}`))) return true;
    }
    return false;
  };
  const pmNested = singleValuePerFile(
    collectNested(packageManagerStatements).filter((st) => !ownsJsProject(st.file)),
  );
  const pmPairs = [...pairs(pm), ...pm.flatMap((r) => pmNested.map((n): [Statement, Statement] => [r, n]))];
  for (const [a, b] of pmPairs) {
    if (a.value !== b.value && !mentions(a.file, b.value) && !mentions(b.file, a.value)) {
      add('package-manager', 'package manager', `${a.file} uses ${a.value}, ${b.file} uses ${b.value}.`, [
        side(a),
        side(b),
      ]);
    }
  }
  // A file that forbids a manager another file tells agents to use.
  for (const file of readable) {
    for (const f of forbiddenPackageManagers(parsed.get(file)!)) {
      for (const other of pm) {
        if (other.file === file || other.value !== f.value) continue;
        add(
          'package-manager',
          'package manager',
          `${other.file} uses ${other.value}, ${file} says not to use ${f.value}.`,
          [
            side(other),
            side({
              file,
              line: f.line,
              column: f.column,
              text: f.text,
              value: `not ${f.value}`,
              label: `not ${f.value}`,
            }),
          ],
        );
      }
    }
  }
  const manifest = manifestPackageManager(ctx);
  const lockfile = manifest ? null : lockfilePackageManager(ctx);
  for (const s of [...pm, ...pmNested]) {
    if (manifest && s.value !== manifest.value && !mentions(s.file, manifest.value)) {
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
    } else if (lockfile && s.value !== lockfile.value && !mentions(s.file, lockfile.value)) {
      add(
        'package-manager',
        'package manager',
        `${s.file} uses ${s.value}, but the repository has a ${lockfile.file} lockfile (${lockfile.value}).`,
        [side(s), { file: lockfile.file, line: 1, column: 1, text: lockfile.file, value: lockfile.value }],
      );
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
  const editorconfig = editorconfigIndent(ctx);
  if (editorconfig) {
    for (const s of indent) {
      if (s.value !== editorconfig.value && !editorconfig.others.has(s.value)) {
        add(
          'indentation',
          'indentation',
          `${s.file} asks for ${s.label}, .editorconfig sets ${editorconfig.label} for all files.`,
          [
            side(s),
            {
              file: editorconfig.file,
              line: editorconfig.line,
              column: 1,
              text: editorconfig.text,
              value: editorconfig.label,
            },
          ],
        );
      }
    }
  }

  // Runtime versions
  const runtime = collect(runtimeStatements);
  const versionConflict = (a: RuntimeStatement, b: RuntimeStatement): boolean => {
    const cmp = compareVersion(a.version, b.version);
    if (a.min === b.min) return cmp !== 0;
    // An exact version below a stated minimum can never satisfy it.
    const [floor, exact] = a.min ? [a, b] : [b, a];
    return compareVersion(exact.version, floor.version) < 0;
  };
  for (const id of new Set(runtime.map((s) => s.runtime))) {
    const per = singleValuePerFile(runtime.filter((s) => s.runtime === id)) as RuntimeStatement[];
    for (const [a, b] of pairs(per)) {
      if (versionConflict(a, b)) {
        add(
          'runtime-version',
          a.label.split(' ')[0]!,
          `${a.file} says ${a.label}, ${b.file} says ${b.label}.`,
          [side(a), side(b)],
        );
      }
    }
  }
  // Against what the repository declares: a pinned version file, go.mod, engines, requires-python.
  for (const ref of runtimeReferences(ctx)) {
    const per = singleValuePerFile(runtime.filter((s) => s.runtime === ref.runtime)) as RuntimeStatement[];
    for (const s of per) {
      // Two minimums that differ say nothing: documentation may recommend more than the manifest requires.
      if (s.min && ref.min) continue;
      const k = Math.min(s.version.length, ref.version.length);
      const same = compareVersion(s.version.slice(0, k), ref.version.slice(0, k)) === 0;
      const conflict =
        !s.min && !ref.min
          ? !same
          : s.min
            ? compareVersion(ref.version, s.version) < 0
            : compareVersion(s.version, ref.version) < 0;
      if (conflict) {
        add(
          'runtime-version',
          ref.label.split(' ')[0]!,
          `${s.file} says ${s.label}, ${ref.file} says ${ref.label}.`,
          [
            side(s),
            { file: ref.file, line: ref.line, column: 1, text: ref.text.slice(0, 160), value: ref.label },
          ],
        );
      }
    }
  }

  // Labelled and plainly worded commands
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

  // The manager an instruction file gives for a job against the one the repository's CI runs for it.
  const ciJobs = ciCommandsByJob(ctx);
  for (const category of new Set(commands.map((c) => c.category))) {
    const ci = ciJobs.get(category);
    if (!ci) continue;
    const ciManagers = new Set(ci.map((c) => c.manager));
    for (const cmd of singleValuePerFile(commands.filter((c) => c.category === category))) {
      const first = cmd.label.trim().split(/\s+/)[0] ?? '';
      if (!/^(?:npm|pnpm|yarn|bun)$/.test(first) || ciManagers.has(first)) continue;
      const theirs = ci[0]!;
      add(
        'instruction-vs-ci',
        `${category} command`,
        `${cmd.file} runs \`${cmd.label}\` for ${category}, CI (${theirs.file}) runs it with ${[...ciManagers].join(', ')}.`,
        [
          side(cmd),
          {
            file: theirs.file,
            line: theirs.line,
            column: 1,
            text: theirs.text.slice(0, 160),
            value: theirs.manager,
          },
        ],
      );
    }
  }

  findings.push(...divergedCopyFindings(ctx, readable), ...missingReferenceFindings(ctx));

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
      documentsCompared: readable.length + nested.length,
      conflicts: findings.length,
      byKind,
      scanComplete: !ctx.truncated,
    },
    documents: [...readable, ...nested],
    findings,
  };
}
