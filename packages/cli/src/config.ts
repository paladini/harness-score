import * as fs from 'node:fs';
import * as path from 'node:path';
import { ALL_CHECKS } from './checks/index.js';
import type { ModelId } from './model2.js';
import { type LoadedPolicy, loadPolicyFile, parseWaivers, todayUtc, type Waiver } from './policy.js';

/** Snapshot used to decide whether a maturity gate passes. */
export type GateMode = 'maturity' | 'effective';
/** Additional machine-level scope to include in the effective snapshot. */
export type ScopeFlag = 'user' | 'system';

/**
 * A check's scoring severity, borrowing ESLint's own vocabulary. 'error' is
 * the default. 'off' removes the check from the score. 'warn' scores the check
 * exactly like 'error' (so score and level stay comparable between
 * repositories) and only labels it advisory in reports, SARIF and Code Quality.
 */
export type Severity = 'off' | 'warn' | 'error';

/** Named additional filesystem root to include in the effective snapshot. */
export interface ExtraRootEntry {
  id: string;
  path: string;
}

/** Options controlling filesystem discovery. */
export interface ScanConfig {
  /** Exact repo-relative paths made visible inside otherwise skipped directories. */
  includePaths: string[];
  /** Exact repo-relative files or directories hidden from every check (for example test fixtures). */
  exclude?: string[];
}

/** Parsed team configuration for a scan. */
export interface HarnessScoreConfig {
  scan?: ScanConfig;
  scopes: {
    user: boolean;
    system: boolean;
  };
  extraRoots: ExtraRootEntry[];
  gate: GateMode;
  /** Named, maintainer-curated presets to apply, in order (see PRESET_REGISTRY). */
  extends: string[];
  /** Per-check-ID severity override, applied after every preset in `extends`. */
  rules: Record<string, Severity>;
  /** When true, a level below `--min-level` is reported but does not fail the run. */
  reportOnly?: boolean;
  /** Justified, time-boxed exceptions. They never change the score (see policy.ts). */
  waivers: Waiver[];
  /** Path of a local shared policy file, relative to the directory of this config file. */
  policy?: string;
  /** Directory of the file this was read from; set by loadConfigFile. */
  configDir?: string;
  /** Scoring model; absent means model 1. */
  model?: ModelId;
}

/** Configuration after defaults and command-line overrides have been applied. */
export interface ResolvedScanConfig {
  scan?: ScanConfig;
  scopes: {
    user: boolean;
    system: boolean;
  };
  extraRoots: ExtraRootEntry[];
  gate: GateMode;
  /** Scopes included in the effective score (repo is always first). */
  effectiveScopes: Array<'repo' | 'user' | 'system' | string>;
  extends: string[];
  rules: Record<string, Severity>;
  /** The configuration in use declares `reportOnly: true`. */
  reportOnly?: boolean;
  /** Scoring model in use; absent means model 1. */
  model?: ModelId;
  /** The caller enforces `--min-level` even when the configuration declares `reportOnly`. */
  enforceMinLevel?: boolean;
  waivers?: Waiver[];
  policy?: LoadedPolicy;
  /** Date (YYYY-MM-DD, UTC) that waiver expiry is judged against. */
  asOf?: string;
}

/** Default configuration when the repository supplies no overrides. */
export const DEFAULT_CONFIG: HarnessScoreConfig = {
  scan: { includePaths: [] },
  scopes: { user: false, system: false },
  extraRoots: [],
  gate: 'maturity',
  extends: [],
  rules: {},
  waivers: [],
};

/** Name of the repository configuration file. */
export const CONFIG_FILENAME = '.harness-score.json';

/**
 * Built-in, maintainer-curated presets — the ESLint-flavored alternative to
 * free-form per-repo waivers. Each preset is a named, versioned, PR-reviewed
 * bundle of severity overrides (see CONTRIBUTING.md "Proposing a preset").
 * `no-hooks` is derived from ALL_CHECKS rather than hardcoded IDs so it never
 * drifts if the hooks dimension gains a check.
 */
export const PRESET_REGISTRY: Record<string, Record<string, Severity>> = {
  'no-hooks': Object.fromEntries(
    ALL_CHECKS.filter((c) => c.dimension === 'hooks').map((c) => [c.id, 'off' as const]),
  ),
};

