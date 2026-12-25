import { scanMarkdown } from './references/markdown.js';

const BLOCK_SCALAR_RE = /^([|>])[+-]?(?:[ \t]+#.*)?$/;
const NESTED_START_RE = /^(?:-(?:\s|$)|[^\s'"][^:]*:(?:\s|$))/;
const PLAIN_COMMENT_RE = /(?:^|\s)#/;
const DOUBLE_QUOTE_END_RE = /^(?:[^"\\]|\\.)*"/;
const SINGLE_QUOTE_END_RE = /^(?:[^']|'')*'/;

/** Locale-independent code-point ordering for deterministic path tie-breakers. */
export function compareLexically(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function leadingWhitespace(line: string): number {
  return line.match(/^\s*/)![0].length;
}

/**
 * Consume a YAML block scalar (`>` folded or `|` literal) starting after the
 * `key:` line. Returns the reconstructed value and the index of the last
 * consumed line (caller resumes scanning after it).
 */
function readBlockScalar(
  lines: string[],
  startIndex: number,
  keyIndent: number,
  style: '|' | '>',
): { value: string; lastIndex: number } {
  const collected: string[] = [];
  let blockIndent: number | null = null;
  let i = startIndex;
  for (; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim() === '') {
      collected.push('');
      continue;
    }
    const indent = leadingWhitespace(line);
    if (indent <= keyIndent || (blockIndent !== null && indent < blockIndent)) break;
    if (blockIndent === null) blockIndent = indent;
    collected.push(line.slice(blockIndent));
  }
  const value =
    style === '|'
      ? collected.join('\n').trim()
      : collected
          .join('\n')
          .split(/\n{2,}/)
          .map((para) => para.replace(/\n/g, ' ').trim())
          .join('\n')
          .trim();
  return { value, lastIndex: i - 1 };
}

function foldFlowScalar(lines: string[]): string {
  const last = lines.length - 1;
  return lines
    .map((line, index) => {
      const fromBreak = index === 0 ? line : line.trimStart();
      return index === last ? fromBreak : fromBreak.trimEnd();
    })
    .join('\n')
    .replace(/\n+/g, (breaks) => (breaks.length === 1 ? ' ' : breaks.slice(1)));
}

/** Read a plain or quoted scalar, preserving hashes inside quotes. */
function readFlowScalar(
  lines: string[],
  keyIndex: number,
  keyIndent: number,
  rawValue: string,
): { value: string; lastIndex: number } {
  let firstIndex = keyIndex;
  let text = rawValue;
  if (text === '' || text.startsWith('#')) {
    do {
      firstIndex++;
      text = lines[firstIndex]?.trim() ?? '';
    } while (firstIndex < lines.length && (text === '' || text.startsWith('#')));
    const firstLine = lines[firstIndex];
    if (!firstLine || leadingWhitespace(firstLine) <= keyIndent || NESTED_START_RE.test(text)) {
      return { value: '', lastIndex: keyIndex };
    }
  }

  const closingQuote = text.startsWith('"')
    ? DOUBLE_QUOTE_END_RE
    : text.startsWith("'")
      ? SINGLE_QUOTE_END_RE
      : null;
  if (closingQuote) text = text.slice(1);
  const parts: string[] = [];
  let i = firstIndex;
  for (; i < lines.length; i++) {
    const line = i === firstIndex ? text : lines[i]!;
    if (i !== firstIndex && line.trim() !== '' && leadingWhitespace(line) <= keyIndent) break;
    if (closingQuote) {
      const match = line.match(closingQuote);
      if (match) {
        parts.push(match[0].slice(0, -1));
        return { value: foldFlowScalar(parts), lastIndex: i };
      }
    } else {
      const comment = line.search(PLAIN_COMMENT_RE);
      if (comment !== -1) {
        parts.push(line.slice(0, comment));
        return { value: foldFlowScalar(parts).trim(), lastIndex: i };
      }
    }
    parts.push(line);
  }
  return { value: foldFlowScalar(parts).trim(), lastIndex: i - 1 };
}

/**
 * Minimal frontmatter parser: reads the leading `---` block and extracts
 * top-level `key: value` pairs, including multi-line YAML block scalars
 * (`key: >` folded / `key: |` literal) and plain or quoted values that wrap
 * onto indented lines. Intentionally supports only the subset used by
 * Cursor rules (.mdc) and skills (SKILL.md) — determinism over full YAML
 * compliance.
 */
export function parseFrontmatter(content: string): Record<string, string> | null {
  const normalized = content.replace(/^﻿/, '');
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
  if (!match) return null;
  const lines = match[1]!.split(/\r?\n/);
  const result: Record<string, string> = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1]!;
    const rawValue = kv[2]!.trim();
    const blockMatch = rawValue.match(BLOCK_SCALAR_RE);
    const keyIndent = leadingWhitespace(line);
    const { value, lastIndex } = blockMatch
      ? readBlockScalar(lines, i + 1, keyIndent, blockMatch[1] as '|' | '>')
      : readFlowScalar(lines, i, keyIndent, rawValue);
    result[key] = value;
    i = lastIndex;
  }
  return result;
}

/** Count lines that contain something other than whitespace. */
export function nonEmptyLines(content: string): number {
  return content.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
}

export function totalLines(content: string): number {
  return content.split(/\r?\n/).length;
}

/** Markdown headings (`#`–`######`). */
/** Markdown headings with text, skipping `#` lines inside code blocks, comments and frontmatter. */
export function countHeadings(content: string): number {
  return scanMarkdown(content).filter((node) => node.type === 'heading' && node.text.text.trim() !== '')
    .length;
}

/**
 * Signatures of credentials that must never live in a repository.
 * Applied to harness files (mcp.json, rules, AGENTS.md) — not a full secret
 * scanner, but catches the classic leaks deterministically.
 */
const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'OpenAI-style API key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: 'GitHub fine-grained PAT', re: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
  { name: 'AWS access key id', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'Slack incoming webhook URL', re: /hooks\.slack\.com\/services\/[A-Za-z0-9/]+/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Stripe secret key', re: /\bsk_(live|test)_[A-Za-z0-9]{16,}\b/ },
  { name: 'Private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

/** Results by exact content: the scan is a pure function of the text, and per-package scoring re-reads the same shared root files. */
const secretCache = new Map<string, string | null>();
const SECRET_CACHE_LIMIT = 4096;

export function findSecret(content: string): string | null {
  const cached = secretCache.get(content);
  if (cached !== undefined) return cached;
  let found: string | null = null;
  for (const { name, re } of SECRET_PATTERNS) {
    if (re.test(content)) {
      found = name;
      break;
    }
  }
  if (secretCache.size >= SECRET_CACHE_LIMIT) secretCache.clear();
  secretCache.set(content, found);
  return found;
}

/**
 * Returns `undefined` only when `content` fails to parse as JSON — a valid
 * but falsy JSON value (`null`, `false`, `0`, `""`) is returned as-is, since
 * JSON itself can never produce `undefined`. Callers must check
 * `=== undefined` for "did not parse", not a truthiness check.
 */
export function safeJsonParse(content: string): unknown | undefined {
  try {
    return JSON.parse(content);
  } catch {
    return undefined;
  }
}

/**
 * Minimal TOML reader for the top-level string keys of a standalone agent file
 * (Codex `.codex/agents/*.toml`). Reads `key = "…"`, `key = '…'` and
 * triple-quoted multi-line strings until the first `[table]` header; other
 * value types and nested tables are ignored. Determinism over full TOML
 * compliance, and no runtime dependency.
 */
export function parseTomlTopLevelStrings(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.replace(/^﻿/, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line.startsWith('[')) break;
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*=\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1]!;
    const raw = kv[2]!;
    const delimiter = raw.startsWith('"""') ? '"""' : raw.startsWith("'''") ? "'''" : null;
    if (delimiter) {
      const parts: string[] = [];
      let rest = raw.slice(3);
      while (!rest.includes(delimiter) && i + 1 < lines.length) {
        parts.push(rest);
        rest = lines[++i]!;
      }
      parts.push(rest.split(delimiter)[0]!);
      result[key] = parts.join('\n').trim();
      continue;
    }
    const basic = raw.match(/^"((?:[^"\\]|\\.)*)"/);
    if (basic) {
      try {
        result[key] = String(JSON.parse(`"${basic[1]!}"`)).trim();
      } catch {
        result[key] = basic[1]!.trim();
      }
      continue;
    }
    const literal = raw.match(/^'([^']*)'/);
    if (literal) result[key] = literal[1]!.trim();
  }
  return result;
}
