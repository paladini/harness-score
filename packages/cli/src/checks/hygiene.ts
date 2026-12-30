import { collectHarnessTextFiles } from '../harness/collectors.js';
import { mcpConfigPaths } from '../harness/mcp.js';
import type { Check, ScanContext } from '../types.js';
import { findSecret, safeJsonParse } from '../util.js';
import { detectEcosystems } from './sensors.js';

const ENV_FILE_RE = /(^|\/)\.env(\.[^/]+)?$/;
const ENV_TEMPLATE_RE = /\.(example|sample|template|dist)$/;
const CREDENTIAL_WORDS = new Set([
  'token',
  'key',
  'secret',
  'password',
  'passwd',
  'auth',
  'apikey',
  // Header names whose whole value is a credential: a literal
  // `Authorization: Bearer …` or `Cookie: session=…` in MCP config is a
  // committed credential even when it matches no known token signature.
  'authorization',
  'cookie',
  'credential',
]);
/**
 * Secret references in each MCP client's documented syntax: `${VAR}` and
 * `${VAR:-}` (Claude Code), `${env:VAR}` (Cursor, VS Code),
 * `${input:id}` (VS Code), `{env:VAR}` (OpenCode), `${{ secrets.NAME }}` (Continue).
 */
const SECRET_REFERENCE_RE =
  /\$\{[A-Za-z_][A-Za-z0-9_]*(?::-)?\}|\$?\{env:[A-Za-z_][A-Za-z0-9_]*\}|\$\{input:[\w.-]+\}|\$\{\{\s*secrets\.[\w-]+\s*\}\}/;
/** A Claude Code `${VAR:-default}` with a non-empty default commits that default as a literal. */
const LITERAL_FALLBACK_RE = /\$\{[A-Za-z_][A-Za-z0-9_]*:-[^}]/;

function isSecretReference(value: string): boolean {
  return SECRET_REFERENCE_RE.test(value) && !LITERAL_FALLBACK_RE.test(value);
}

/**
 * An obvious documentation placeholder is not a committed credential:
 * `Bearer <YOUR_TOKEN>`, `Bearer your-token-here`, `Bearer example-token`,
 * `Bearer changeme` in a demo/example MCP config. Scoped to the token
 * after a Bearer/Basic scheme (plus a bare `<…>` value anywhere).
 *
 * The exemption is deliberately narrow: apart from `<…>`, `xxx…` and
 * `***…`, every word of the identifier must be a placeholder cue or filler
 * word and at least one word must be a cue, so a real token that merely
 * starts with `my-`/`your-`/`example-` (or ends with `-example`) still
 * fails HYG-08. Generic credential names are filler only — `access-token`,
 * `api-key` and `password-123` still fail — as does a bare pronoun or verb
 * (`my`, `insert`): those words only signal a placeholder inside a phrase.
 * At most one 1–3 digit segment may ride along (`example-token-1`, not
 * `your-token-123-456`). A `${VAR:-literal}` default is a committed literal
 * and is never a placeholder.
 */
const PLACEHOLDER_CUES = new Set([
  'add',
  'change',
  'changeme',
  'dummy',
  'enter',
  'example',
  'fake',
  'here',
  'insert',
  'my',
  'no',
  'none',
  'not',
  'null',
  'paste',
  'placeholder',
  'put',
  'redacted',
  'replace',
  'sample',
  'set',
  'todo',
  'undefined',
  'your',
]);

/** Filler may accompany a cue but never exempts a token on its own. */
const PLACEHOLDER_FILLER = new Set([
  'a',
  'access',
  'account',
  'actual',
  'an',
  'api',
  'app',
  'application',
  'auth',
  'authorization',
  'basic',
  'bearer',
  'config',
  'configuration',
  'credential',
  'credentials',
  'custom',
  'env',
  'environment',
  'goes',
  'host',
  'id',
  'is',
  'key',
  'me',
  'name',
  'new',
  'own',
  'password',
  'passwd',
  'personal',
  'please',
  'private',
  'project',
  'public',
  'real',
  'secret',
  'server',
  'service',
  'string',
  'text',
  'the',
  'this',
  'token',
  'url',
  'use',
  'user',
  'username',
  'using',
  'valid',
  'value',
  'variable',
  'with',
]);

/**
 * Pronoun/verb cues (plus `here`/`no`/`not`) only signal a placeholder
 * inside a phrase such as `replace-me` or `token-goes-here`; standing
 * alone they are not a placeholder. Filler pronouns/verbs (`me`, `use`)
 * already fail alone for lack of a cue.
 */
const PLACEHOLDER_CUES_NEEDING_CONTEXT = new Set([
  'add',
  'change',
  'enter',
  'here',
  'insert',
  'my',
  'no',
  'not',
  'paste',
  'put',
  'replace',
  'set',
  'your',
]);

function isPlaceholderToken(token: string): boolean {
  if (/^<[^>\s]+>$/.test(token)) return true;
  if (/^(?:x{3,}(?:[-_x]+)?|\*{3,})$/i.test(token)) return true;
  // Split on separators and camelCase humps: your-token-here,
  // YOUR_API_KEY and yourTokenHere are the same placeholder identifier.
  const words = token
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
    .split(/[-_.]+/)
    .filter(Boolean);
  if (words.length === 1 && PLACEHOLDER_CUES_NEEDING_CONTEXT.has(words[0]!)) return false;
  const numericSegments = words.filter((word) => /^\d+$/.test(word));
  return (
    words.length > 0 &&
    words.some((word) => PLACEHOLDER_CUES.has(word)) &&
    numericSegments.length <= 1 &&
    words.every(
      (word) =>
        PLACEHOLDER_CUES.has(word) ||
        PLACEHOLDER_FILLER.has(word) ||
        /^x{2,}$/.test(word) ||
        /^\d{1,3}$/.test(word),
    )
  );
}

function isPlaceholderCredential(value: string): boolean {
  if (LITERAL_FALLBACK_RE.test(value)) return false;
  const trimmed = value.trim();
  const scheme = trimmed.match(/^(?:bearer|basic)\s+(\S+)$/i);
  if (scheme) return isPlaceholderToken(scheme[1]!);
  return /^<[^>\s]+>$/.test(trimmed);
}