const ALLOWED_TOP_KEYS = new Set([
  'scan',
  'scopes',
  'extraRoots',
  'gate',
  'extends',
  'rules',
  'reportOnly',
  'waivers',
  'policy',
  'model',
]);
const ALLOWED_SCOPE_KEYS = new Set(['user', 'system']);
const ALLOWED_SCAN_KEYS = new Set(['includePaths', 'exclude']);
const VALID_SEVERITIES = new Set(['off', 'warn', 'error']);
const CHECK_IDS = new Set(ALL_CHECKS.map((c) => c.id));

/**
 * Checks that detect actively leaked/exposed credentials — never eligible for
 * "off", from either a local `rules` override or a preset, regardless of how
 * the exclusion is justified. This is the one thing "customizable, but still
 * serious" can't bend on: nothing in this config format may silence an actual
 * secret-leak detector, only disclosure-and-review protects everything else.
 */
export const PROTECTED_CHECKS: Set<string> = new Set(['HYG-03', 'HYG-04', 'HYG-06']);

/** Optional command-line overrides applied when resolving configuration. */
export interface CliConfigOverrides {
  /** Scoring model from `--model`; wins over the configuration file. */
  model?: ModelId | null;
  configPath?: string | null;
  /** When set, replaces config-file scope toggles. */
  scopeFlags?: ScopeFlag[] | null;
  gate?: GateMode | null;
  /** Enforce the minimum level even when the configuration declares `reportOnly`. */
  enforceMinLevel?: boolean;
  /** Shared policy file given on the command line; replaces the config file's `policy`. */
  policyPath?: string | null;
  /** Date (YYYY-MM-DD, UTC) for waiver expiry; defaults to today. */
  asOf?: string | null;
}

function configError(message: string): never {
  throw new Error(`harness-score config: ${message}`);
}

function parseGate(value: unknown, source: string): GateMode {
  if (value === 'maturity' || value === 'effective') return value;
  configError(`${source}: gate must be "maturity" or "effective"`);
}

function parseModel(value: unknown, source: string): ModelId {
  if (value === 1 || value === 2) return value;
  configError(`${source}: model must be 1 or 2`);
}

function parseReportOnly(value: unknown, source: string): boolean {
  if (typeof value !== 'boolean') configError(`${source}: reportOnly must be a boolean`);
  return value;
}

function parseScopes(value: unknown, source: string): HarnessScoreConfig['scopes'] {
  if (value === undefined) return { ...DEFAULT_CONFIG.scopes };
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    configError(`${source}: scopes must be an object`);
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_SCOPE_KEYS.has(key)) {
      configError(`${source}: unknown scopes key "${key}"`);
    }
  }
  const user = obj.user;
  const system = obj.system;
  if (user !== undefined && typeof user !== 'boolean') {
    configError(`${source}: scopes.user must be a boolean`);
  }
  if (system !== undefined && typeof system !== 'boolean') {
    configError(`${source}: scopes.system must be a boolean`);
  }
  return {
    user: user === true,
    system: system === true,
  };
}

function parseScan(value: unknown, source: string): ScanConfig {
  if (value === undefined) return { includePaths: [] };
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    configError(`${source}: scan must be an object`);
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_SCAN_KEYS.has(key)) configError(`${source}: unknown scan key "${key}"`);
  }
  const includePaths = parsePathList(obj.includePaths, `${source}.scan.includePaths`);
  const exclude = parsePathList(obj.exclude, `${source}.scan.exclude`);
  for (const entry of exclude) {
    if (includePaths.includes(entry)) {
      configError(`${source}.scan: "${entry}" is in both includePaths and exclude`);
    }
  }
  return { includePaths, ...(exclude.length > 0 && { exclude }) };
}

/** Validate a list of exact repo-relative paths: no globs, no absolute paths, no `..`, no `.git`. Sorted and de-duplicated. */
function parsePathList(paths: unknown, source: string): string[] {
  if (paths === undefined) return [];
  if (!Array.isArray(paths)) configError(`${source} must be an array`);
  const normalized = new Set<string>();
  paths.forEach((entry, index) => {
    const label = `${source}[${index}]`;
    if (typeof entry !== 'string' || entry.trim() === '') {
      configError(`${label}: must be a non-empty relative path`);
    }
    if (
      entry.startsWith('/') ||
      /^[A-Za-z]:/.test(entry) ||
      entry.includes('\\') ||
      ['*', '?', '{', '}', '[', ']'].some((character) => entry.includes(character))
    ) {
      configError(`${label}: must be an exact repo-relative path using forward slashes`);
    }
    const segments = entry.split('/');
    if (
      segments.some((segment) => segment === '' || segment === '.' || segment === '..' || segment === '.git')
    ) {
      configError(`${label}: empty, ".", "..", and ".git" path segments are not allowed`);
    }
    normalized.add(segments.join('/'));
  });
  return [...normalized].sort();
}

