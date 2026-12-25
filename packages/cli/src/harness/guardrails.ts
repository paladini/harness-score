import * as path from 'node:path';
import type { ScanContext } from '../types.js';
import { compareLexically, safeJsonParse } from '../util.js';
import { CODEX_RULES_PATH } from './registry.js';

/**
 * A declarative guardrail: a committed permission or sandbox rule that a tool
 * enforces without running any repository code. HKS-03 accepts one as a gate,
 * the same as a gate hook.
 */
export interface DeclarativeGuardrail {
  /** Repository-relative file that declares the rule. */
  source: string;
  /** Short description of what was found, for check evidence. */
  detail: string;
}

interface GuardrailSpec {
  pathRegex: RegExp;
  /** Tool-native directory that may itself be used as the scan root (see #46). */
  nativeRoot?: string;
  detect(content: string): string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyStrings(value: unknown): number {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v.trim() !== '').length : 0;
}

/** Remove // and block comments and trailing commas outside strings (the JSONC subset OpenCode accepts). */
export function stripJsonc(content: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i]!;
    if (inString) {
      out += ch;
      if (ch === '\\') {
        out += content[i + 1] ?? '';
        i += 1;
      } else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === '/' && content[i + 1] === '/') {
      while (i < content.length && content[i] !== '\n') i += 1;
      out += '\n';
    } else if (ch === '/' && content[i + 1] === '*') {
      const end = content.indexOf('*/', i + 2);
      i = end === -1 ? content.length : end + 1;
    } else out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

/** Claude Code: `permissions.deny` / `permissions.ask` rules, or `sandbox.enabled: true`. */
function detectClaude(content: string): string | null {
  const parsed = safeJsonParse(content);
  if (!isRecord(parsed)) return null;
  const found: string[] = [];
  if (isRecord(parsed.permissions)) {
    const deny = nonEmptyStrings(parsed.permissions.deny);
    const ask = nonEmptyStrings(parsed.permissions.ask);
    if (deny > 0) found.push(`${deny} permissions.deny rule(s)`);
    if (ask > 0) found.push(`${ask} permissions.ask rule(s)`);
  }
  if (isRecord(parsed.sandbox) && parsed.sandbox.enabled === true) found.push('sandbox.enabled');
  return found.length > 0 ? found.join(', ') : null;
}

/** Drop a `#` comment that is outside a string literal (Starlark). */
function stripStarlarkComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#') return line.slice(0, i);
  }
  return line;
}

/** Codex: a `prefix_rule(...)` whose decision is `forbidden` or `prompt`. */
function detectCodexRules(content: string): string | null {
  const code = content.split(/\r?\n/).map(stripStarlarkComment).join('\n');
  const decisions = [...code.matchAll(/\bdecision\s*=\s*["'](forbidden|prompt)["']/g)].map((m) => m[1]!);
  if (decisions.length === 0 || !/\bprefix_rule\s*\(/.test(code)) return null;
  return `${decisions.length} prefix_rule decision(s): ${[...new Set(decisions)].sort().join(', ')}`;
}

function containsAskOrDeny(value: unknown): boolean {
  if (value === 'ask' || value === 'deny') return true;
  if (isRecord(value)) return Object.values(value).some(containsAskOrDeny);
  return false;
}

function opencodeRuleCount(value: unknown): number {
  // V2: ordered array of { action, resource, effect }. V1: `permission` object of allow/ask/deny values.
  if (Array.isArray(value)) {
    return value.filter((rule) => isRecord(rule) && (rule.effect === 'ask' || rule.effect === 'deny')).length;
  }
  return containsAskOrDeny(value) ? 1 : 0;
}

/** OpenCode: `permissions` (V2) or `permission` (V1) with an ask or deny effect, globally or per agent. */
function detectOpencode(content: string): string | null {
  const parsed = safeJsonParse(stripJsonc(content));
  if (!isRecord(parsed)) return null;
  const scopes: unknown[] = [parsed];
  if (isRecord(parsed.agents)) scopes.push(...Object.values(parsed.agents));
  if (isRecord(parsed.agent)) scopes.push(...Object.values(parsed.agent));
  let rules = 0;
  for (const scope of scopes) {
    if (!isRecord(scope)) continue;
    rules += opencodeRuleCount(scope.permissions) + opencodeRuleCount(scope.permission);
  }
  return rules > 0 ? 'ask/deny permission rule(s)' : null;
}

/** Kiro: project sandbox turned on in `.kiro/settings/sandbox.json`. */
function detectKiroSandbox(content: string): string | null {
  const parsed = safeJsonParse(content);
  return isRecord(parsed) && parsed.enabled === true ? 'sandbox enabled' : null;
}

/**
 * Committed, project-scope files only. Files a tool keeps outside the
 * repository (Kiro permissions.yaml, user-level Grok Build rules) can't be
 * shared through version control and are not read here.
 */
const GUARDRAIL_SPECS: GuardrailSpec[] = [
  { pathRegex: /(^|\/)\.claude\/settings\.json$/, nativeRoot: '.claude', detect: detectClaude },
  { pathRegex: CODEX_RULES_PATH, nativeRoot: '.codex', detect: detectCodexRules },
  { pathRegex: /(^|\/)opencode\.jsonc?$/, detect: detectOpencode },
  {
    pathRegex: /(^|\/)\.kiro\/settings\/sandbox\.json$/,
    nativeRoot: '.kiro',
    detect: detectKiroSandbox,
  },
];

function depth(file: string): number {
  return file.split('/').length;
}

/**
 * Files matching a spec, including the physical paths seen when the
 * tool-native directory itself is the scan root (e.g. scanning `.claude/`
 * directly, where the config is just `settings.json`) — the same
 * canonicalization `matchPathSpec` applies to PATH_SPECS.
 */
function guardrailFiles(ctx: ScanContext, spec: GuardrailSpec): string[] {
  const files = new Set(ctx.matching(spec.pathRegex));
  if (spec.nativeRoot && path.basename(ctx.root) === spec.nativeRoot) {
    for (const file of ctx.files) {
      if (spec.pathRegex.test(`${spec.nativeRoot}/${file}`)) files.add(file);
    }
  }
  return [...files];
}

/** Every committed declarative guardrail, shallowest file first. */
export function findDeclarativeGuardrails(ctx: ScanContext): DeclarativeGuardrail[] {
  const found: DeclarativeGuardrail[] = [];
  for (const spec of GUARDRAIL_SPECS) {
    for (const file of guardrailFiles(ctx, spec)) {
      const content = ctx.read(file);
      if (content === null) continue;
      const detail = spec.detect(content);
      if (detail) found.push({ source: file, detail });
    }
  }
  return found.sort((a, b) => depth(a.source) - depth(b.source) || compareLexically(a.source, b.source));
}