/**
 * Root license file names in common use: LICENSE, LICENCE, COPYING, UNLICENSE and
 * per-license files such as LICENSE-MIT or LICENSE-APACHE-2.0, plain or as a text
 * document. The suffix must name a known license, so `LICENSE-THIRD-PARTY.txt`,
 * `LICENSE-HEADER.txt` and source files such as `license.ts` do not match.
 */
const LICENSE_FILE_RE =
  /^(?:licen[sc]e(?:-(?:mit|apache|0?bsd|[al]?gpl|mpl|epl|eupl|isc|cc0?|bsl|boost|zlib|unlicense|ofl|artistic|wtfpl)(?:(?:-|v?\d)[a-z0-9-]*(?:\.\d[a-z0-9-]*)*)?)?|copying|unlicense)(?:\.(?:md|txt|rst|adoc))?$/i;

const CLOSED_SOURCE_LICENSES = new Set(['proprietary', 'unlicensed']);

function readJsonObject(ctx: ScanContext, path: string): Record<string, unknown> | null {
  const content = ctx.read(path);
  if (content === null) return null;
  const parsed = safeJsonParse(content);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
}

/** npm/Composer closed-source token, quoted as declared. Arrays are not a package.json license. */
function closedSourceLicenseString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!CLOSED_SOURCE_LICENSES.has(trimmed.toLowerCase())) return null;
  return JSON.stringify(trimmed);
}

/** Composer `license` is a string or an array; every entry must be closed-source. */
function closedSourceComposerLicense(value: unknown): string | null {
  const asString = closedSourceLicenseString(value);
  if (asString) return asString;
  if (!Array.isArray(value) || value.length === 0) return null;
  const labels = value.map((entry) => closedSourceLicenseString(entry));
  if (labels.some((label) => label === null)) return null;
  return JSON.stringify(value.map((entry) => (entry as string).trim()));
}

/** Root manifests only. A nested package must not waive the repository LICENSE check. */
function closedSourceLicenseEvidence(ctx: ScanContext): string | null {
  const composer = readJsonObject(ctx, 'composer.json');
  const composerLicense = composer ? closedSourceComposerLicense(composer.license) : null;
  if (composerLicense) {
    return `composer.json declares license ${composerLicense}; HYG-05 does not apply.`;
  }
  const pkg = readJsonObject(ctx, 'package.json');
  const pkgLicense = pkg ? closedSourceLicenseString(pkg.license) : null;
  if (pkgLicense) {
    return `package.json declares license ${pkgLicense}; HYG-05 does not apply.`;
  }
  return null;
}

/**
 * A key is credential-shaped only if one of its camelCase/snake_case/kebab-case
 * segments is a credential word (allowing a simple trailing-"s" plural, since
 * an array of secrets is commonly named "apiKeys"/"tokens") — "apiKey" and
 * "API_TOKENS" match, but "authorName" and "keyword" don't (substring
 * matching flagged those).
 */
function isCredentialShapedKey(key: string): boolean {
  const segments = key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .split(/[_\-\s]+/)
    .map((s) => s.toLowerCase())
    .filter(Boolean);
  // Codex `bearer_token_env_var = "NAME"` holds the variable's name, not the secret.
  if (segments.at(-2) === 'env' && segments.at(-1) === 'var') return false;
  return segments.some(
    (s) => CREDENTIAL_WORDS.has(s) || (s.endsWith('s') && CREDENTIAL_WORDS.has(s.slice(0, -1))),
  );
}

/**
 * Recursively collect stringified values of credential-shaped keys
 * (token/key/secret/password/…). An array found under a credential-shaped
 * key is treated as a list of credential values itself — not recursed into
 * generically — so e.g. `"apiKeys": ["sk-...", "sk-..."]` still surfaces
 * both literals instead of losing the key context on recursion.
 */
function credentialShapedValues(node: unknown, keyIsCredential = false): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((item) => {
      if (
        keyIsCredential &&
        (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')
      ) {
        return [String(item)];
      }
      return credentialShapedValues(item);
    });
  }
  if (!node || typeof node !== 'object') return [];
  const values: string[] = [];
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const credential = isCredentialShapedKey(key);
    if (
      credential &&
      (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    ) {
      values.push(String(value));
    } else if (Array.isArray(value)) {
      values.push(...credentialShapedValues(value, credential));
    } else if (value && typeof value === 'object') {
      values.push(...credentialShapedValues(value));
    }
  }
  return values;
}

/**
 * VS Code's top-level `inputs` only declare prompts (`"password": true` hides
 * what the user types), so they never hold a secret value.
 */
function withoutVsCodeInputs(file: string, parsed: unknown): unknown {
  if (
    !/(^|\/)\.vscode\/mcp\.json$/.test(file) ||
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed)
  ) {
    return parsed;
  }
  const { inputs: _inputs, ...rest } = parsed as Record<string, unknown>;
  return rest;
}

/**
 * A Codex `[mcp_servers.<id>.env_http_headers]` table maps each header name to
 * the environment variable that holds its value, so `X-Api-Key = "SVC_KEY"`
 * commits no secret. The literal counterpart is `http_headers`.
 */