function parseExtraRoots(value: unknown, source: string): ExtraRootEntry[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) configError(`${source}: extraRoots must be an array`);
  return value.map((entry, index) => {
    const label = `${source}.extraRoots[${index}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      configError(`${label}: must be an object`);
    }
    const obj = entry as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (key !== 'id' && key !== 'path') {
        configError(`${label}: unknown key "${key}"`);
      }
    }
    if (typeof obj.id !== 'string' || obj.id.trim() === '') {
      configError(`${label}: id must be a non-empty string`);
    }
    if (typeof obj.path !== 'string' || obj.path.trim() === '') {
      configError(`${label}: path must be a non-empty string`);
    }
    return { id: obj.id.trim(), path: obj.path.trim() };
  });
}

function parseExtends(value: unknown, source: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) configError(`${source}: extends must be an array`);
  return value.map((entry, index) => {
    const label = `${source}.extends[${index}]`;
    if (typeof entry !== 'string' || entry.trim() === '') {
      configError(`${label}: must be a non-empty string`);
    }
    if (!Object.hasOwn(PRESET_REGISTRY, entry)) {
      configError(
        `${label}: unknown preset "${entry}" (known presets: ${Object.keys(PRESET_REGISTRY).join(', ') || 'none'})`,
      );
    }
    return entry;
  });
}

function parseSeverityValue(value: unknown, source: string, checkId: string): Severity {
  if (typeof value !== 'string' || !VALID_SEVERITIES.has(value)) {
    configError(`${source}.rules["${checkId}"]: severity must be "off", "warn" or "error"`);
  }
  return value as Severity;
}

function parseRules(value: unknown, source: string): Record<string, Severity> {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    configError(`${source}: rules must be an object`);
  }
  const obj = value as Record<string, unknown>;
  const rules: Record<string, Severity> = {};
  for (const [checkId, severity] of Object.entries(obj)) {
    if (!CHECK_IDS.has(checkId)) {
      configError(`${source}.rules: unknown check ID "${checkId}"`);
    }
    const parsed = parseSeverityValue(severity, source, checkId);
    if (parsed === 'off' && PROTECTED_CHECKS.has(checkId)) {
      configError(
        `${source}.rules["${checkId}"]: this check detects leaked/exposed credentials and can never be set to "off"`,
      );
    }
    rules[checkId] = parsed;
  }
  return rules;
}

function parsePolicyPath(value: unknown, source: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    configError(`${source}: policy must be a path to a local JSON file`);
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    configError(`${source}: policy must be a local file path; harness-score never fetches from the network`);
  }
  return value;
}

/** Parse and validate a config object (strict — unknown keys are rejected). */
export function parseConfigObject(raw: unknown, source: string): HarnessScoreConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    configError(`${source}: must be a JSON object`);
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      configError(`${source}: unknown key "${key}"`);
    }
  }
  return {
    scan: parseScan(obj.scan, source),
    scopes: parseScopes(obj.scopes, source),
    extraRoots: parseExtraRoots(obj.extraRoots, source),
    gate: obj.gate === undefined ? 'maturity' : parseGate(obj.gate, source),
    extends: parseExtends(obj.extends, source),
    rules: parseRules(obj.rules, source),
    ...(obj.reportOnly !== undefined && { reportOnly: parseReportOnly(obj.reportOnly, source) }),
    ...(obj.model !== undefined && { model: parseModel(obj.model, source) }),
    waivers: parseWaivers(obj.waivers, source, PROTECTED_CHECKS),
    ...(obj.policy !== undefined && { policy: parsePolicyPath(obj.policy, source) }),
  };
}

/** Effective check severity and its source. */
export interface ResolvedSeverity {
  severity: Severity;
  source: 'default' | string;
}

/**
 * Resolves the final severity for every check: default 'error' → each preset
 * in `extends`, applied in array order → `rules` local overrides, applied
 * last (highest precedence). Map insertion order follows ALL_CHECKS order and
 * is never disturbed by later overwrites, keeping output deterministic.
 */
export function resolveSeverities(cfg: {
  extends: string[];
  rules: Record<string, Severity>;
}): Map<string, ResolvedSeverity> {
  const resolved = new Map<string, ResolvedSeverity>();
  for (const check of ALL_CHECKS) {
    resolved.set(check.id, { severity: 'error', source: 'default' });
  }
  for (const presetName of cfg.extends) {
    const preset = PRESET_REGISTRY[presetName];
    if (!preset) continue;
    for (const [checkId, severity] of Object.entries(preset)) {
      resolved.set(checkId, { severity, source: `extends:${presetName}` });
    }
  }
  for (const [checkId, severity] of Object.entries(cfg.rules)) {
    resolved.set(checkId, { severity, source: 'rules' });
  }
  return resolved;
}

/** Read and validate a JSON configuration file; throws on invalid input. */
export function loadConfigFile(configPath: string): HarnessScoreConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (error) {
    configError(`could not read/parse ${configPath}: ${String(error)}`);
  }
  return { ...parseConfigObject(raw, configPath), configDir: path.dirname(path.resolve(configPath)) };
}

/** Load the repository's configuration file, or return null if it does not exist. */
export function discoverConfig(repoRoot: string): HarnessScoreConfig | null {
  const configPath = path.join(repoRoot, CONFIG_FILENAME);
  if (!fs.existsSync(configPath)) return null;
  return loadConfigFile(configPath);
}

/** Parse a comma-separated list of user and system scopes, rejecting unknown values. */
export function parseScopeFlagList(value: string): ScopeFlag[] {
  const parts = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const flags: ScopeFlag[] = [];
  for (const part of parts) {
    if (part !== 'user' && part !== 'system') {
      configError(`--scope: unknown scope "${part}" (allowed: user, system)`);
    }
    if (!flags.includes(part)) flags.push(part);
  }
  return flags;
}

/** Merge defaults → config file → CLI overrides. */
export function resolveScanConfig(repoRoot: string, overrides: CliConfigOverrides = {}): ResolvedScanConfig {
  let base: HarnessScoreConfig = {
    ...DEFAULT_CONFIG,
    scan: { ...DEFAULT_CONFIG.scan!, includePaths: [...DEFAULT_CONFIG.scan!.includePaths] },
    scopes: { ...DEFAULT_CONFIG.scopes },
    extraRoots: [],
    extends: [],
    rules: {},
    waivers: [],
  };

  const explicitConfigPath = overrides.configPath;
  if (explicitConfigPath) {
    base = loadConfigFile(path.resolve(explicitConfigPath));
  } else {
    const discovered = discoverConfig(repoRoot);
    if (discovered) base = discovered;
  }

  let user = base.scopes.user;
  let system = base.scopes.system;
  if (overrides.scopeFlags !== undefined && overrides.scopeFlags !== null) {
    user = overrides.scopeFlags.includes('user');
    system = overrides.scopeFlags.includes('system');
  }

  const gate = overrides.gate ?? base.gate;

  const effectiveScopes: ResolvedScanConfig['effectiveScopes'] = ['repo'];
  if (user) effectiveScopes.push('user');
  if (system) effectiveScopes.push('system');
  for (const extra of base.extraRoots) {
    if (!effectiveScopes.includes(extra.id)) effectiveScopes.push(extra.id);
  }

  const model = overrides.model ?? base.model;
  let policy: LoadedPolicy | undefined;
  if (overrides.policyPath) {
    policy = loadPolicyFile(path.resolve(overrides.policyPath), overrides.policyPath, {
      protectedChecks: PROTECTED_CHECKS,
    });
  } else if (base.policy !== undefined) {
    // A config found inside the scanned repository is untrusted input: its policy path must stay inside that
    // repository. A config the caller named with --config is as trusted as --policy itself.
    policy = loadPolicyFile(path.resolve(base.configDir ?? repoRoot, base.policy), base.policy, {
      ...(!explicitConfigPath && { insideRoot: repoRoot }),
      protectedChecks: PROTECTED_CHECKS,
    });
  }
  const asOf = overrides.asOf ?? todayUtc();

  return {
    ...(model === 2 && { model }),
    scan: base.scan,
    scopes: { user, system },
    extraRoots: base.extraRoots,
    gate,
    effectiveScopes,
    extends: base.extends,
    rules: base.rules,
    reportOnly: base.reportOnly === true,
    enforceMinLevel: overrides.enforceMinLevel === true,
    waivers: base.waivers,
    ...(policy && { policy }),
    asOf,
  };
}
