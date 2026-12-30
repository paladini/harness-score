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
  re: RegExp;
  negate: boolean;
  dirOnly: boolean;
  /** Patterns with a slash match from the root; others match a name at any depth. */
  anchored: boolean;
}

function globToRegExp(glob: string): RegExp {
  let src = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob.charAt(i);
    if (glob.startsWith('**/', i)) {
      src += '(?:.*/)?';
      i += 2;
    } else if (glob.startsWith('**', i)) {
      src += '.*';
      i += 1;
    } else if (c === '*') src += '[^/]*';
    else if (c === '?') src += '[^/]';
    else src += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${src}$`);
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
    if (line !== '') rules.push({ re: globToRegExp(line), negate, dirOnly, anchored });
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
      if (rule.re.test(rule.anchored ? subpath : (parts[i - 1] ?? ''))) ignored = !rule.negate;
    }
    if (ignored) return true;
  }
  return false;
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
      return isIgnored(gitignoreRules(ctx), '.env')
        ? { passed: true, evidence: '.gitignore contains a .env pattern.' }
        : { passed: false, evidence: '.gitignore has no .env pattern.' };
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