const ENV_HTTP_HEADERS_TABLE_RE =
  /^\s*\[\s*mcp_servers\s*\.\s*(?:[\w-]+|"[^"]*"|'[^']*')\s*\.\s*["']?env_http_headers["']?\s*\]\s*(?:#.*)?$/;
const ENV_VAR_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Credentials embedded in a URL string: a userinfo password
 * (`https://user:password@host/mcp`) or a credential-shaped query/fragment
 * parameter (`?api_key=…`, `#access_token=…`). The surrounding field is
 * usually just `url`, so the credential-shaped-key scan never sees these;
 * the extracted credential itself is returned so the same interpolation
 * test applies (`https://user:${PASSWORD}@host` still passes).
 */
function urlCredentialValues(value: string): string[] {
  const values: string[] = [];
  for (const match of value.matchAll(/[a-z][a-z0-9+.-]*:\/\/([^/\s"'?#@]+)@/gi)) {
    const userinfo = match[1]!;
    const colon = userinfo.indexOf(':');
    if (colon >= 0 && colon < userinfo.length - 1) values.push(userinfo.slice(colon + 1));
  }
  for (const match of value.matchAll(/[?&#]([^=&#\s"']+)=([^&#\s"']*)/g)) {
    let name = match[1]!;
    try {
      name = decodeURIComponent(name);
    } catch {
      // Keep the raw parameter name.
    }
    if (match[2] && isCredentialShapedKey(name)) values.push(match[2]);
  }
  return values;
}

/** Every string value in a parsed config, for the URL-credential scan. */
function allStringValues(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(allStringValues);
  if (node && typeof node === 'object') {
    return Object.values(node as Record<string, unknown>).flatMap(allStringValues);
  }
  return [];
}

/** Credential-valued YAML/TOML entries used by Continue and Codex MCP configs. */
function credentialValuesFromKeyValueConfig(content: string): string[] {
  const values: string[] = [];
  let inEnvHeaders = false;
  for (const line of content.split(/\r?\n/)) {
    // Any line opening with `[` ends the exemption, so an unusual header cannot extend it.
    if (/^\s*\[/.test(line)) inEnvHeaders = ENV_HTTP_HEADERS_TABLE_RE.test(line);
    const match = line.match(/^\s*["']?([A-Za-z_][\w-]*)["']?\s*[:=]\s*(.*?)\s*(?:#.*)?$/);
    if (!match || !isCredentialShapedKey(match[1]!)) continue;
    const raw = match[2]!.trim().replace(/,\s*$/, '');
    if (!raw || raw === '|' || raw === '>') continue;
    const unwrapped = raw.replace(/^(?:['"])(.*)(?:['"])$/, '$1');
    if (inEnvHeaders && ENV_VAR_NAME_RE.test(unwrapped)) continue;
    if (unwrapped.startsWith('[') && unwrapped.endsWith(']')) {
      values.push(
        ...unwrapped
          .slice(1, -1)
          .split(',')
          .map((value) => value.trim().replace(/^['"]|['"]$/g, '')),
      );
    } else {
      values.push(unwrapped);
    }
  }
  return values;
}

interface IgnoreRule {
  tokens: GlobToken[];
  negate: boolean;
  dirOnly: boolean;
  /** Patterns with a slash match from the root; others match a name at any depth. */
  anchored: boolean;
  /** The pattern as written, minus any leading `!`, `/` or trailing `/`. */
  pattern: string;
}

/**
 * Git's wildmatch works on bytes, not characters: `?` and a character
 * class each match exactly one byte, so `.env.?` does not ignore
 * `.env.é` (two UTF-8 bytes) while `.env.??` does, and an emoji needs
 * four `?`. Patterns and paths are therefore matched as their UTF-8
 * bytes throughout — the rule matcher below and the HYG-02 variant
 * search share these tokens, so the two cannot disagree about what a
 * pattern matches. A JavaScript regex over UTF-16 code units cannot
 * express this: `[^/]` consumes a whole `é`, and no regex token can
 * consume half of one for the first of two `?`.
 */
const UTF8 = new TextEncoder();
const BYTE_SLASH = 0x2f; // /
const BYTE_STAR = 0x2a; // *
const BYTE_QUESTION = 0x3f; // ?
const BYTE_BACKSLASH = 0x5c; // \
const BYTE_LBRACKET = 0x5b; // [
const BYTE_RBRACKET = 0x5d; // ]

/**
 * The POSIX classes git recognises, as byte predicates (C locale:
 * `[:print:]` is ASCII printable only, so neither byte of `é` is in
 * it). A Map, not an object literal: `[[:constructor:]]` and kin must
 * not resolve through Object.prototype to an inherited member with no
 * `test`, which crashed the coverage search. Git treats an unknown
 * class name as a class that matches nothing — even negated, and even
 * alongside other members (`[[:bogus:]a]`, `[![:bogus:]]`) — which
 * parseCharacterClass reproduces.
 */
const POSIX_CLASSES = new Map<string, (byte: number) => boolean>([
  ['alpha', (b) => (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a)],
  ['alnum', (b) => (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a) || (b >= 0x30 && b <= 0x39)],
  ['digit', (b) => b >= 0x30 && b <= 0x39],
  ['upper', (b) => b >= 0x41 && b <= 0x5a],
  ['lower', (b) => b >= 0x61 && b <= 0x7a],
  ['space', (b) => b === 0x20 || (b >= 0x09 && b <= 0x0d)],
  ['blank', (b) => b === 0x20 || b === 0x09],
  [
    'punct',
    (b) =>
      (b >= 0x21 && b <= 0x2f) ||
      (b >= 0x3a && b <= 0x40) ||
      (b >= 0x5b && b <= 0x60) ||
      (b >= 0x7b && b <= 0x7e),
  ],
  ['xdigit', (b) => (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x46) || (b >= 0x61 && b <= 0x66)],
  ['cntrl', (b) => b < 0x20 || b === 0x7f],
  ['print', (b) => b >= 0x20 && b <= 0x7e],
  ['graph', (b) => b > 0x20 && b <= 0x7e],
]);

interface CharacterClass {
  /** Index just past the closing `]`. */
  end: number;
  test: (byte: number) => boolean;
}

/**
 * A gitignore character class at `start` in the pattern's UTF-8 bytes
 * (`[v]`, `[!a-z]`, `[[:alpha:]]`), or null when the `[` opens no class
 * and is a literal. Members are bytes: `[é]` is the two bytes of `é`,
 * so it matches one byte of a name and `[é][é]` matches `.env.é`.
 * Like `*` and `?`, a class never matches `/`. An unknown POSIX name
 * (`[[:constructor:]]`, `[[:bogus:]]`) or a missing closing `]` makes
 * the class match nothing, as in git, rather than falling back to
 * literal brackets.
 */
function parseCharacterClass(bytes: Uint8Array, start: number): CharacterClass | null {
  let i = start + 1;
  let negate = false;
  if (bytes[i] === 0x21 || bytes[i] === 0x5e) {
    // ! or ^
    negate = true;
    i++;
  }
  const items: Array<(byte: number) => boolean> = [];
  let invalid = false;
  // First `:]` at or after the last `[:` seen, -1 when there is none, -2
  // before the first look. A later `[:` before that terminator shares it
  // (the scan found the earliest one), and one past it rescans from
  // there, so a class full of `[:` with no `:]` is scanned once, not
  // once per sequence.
  let posixClose = -2;
  // A `]` immediately after `[` or `[!` is a literal member.
  let first = true;
  const readByte = (): number => {
    if (bytes[i] === BYTE_BACKSLASH && i + 1 < bytes.length) i++;
    return bytes[i++] ?? 0;
  };
  while (i < bytes.length && (first || bytes[i] !== BYTE_RBRACKET)) {
    first = false;
    if (bytes[i] === BYTE_LBRACKET && bytes[i + 1] === 0x3a) {
      // [:name:] — only a POSIX class when the closing :] exists;
      // `[[:alpha]` is a plain class containing `[`, `:` and letters.
      if (posixClose !== -1 && posixClose < i + 2) {
        posixClose = -1;
        for (let j = i + 2; j + 1 < bytes.length; j++) {
          if (bytes[j] === 0x3a && bytes[j + 1] === BYTE_RBRACKET) {
            posixClose = j;
            break;
          }
        }
      }
      const close = posixClose;
      if (close !== -1) {
        // Known names are at most six bytes (`xdigit`); anything longer
        // is unknown without decoding a crafted name of any length.
        const posix =
          close - (i + 2) <= 6
            ? POSIX_CLASSES.get(String.fromCharCode(...bytes.subarray(i + 2, close)))
            : undefined;
        if (posix) items.push(posix);
        else invalid = true;
        i = close + 2;
        continue;
      }
    }
    const lo = readByte();
    if (bytes[i] === 0x2d && i + 1 < bytes.length && bytes[i + 1] !== BYTE_RBRACKET) {
      // Range. A reversed range ([z-a]) matches only its low end in git.
      i++;
      const hi = readByte();
      items.push((b) => b === lo || (b >= lo && b <= hi));
    } else {
      items.push((b) => b === lo);
    }
  }
  if (i >= bytes.length) {
    // No closing `]`: git matches nothing, not a literal `[`.
    return { end: bytes.length, test: () => false };
  }
  if (items.length === 0 && !invalid) return null;
  return {
    end: i + 1,
    test: invalid
      ? () => false
      : (byte) => byte !== BYTE_SLASH && items.some((item) => item(byte)) !== negate,
  };
}

type GlobToken =
  | { kind: 'literal'; byte: number }
  | { kind: 'any' }
  | { kind: 'star' }
  | { kind: 'starAny' }
  | { kind: 'doubleStarSlash' }
  | { kind: 'doubleStarSlashBody' }
  | { kind: 'class'; test: (byte: number) => boolean };

/**
 * A gitignore pattern as byte tokens, following git's wildmatch
 * implementation rather than the gitignore documentation (verified
 * with `git check-ignore --no-index`). The docs reserve `**` for
 * whole path components and call any other star run an ordinary `*`,
 * but the implementation is more specific:
 *
 * - A star run of two or more followed by `/` matches zero or more
 *   directories only when everything before it in the pattern is a
 *   plain literal: `.env.**` + `/production` ignores
 *   `.env.production` and `.env.x/y/production`, `***` + `/.env.*` covers
 *   the root variants, `x**` + `/y` crosses directories. Any earlier
 *   wildcard construct — `?`, a class, a star, an escape — makes the
 *   run an ordinary `*`: `[a-z]**` + `/.env.production` ignores
 *   `app/.env.production` but not `app/child/.env.production`, and
 *   `?/a**` + `/y` does not cross either. Escaped and class stars are
 *   not wildcards, so `**\*` + `/y` and `[*][*]` contain no such run,
 *   and a `/` inside a class or escaped does not follow the run.
 * - A trailing star run of two or more matches everything from
 *   there, `/` included, wherever it sits: `x/***` and `x***` both
 *   ignore `x/y/z`, and `.env/**` still does not ignore `.env`
 *   itself (the slash must match). A run in the middle not followed
 *   by `/` (`**x`, `x**y`) is an ordinary `*`.
 *
 * This is a security check, so it follows the implementation:
 * judging by the docs would pass a .gitignore whose negation git
 * honours (`!.env.**` + `/production` really does re-include the
 * root variant) and fail one git honours the other way. `?` and a
 * class match one byte other than `/`, and `\x` is the literal byte
 * `x`. A directory-crossing run expands to a pair of tokens: the
 * first may be skipped entirely (zero directories), the body token
 * is entered by consuming a byte and can only be left by consuming
 * a `/` — without that split, `a/**` + `/b` would match `a/xb` as
 * well as `a/b` and `a/x/b`.
 */
function parseGlob(pattern: string): GlobToken[] {
  const bytes = UTF8.encode(pattern);
  const tokens: GlobToken[] = [];
  // Whether everything before the current byte is a plain literal.
  // Only then does a star run followed by `/` cross directories in
  // git; any earlier `?`, class, star or escape makes it ordinary.
  let literalPrefix = true;
  for (let i = 0; i < bytes.length; ) {
    const byte = bytes[i] ?? 0;
    if (byte === BYTE_STAR) {
      let runEnd = i;
      while (bytes[runEnd] === BYTE_STAR) runEnd++;
      const run = runEnd - i;
      if (run >= 2 && bytes[runEnd] === BYTE_SLASH && literalPrefix) {
        // Zero or more directories.
        tokens.push({ kind: 'doubleStarSlash' }, { kind: 'doubleStarSlashBody' });
        i = runEnd + 1;
      } else if (run >= 2 && runEnd === bytes.length) {
        // A trailing run of two or more: everything from here.
        tokens.push({ kind: 'starAny' });
        i = runEnd;
      } else {
        // An ordinary star run, however long, is a single `*`.
        if (tokens[tokens.length - 1]?.kind !== 'star') tokens.push({ kind: 'star' });
        i = runEnd;
      }
      literalPrefix = false;
    } else if (byte === BYTE_QUESTION) {
      tokens.push({ kind: 'any' });
      i++;
      literalPrefix = false;
    } else if (byte === BYTE_BACKSLASH && i + 1 < bytes.length) {
      tokens.push({ kind: 'literal', byte: bytes[i + 1] ?? 0 });
      i += 2;
      literalPrefix = false;
    } else if (byte === BYTE_LBRACKET) {
      const characterClass = parseCharacterClass(bytes, i);
      if (characterClass) {
        tokens.push({ kind: 'class', test: characterClass.test });
        i = characterClass.end;
      } else {
        tokens.push({ kind: 'literal', byte });
        i++;
      }
      literalPrefix = false;
    } else {
      tokens.push({ kind: 'literal', byte });
      i++;
    }
  }
  return tokens;
}

/** Epsilon closure of an NFA position set: a star may match nothing. */
function globClosure(tokens: GlobToken[], positions: Set<number>): Set<number> {
  const closed = new Set(positions);
  const stack = [...closed];
  while (stack.length > 0) {
    const position = stack.pop() ?? 0;
    const kind = tokens[position]?.kind;
    // doubleStarSlash may match zero directories, skipping its body.
    const next = kind === 'doubleStarSlash' ? position + 2 : position + 1;
    if ((kind === 'star' || kind === 'starAny' || kind === 'doubleStarSlash') && !closed.has(next)) {
      closed.add(next);
      stack.push(next);
    }
  }
  return closed;
}

function globStep(tokens: GlobToken[], positions: Set<number>, byte: number): Set<number> {
  const next = new Set<number>();
  for (const position of positions) {
    const token = tokens[position];
    if (!token) continue;
    if (token.kind === 'star') {
      if (byte !== BYTE_SLASH) next.add(position);
    } else if (token.kind === 'starAny') {
      next.add(position);
    } else if (token.kind === 'doubleStarSlash') {
      next.add(position + 1);
      if (byte === BYTE_SLASH) next.add(position + 2);
    } else if (token.kind === 'doubleStarSlashBody') {
      next.add(position);
      if (byte === BYTE_SLASH) next.add(position + 1);
    } else if (
      (token.kind === 'any' && byte !== BYTE_SLASH) ||
      (token.kind === 'literal' && token.byte === byte) ||
      (token.kind === 'class' && token.test(byte))
    ) {
      next.add(position + 1);
    }
  }
  return globClosure(tokens, next);
}

/** Whether a pattern's tokens match a whole path, byte for byte as git does. */
function matchesGlob(tokens: GlobToken[], path: string): boolean {
  let positions = globClosure(tokens, new Set([0]));
  for (const byte of UTF8.encode(path)) positions = globStep(tokens, positions, byte);
  return positions.has(tokens.length);
}

/** The root .gitignore as ordered rules (wildcards, `**`, `!` and trailing `/`). */
function gitignoreRules(ctx: ScanContext): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const raw of (ctx.read('.gitignore') ?? '').split(/\r?\n/)) {
    let line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const negate = line.startsWith('!');
    if (negate) line = line.slice(1);
    const dirOnly = line.endsWith('/');
    if (dirOnly) line = line.slice(0, -1);
    const anchored = line.includes('/');
    if (line.startsWith('/')) line = line.slice(1);
    if (line !== '') rules.push({ tokens: parseGlob(line), negate, dirOnly, anchored, pattern: line });
  }
  return rules;
}

/** Whether `path` is ignored: the last matching rule wins, and an ignored parent directory ignores everything in it. */
function isIgnored(rules: IgnoreRule[], path: string): boolean {
  const parts = path.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const isDir = i < parts.length;
    const subpath = parts.slice(0, i).join('/');
    let ignored = false;
    for (const rule of rules) {
      if (rule.dirOnly && !isDir) continue;
      if (matchesGlob(rule.tokens, rule.anchored ? subpath : (parts[i - 1] ?? ''))) ignored = !rule.negate;
    }
    if (ignored) return true;
  }
  return false;
}

/**
 * Patterns that on their own ignore every `.env.<variant>` name, not just
 * named ones: a wildcard spanning the whole suffix (`.env.*`, `.env*` and
 * equivalents). Probing individual variant names cannot prove coverage —
 * `.env` + `.env.local` leaves `.env.production` stageable, however many
 * names are enumerated — so coverage itself is decided by the language
 * search in envVariantCoverage below; this list only tells whether a
 * negation had established coverage to undo, for the evidence wording.
 * Star runs inside the component span the suffix just as a single `*`
 * does (`.env**`, `.env.***`, `***` all cover every variant), and a
 * leading run of two or more stars followed by `/` matches zero
 * directories in git's implementation, so `***` + `/.env.*` is coverage
 * too; `.env.**` + `/production` is not (it covers only that one
 * variant) and neither is a `/**` suffix (`.env/**`).
 */
const ENV_VARIANT_WILDCARD_RE =
  /^(?:\*{2,}\/)*(?:\*+|\.\*+|\.\*+\.\*+|\*+\.\*+|\.env\*+|\.env\.\*+|\.env\*+\.\*+|\.env\.\?\*+|\*+\.env\*+|\*+\.env\.\*+)$/;

/**
 * Template suffixes (`.env.example` and kin): names ending in one expose no
 * real env file, the same names HYG-03 exempts.
 */
const ENV_TEMPLATE_SUFFIXES = ['.example', '.sample', '.template', '.dist'];

interface VariantRule {
  label: string;
  negate: boolean;
  tokens: GlobToken[];
}

/**
 * A rule as it can match a root env-variant name (`.env.<suffix>`), or
 * null for a directory-only rule. The tokens are the rule's own: the
 * search alphabet contains no `/`, so a pattern anchored below the
 * root simply never accepts a variant name, while a star run followed
 * by `/` — leading (`***` + `/.env.*`) or after other characters
 * (`.env.**` + `/production`) — matches at the root through its
 * zero-directory epsilon, exactly as git's implementation judges the
 * same name, and a trailing star run behaves like `*` within it.
 */
function variantRule(rule: IgnoreRule): VariantRule | null {
  if (rule.dirOnly) return null;
  return { label: `!${rule.pattern}`, negate: rule.negate, tokens: rule.tokens };
}

const subsetKeys = new WeakMap<Set<number>, string>();
const subsetKey = (positions: Set<number>): string => {
  let key = subsetKeys.get(positions);
  if (key === undefined) {
    key = [...positions].sort((a, b) => a - b).join(',');
    subsetKeys.set(positions, key);
  }
  return key;
};

/**
 * Longest prefix of a template suffix that is a suffix of the name so far.
 * The name is a template exactly when this state is a whole suffix.
 */
function templateStep(state: string, byte: number): string {
  // Template suffixes are ASCII, so a non-ASCII byte resets matching.
  const candidate = state + String.fromCharCode(byte);
  let best = '';
  for (const suffix of ENV_TEMPLATE_SUFFIXES) {
    for (let length = Math.min(suffix.length, candidate.length); length > best.length; length--) {
      if (candidate.endsWith(suffix.slice(0, length))) best = suffix.slice(0, length);
    }
  }
  return best;
}

/**
 * Whether the rules ignore every real env variant, honouring rule order.
 *
 * This is a language question, not a prefix one: `!.env?` re-includes only
 * single-byte suffixes such as `.envX`, never a `.env.<variant>` name,
 * while `!.env.p*` exposes every `p…` variant until a later rule covering
 * that whole range (`.env.p*`, `.env.*`) re-ignores it — naming one of them
 * (`.env.production`) does not. So the check searches for a witness: a real
 * variant name (`.env.` plus a non-empty, non-template suffix) whose last
 * matching rule is a negation or which no rule matches at all. The search
 * runs over bytes, as git matches: `!.env.??` re-includes `.env.é` (two
 * UTF-8 bytes) and a following `.env.?` does not re-ignore it, while
 * `!.env.é` followed by `.env.??` leaves nothing exposed.
 *
 * The search is a product automaton over the rules that can match such a
 * name, run over a symbolic alphabet: one representative of each cell of
 * the partition the rules' literal and character-class predicates (and
 * the template suffixes) induce on bytes. A representative set built
 * only from bytes the rules name can miss a whole category — no rule
 * above names a digit, yet `!.env.[![:alpha:]]*` re-includes `.env.1`
 * even after punctuation, space and control suffixes are re-ignored — so
 * the candidate pool is every byte a file name can contain, and
 * representatives are kept per predicate signature rather than per
 * named byte. A witness over this alphabet then exists exactly when
 * a real variant name is exposed.
 */
function envVariantCoverage(rules: IgnoreRule[]): {
  covered: boolean;
  exposedBy: string | null;
  inconclusive: boolean;
} {
  const hasWildcard = rules.some(
    (rule) => !rule.negate && !rule.dirOnly && ENV_VARIANT_WILDCARD_RE.test(rule.pattern),
  );
  // Only rules that can match some `.env.<suffix>` name can affect the
  // outcome; the rest (node_modules, dist, …) drop out of the product.
  const relevant: Array<{
    rule: VariantRule;
    initial: Set<number>;
    transitions: Map<string, Set<number>>;
  }> = [];
  for (const rule of rules) {
    const variant = variantRule(rule);
    if (!variant) continue;
    let positions = globClosure(variant.tokens, new Set([0]));
    for (const byte of UTF8.encode('.env.')) positions = globStep(variant.tokens, positions, byte);
    // A rule dead after the `.env.` prefix can never match a variant.
    // One that accepts only the prefix itself (`!.env?`) may stay: it
    // accepts no name with a suffix, so it exposes nothing.
    if (positions.size > 0) relevant.push({ rule: variant, initial: positions, transitions: new Map() });
  }

  const templateBytes = [...new Set(UTF8.encode(ENV_TEMPLATE_SUFFIXES.join('')))];

  // Symbolic alphabet: one representative per cell of the partition the
  // relevant rules' predicates induce. A byte's effect on the search
  // is exhausted by which literal it equals (if any), which character
  // classes it belongs to, and whether it continues a template suffix —
  // the last is fixed by the byte itself when it occurs in a suffix,
  // and every other byte resets template matching alike. Bytes
  // sharing that signature are interchangeable, so keeping one of each
  // loses no witness. The pool must span every category a class can
  // distinguish, not just bytes the rules name: with only named
  // bytes, `!.env.[![:alpha:]]*` followed by punctuation / space /
  // control re-ignores looked covered because no representative was a
  // digit, while `.env.1` stayed stageable; likewise a pool without
  // bytes at or above 0x80 would miss that neither byte of `é` is
  // `[:print:]`. So the pool is every byte except NUL (never in a file
  // name) and `/` (never in a variant name, and no class or wildcard
  // matches one), with letter, digit, punctuation and control
  // representatives always kept — e.g. `9` survives for `[!0-8]`, `1`
  // for `[!09]`, and a high byte for the ASCII categories' complement.
  const literalBytes = new Set<number>();
  const classTokens: Array<{ test: (byte: number) => boolean }> = [];
  for (const entry of relevant) {
    for (const token of entry.rule.tokens) {
      if (token.kind === 'literal') literalBytes.add(token.byte);
      else if (token.kind === 'class') classTokens.push(token);
    }
  }
  const distinguished = new Set([...literalBytes, ...templateBytes]);
  const categoryRepresentatives = [0x01, 0x61, 0x30, 0x21]; // control, a, 0, !
  const pool: number[] = [...categoryRepresentatives, ...templateBytes, ...literalBytes];
  for (let byte = 0x01; byte <= 0xff; byte++) pool.push(byte);
  const alphabet: number[] = [];
  const signatures = new Set<string>();
  for (const byte of pool) {
    if (byte === BYTE_SLASH || alphabet.includes(byte)) continue;
    const signature = `${distinguished.has(byte) ? byte : ''}#${classTokens
      .map((token) => (token.test(byte) ? '1' : '0'))
      .join('')}`;
    if (signatures.has(signature) && !categoryRepresentatives.includes(byte)) continue;
    signatures.add(signature);
    alphabet.push(byte);
  }

  interface State {
    subsets: Array<Set<number>>;
    template: string;
    hasSuffix: boolean;
  }
  let template = '';
  for (const byte of UTF8.encode('.env.')) template = templateStep(template, byte);
  const start: State = {
    subsets: relevant.map((entry) => entry.initial),
    template,
    hasSuffix: false,
  };
  const stateKey = (state: State): string =>
    `${state.subsets.map(subsetKey).join('|')}#${state.template}#${state.hasSuffix ? 1 : 0}`;
  const seen = new Set([stateKey(start)]);
  const queue = [start];
  let head = 0;
  let exposedIndex = Number.POSITIVE_INFINITY;
  let witness = false;
  // A crafted .gitignore could make the product explode; past this many
  // states, stop rather than hang the scan. Exhaustion proves nothing
  // either way, so it is reported as inconclusive — never as a witness:
  // deducting for a search that merely ran out of budget would fail
  // repositories whose variants are in fact covered. Real .gitignore
  // files stay orders below the cap.
  const MAX_STATES = 10_000;
  let inconclusive = false;
  while (head < queue.length) {
    const state = queue[head++] ?? start;
    if (state.hasSuffix && !ENV_TEMPLATE_SUFFIXES.includes(state.template)) {
      let lastMatch = -1;
      relevant.forEach((entry, index) => {
        if (state.subsets[index]?.has(entry.rule.tokens.length)) lastMatch = index;
      });
      if (lastMatch === -1 || relevant[lastMatch]?.rule.negate) {
        witness = true;
        if (lastMatch !== -1 && lastMatch < exposedIndex) exposedIndex = lastMatch;
        // Without a wildcard the finding is the missing coverage, not the
        // negation, so one witness settles it; with one, keep searching
        // for the earliest negation that exposes a variant.
        if (!hasWildcard) break;
      }
    }
    if (seen.size > MAX_STATES) {
      inconclusive = !witness;
      break;
    }
    for (const byte of alphabet) {
      const next: State = {
        subsets: relevant.map((entry, index) => {
          const subset = state.subsets[index] ?? new Set<number>();
          // The same rule subset recurs across product states; memoizing
          // its transitions keeps a near-cap search fast.
          const cacheKey = `${subsetKey(subset)}#${byte}`;
          let stepped = entry.transitions.get(cacheKey);
          if (!stepped) {
            stepped = globStep(entry.rule.tokens, subset, byte);
            entry.transitions.set(cacheKey, stepped);
          }
          return stepped;
        }),
        template: templateStep(state.template, byte),
        hasSuffix: true,
      };
      const key = stateKey(next);
      if (!seen.has(key)) {
        seen.add(key);
        queue.push(next);
      }
    }
  }
  // Name a negation only when a wildcard established coverage for it to
  // undo; otherwise the missing ".env.*" is the finding.
  return {
    covered: !witness,
    exposedBy:
      hasWildcard && exposedIndex !== Number.POSITIVE_INFINITY
        ? (relevant[exposedIndex]?.rule.label ?? null)
        : null,
    inconclusive,
  };
}

const LOCKFILES: Array<{ file: string; ecosystems: string[] }> = [
  { file: 'package-lock.json', ecosystems: ['node'] },
  { file: 'npm-shrinkwrap.json', ecosystems: ['node'] },
  { file: 'pnpm-lock.yaml', ecosystems: ['node'] },
  { file: 'yarn.lock', ecosystems: ['node'] },
  { file: 'bun.lockb', ecosystems: ['node'] },
  { file: 'bun.lock', ecosystems: ['node'] },
  { file: 'uv.lock', ecosystems: ['python'] },
  { file: 'poetry.lock', ecosystems: ['python'] },
  { file: 'pdm.lock', ecosystems: ['python'] },
  { file: 'pylock.toml', ecosystems: ['python'] },
  { file: 'Pipfile.lock', ecosystems: ['python'] },
  { file: 'requirements.txt', ecosystems: ['python'] },
  { file: 'go.sum', ecosystems: ['go'] },
  { file: 'Cargo.lock', ecosystems: ['rust'] },
  { file: 'composer.lock', ecosystems: ['php'] },
  { file: 'Gemfile.lock', ecosystems: ['ruby'] },
];

export const hygieneChecks: Check[] = [
  {
    id: 'HYG-01',
    dimension: 'hygiene',
    title: '.gitignore present',
    points: 2,
    remediation:
      'Add a .gitignore — agents commit what they see; make sure build output and local state are invisible.',
    run(ctx) {
      return ctx.has('.gitignore')
        ? { passed: true, evidence: '.gitignore found at repository root.' }
        : { passed: false, evidence: 'No .gitignore at repository root.' };
    },
  },
  {
    id: 'HYG-02',
    dimension: 'hygiene',
    title: '.gitignore covers environment files',
    points: 3,
    remediation: 'Add ".env" and ".env.*" to .gitignore so an agent can never stage credentials by accident.',
    run(ctx) {
      if (!ctx.has('.gitignore')) {
        return { passed: false, evidence: 'No .gitignore to inspect.' };
      }
      const rules = gitignoreRules(ctx);
      // The remediation asks for ".env" and ".env.*": covering only .env —
      // or .env plus named variants such as .env.local — leaves other
      // variants (.env.production) stageable, which HYG-03 treats as real
      // env files once they exist. Variant coverage therefore requires a
      // wildcard spanning the whole suffix, and a negation after it that
      // re-includes a real variant (unlike "!.env.example") fails the check.
      const coversEnv = isIgnored(rules, '.env');
      const variants = envVariantCoverage(rules);
      if (coversEnv && variants.covered) {
        return variants.inconclusive
          ? {
              passed: true,
              evidence:
                '.gitignore covers .env; its env-variant rules are too complex to verify fully, and no exposed variant was found.',
            }
          : { passed: true, evidence: '.gitignore covers .env and .env.* variants.' };
      }
      if (variants.exposedBy) {
        return {
          passed: false,
          evidence: `.gitignore re-includes env variant(s) via "${variants.exposedBy}", leaving them stageable; remove the negation or re-ignore them after it.`,
        };
      }
      if (coversEnv) {
        return {
          passed: false,
          evidence: '.gitignore covers .env but does not cover all .env.* variants; add ".env.*".',
        };
      }
      if (variants.covered) {
        return {
          passed: false,
          evidence: variants.inconclusive
            ? '.gitignore does not cover .env itself; add ".env" (its env-variant rules are too complex to verify fully).'
            : '.gitignore covers .env.* variants but not .env itself; add ".env".',
        };
      }
      return { passed: false, evidence: '.gitignore has no .env pattern.' };
    },
  },
  {
    id: 'HYG-03',
    dimension: 'hygiene',
    title: 'No unprotected .env files in the tree',
    points: 4,
    remediation:
      "Remove committed .env files (keep only .env.example) or at minimum ensure .gitignore excludes them — env files in an agent's working tree leak into context and commits.",
    run(ctx) {
      const envFiles = ctx.files.filter((f) => ENV_FILE_RE.test(f) && !ENV_TEMPLATE_RE.test(f));
      if (envFiles.length === 0) {
        return {
          passed: true,
          evidence: 'No real .env files in the tree (templates like .env.example are fine).',
        };
      }
      // .gitignore only affects untracked files, so a committed env file is exposed whatever it says.
      const tracked = envFiles.filter((f) => ctx.isTracked?.(f) === true);
      if (tracked.length > 0) {
        return {
          passed: false,
          evidence: `Env file(s) tracked by git: ${tracked.slice(0, 3).join(', ')}. .gitignore does not untrack committed files; run git rm --cached.`,
        };
      }
      // undefined means a repository whose index couldn't be read, so a .gitignore match proves nothing.
      // A context without isTracked() can't see git at all and is judged on .gitignore alone.
      const unknown = ctx.isTracked ? envFiles.filter((f) => ctx.isTracked?.(f) === undefined) : [];
      if (unknown.length > 0) {
        return {
          passed: false,
          evidence: `Could not read the git index to tell whether git tracks env file(s): ${unknown.slice(0, 3).join(', ')}. Check with git ls-files.`,
        };
      }
      const rules = gitignoreRules(ctx);
      const unignored = envFiles.filter((f) => !isIgnored(rules, f));
      return unignored.length === 0
        ? { passed: true, evidence: `${envFiles.length} .env file(s) present but covered by .gitignore.` }
        : { passed: false, evidence: `Unignored env file(s): ${unignored.slice(0, 3).join(', ')}.` };
    },
  },
  {
    id: 'HYG-04',
    dimension: 'hygiene',
    title: 'MCP configuration free of credentials',
    points: 4,
    remediation:
      'Never inline API keys in MCP config (.cursor/mcp.json, .mcp.json, .agents/mcp_config.json, .continue/mcpServers/, .vscode/mcp.json, opencode.json, .codex/config.toml, .gemini/settings.json, .kiro/settings/mcp.json, .grok/config.toml, .junie/mcp/mcp.json, kilo.jsonc, or Devin MCP config) — use environment interpolation and document required variables in .env.example.',
    run(ctx) {
      const mcpFiles = mcpConfigPaths(ctx);
      if (mcpFiles.length === 0) {
        return { passed: true, evidence: 'No MCP config in repository (nothing to leak).' };
      }
      for (const file of mcpFiles) {
        const content = ctx.read(file) ?? '';
        const secret = findSecret(content);
        if (secret) {
          return { passed: false, evidence: `${file} contains what looks like a ${secret}.` };
        }
      }
      return { passed: true, evidence: `${mcpFiles.join(', ')}: no credential signatures found.` };
    },
  },
  {
    id: 'HYG-05',
    dimension: 'hygiene',
    title: 'License present',
    points: 2,
    remediation: 'Add a LICENSE file — required for open-source distribution and plugin marketplaces.',
    run(ctx) {
      const license = ctx.matching(LICENSE_FILE_RE)[0];
      if (license) return { passed: true, evidence: `Found ${license}.` };
      const declared = closedSourceLicenseEvidence(ctx);
      if (declared) return { passed: false, applicable: false, evidence: declared };
      return { passed: false, evidence: 'No LICENSE file at repository root.' };
    },
  },
  {
    id: 'HYG-06',
    dimension: 'hygiene',
    title: 'No credential signatures in harness files',
    points: 2,
    remediation:
      'Remove any API keys or tokens from AGENTS.md, rules, and hooks configuration — harness files are loaded into model context on every session.',
    run(ctx) {
      const harnessFiles = collectHarnessTextFiles(ctx);
      for (const file of harnessFiles) {
        const secret = findSecret(ctx.read(file) ?? '');
        if (secret) {
          return { passed: false, evidence: `${file} contains what looks like a ${secret}.` };
        }
      }
      return {
        passed: true,
        evidence:
          harnessFiles.length > 0
            ? `Scanned ${harnessFiles.length} harness file(s); no credential signatures.`
            : 'No harness files present to scan.',
      };
    },
  },
  {
    id: 'HYG-07',
    dimension: 'hygiene',
    title: 'Dependency lockfile committed',
    points: 3,
    remediation:
      "Commit the lockfile (package-lock.json, uv.lock, Cargo.lock…) — reproducible installs mean the agent's sensors run against the same dependencies everywhere.",
    run(ctx) {
      const ecosystems = detectEcosystems(ctx);
      const lockable = LOCKFILES.filter((l) =>
        l.ecosystems.some((e) => (ecosystems as string[]).includes(e)),
      );
      if (lockable.length === 0) {
        return {
          passed: true,
          evidence:
            ecosystems.length === 0
              ? 'No dependency manifest detected (nothing to lock).'
              : `No lockfile convention applies to: ${ecosystems.join(', ')}.`,
        };
      }
      const found = lockable.find((l) => ctx.has(l.file));
      return found
        ? { passed: true, evidence: `Found ${found.file}.` }
        : {
            passed: false,
            evidence: `Manifest present but no lockfile (expected one of: ${[...new Set(lockable.map((l) => l.file))].join(', ')}).`,
          };
    },
  },
  {
    id: 'HYG-08',
    dimension: 'hygiene',
    title: 'MCP config uses env interpolation for credentials',
    points: 3,
    remediation:
      'Reference credential-shaped values in MCP config via ${ENV_VAR} interpolation instead of literals — this rewards deliberate, safe tool-access configuration.',
    run(ctx) {
      const mcpFiles = mcpConfigPaths(ctx);
      if (mcpFiles.length === 0) {
        return {
          passed: false,
          applicable: false,
          evidence: 'No MCP config is in use; HYG-08 does not apply.',
        };
      }
      for (const file of mcpFiles) {
        const content = ctx.read(file) ?? '';
        if (findSecret(content)) {
          return { passed: false, evidence: `${file} contains a literal credential signature (see HYG-04).` };
        }
        const parsed = safeJsonParse(content);
        let credentialValues: string[];
        if (parsed !== undefined) {
          const config = withoutVsCodeInputs(file, parsed);
          credentialValues = [
            ...credentialShapedValues(config),
            ...allStringValues(config).flatMap(urlCredentialValues),
          ];
        } else if (/\.(?:ya?ml|toml)$/i.test(file)) {
          credentialValues = [
            ...credentialValuesFromKeyValueConfig(content),
            ...urlCredentialValues(content),
          ];
        } else if (/\.jsonc$/i.test(file)) {
          credentialValues = [
            ...credentialValuesFromKeyValueConfig(content),
            ...urlCredentialValues(content),
          ];
        } else {
          return { passed: false, evidence: `${file} is not valid JSON.` };
        }
        const uninterpolated = credentialValues.filter(
          (v) => !isSecretReference(v) && !isPlaceholderCredential(v),
        );
        if (uninterpolated.length > 0) {
          return {
            passed: false,
            evidence: `${file} has credential-shaped field(s) not using \${VAR} interpolation.`,
          };
        }
      }
      return {
        passed: true,
        evidence: `${mcpFiles.join(', ')}: valid, and any credential-shaped fields use \${VAR} interpolation.`,
      };
    },
  },
];
