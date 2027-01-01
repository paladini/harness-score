import * as fs from 'node:fs';
import * as path from 'node:path';
import { ALL_CHECKS } from './checks/index.js';
import type { CheckResult, Report } from './types.js';

/**
 * Company policy and waivers.
 *
 * Design rules that keep the score trustworthy:
 * - A waiver never changes a check's result, severity, points, score or level.
 *   It only changes the policy verdict, and it is printed in every report.
 * - The only clock read is the `asOf` date, which callers pass in (default: today, UTC).
 *   The same report with the same `asOf` is byte-identical.
 * - A policy is a local JSON file. Nothing is fetched and no code from a scanned repo runs.
 */

/** A justified, time-boxed exception for one failing check. */
export interface Waiver {
  check: string;
  reason: string;
  owner: string;
  /** Last day (YYYY-MM-DD, UTC, inclusive) on which the waiver is honored. */
  expires: string;
}

/** A shared set of requirements that many repositories can reuse. */
export interface Policy {
  name?: string;
  /** Check IDs that must pass (or be actively waived) in every repository. */
  require: string[];
  /** Level the gated snapshot must reach. Waivers never count towards it. */
  minLevel?: number;
  /** Longest waiver, in days from `asOf`; longer waivers are rejected. */
  maxWaiverDays?: number;
  /** Check IDs that can never be waived. */
  noWaiver: string[];
  /** When false, waivers in a repository's own config do not count; only `approvedWaivers` do. Default true. */
  allowRepoWaivers: boolean;
  /** When true, a repository that sets `scan.exclude` violates the policy. */
  noExclude: boolean;
  /** Waivers granted by the policy itself, for every repository that uses it. */
  approvedWaivers: Waiver[];
}

export type WaiverStatus = 'active' | 'expired' | 'unused' | 'rejected';

export interface WaiverEntry extends Waiver {
  /** Who granted it: the scanned repository's config, or the shared policy. */
  source: 'repo' | 'policy';
  status: WaiverStatus;
  /** Why the waiver is not active, or what it is currently excusing. */
  note: string;
}

export type PolicyViolationKind =
  | 'required-failing'
  | 'required-off'
  | 'required-excluded'
  | 'exclude-forbidden'
  | 'below-min-level'
  | 'waiver-rejected';

export interface PolicyViolation {
  /** Stable, e.g. `required-failing:HKS-01`; `below-min-level` has no check. */
  id: string;
  kind: PolicyViolationKind;
  /** Always `error`: a violation fails the run. */
  severity: 'error';
  check?: string;
  message: string;
  /** Paste-ready instruction that clears the violation. */
  fix: string;
  docsUrl: string;
}

export const POLICY_DOCS_URL =
  'https://paladini.github.io/harness-score/guide/measure-and-improve#policies-and-waivers';

function violation(kind: PolicyViolationKind, message: string, fix: string, check?: string): PolicyViolation {
  return {
    id: check ? `${kind}:${check}` : kind,
    kind,
    severity: 'error',
    ...(check !== undefined && { check }),
    message,
    fix,
    docsUrl: POLICY_DOCS_URL,
  };
}

/** Policy outcome in a report; present only when a policy or a waiver is configured. */
export interface PolicyReport {
  name?: string;
  /** Where the policy came from, exactly as it was given; absent when only waivers are set. */
  source?: string;
  /** The date every expiry was judged against. */
  asOf: string;
  required: string[];
  minLevel?: number;
  maxWaiverDays?: number;
  waivers: WaiverEntry[];
  violations: PolicyViolation[];
  passed: boolean;
}

export interface LoadedPolicy extends Policy {
  source: string;
}

const CHECK_IDS = new Set(ALL_CHECKS.map((c) => c.id));
const POLICY_KEYS = new Set([
  'name',
  'require',
  'minLevel',
  'maxWaiverDays',
  'noWaiver',
  'allowRepoWaivers',
  'approvedWaivers',
  'noExclude',
]);
const WAIVER_KEYS = new Set(['check', 'reason', 'owner', 'expires']);
const MAX_TEXT = 500;
const DAY_MS = 86_400_000;

function policyError(message: string): never {
  throw new Error(`harness-score config: ${message}`);
}

/** Today's date in UTC as YYYY-MM-DD. */
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value;
}

function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

function parseCheckList(value: unknown, source: string, key: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) policyError(`${source}: ${key} must be an array of check IDs`);
  const ids = new Set<string>();
  value.forEach((id, index) => {
    if (typeof id !== 'string' || !CHECK_IDS.has(id)) {
      policyError(`${source}.${key}[${index}]: unknown check ID ${JSON.stringify(id)}`);
    }
    ids.add(id);
  });
  return [...ids].sort();
}

/** Parse the `waivers` array of `.harness-score.json`. Strict: every waiver needs a reason, owner and expiry. */
export function parseWaivers(value: unknown, source: string, protectedChecks: ReadonlySet<string>): Waiver[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) policyError(`${source}: waivers must be an array`);
  const seen = new Set<string>();
  return value.map((entry, index) => {
    const label = `${source}.waivers[${index}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      policyError(`${label}: must be an object`);
    const obj = entry as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (!WAIVER_KEYS.has(key)) policyError(`${label}: unknown key "${key}"`);
    }
    const check = obj.check;
    if (typeof check !== 'string' || !CHECK_IDS.has(check)) {
      policyError(`${label}: check must be a known check ID`);
    }
    if (protectedChecks.has(check)) {
      policyError(`${label}: ${check} detects leaked credentials and can never be waived`);
    }
    if (seen.has(check)) policyError(`${label}: ${check} is already waived above`);
    seen.add(check);
    for (const key of ['reason', 'owner'] as const) {
      const text = obj[key];
      if (typeof text !== 'string' || text.trim() === '') policyError(`${label}: ${key} is required`);
      if (text.length > MAX_TEXT) policyError(`${label}: ${key} is longer than ${MAX_TEXT} characters`);
    }
    if (!isIsoDate(obj.expires))
      policyError(`${label}: expires is required and must be a date like 2027-03-31`);
    return {
      check,
      reason: (obj.reason as string).trim(),
      owner: (obj.owner as string).trim(),
      expires: obj.expires,
    };
  });
}

/** Parse a policy object, rejecting unknown keys. */
export function parsePolicyObject(
  raw: unknown,
  source: string,
  protectedChecks: ReadonlySet<string> = new Set(),
): Policy {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) policyError(`${source}: must be a JSON object`);
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!POLICY_KEYS.has(key)) policyError(`${source}: unknown key "${key}"`);
  }
  const policy: Policy = {
    require: parseCheckList(obj.require, source, 'require'),
    noWaiver: parseCheckList(obj.noWaiver, source, 'noWaiver'),
    allowRepoWaivers: true,
    noExclude: false,
    approvedWaivers: parseWaivers(obj.approvedWaivers, `${source}.approvedWaivers`, protectedChecks),
  };
  if (obj.noExclude !== undefined) {
    if (typeof obj.noExclude !== 'boolean') policyError(`${source}: noExclude must be a boolean`);
    policy.noExclude = obj.noExclude;
  }
  if (obj.allowRepoWaivers !== undefined) {
    if (typeof obj.allowRepoWaivers !== 'boolean')
      policyError(`${source}: allowRepoWaivers must be a boolean`);
    policy.allowRepoWaivers = obj.allowRepoWaivers;
  }
  if (obj.name !== undefined) {
    if (typeof obj.name !== 'string' || obj.name.trim() === '')
      policyError(`${source}: name must be a non-empty string`);
    policy.name = obj.name.trim();
  }
  if (obj.minLevel !== undefined) {
    if (!Number.isInteger(obj.minLevel) || (obj.minLevel as number) < 0 || (obj.minLevel as number) > 4) {
      policyError(`${source}: minLevel must be an integer from 0 to 4`);
    }
    policy.minLevel = obj.minLevel as number;
  }
  if (obj.maxWaiverDays !== undefined) {
    if (!Number.isInteger(obj.maxWaiverDays) || (obj.maxWaiverDays as number) < 1) {
      policyError(`${source}: maxWaiverDays must be a positive integer`);
    }
    policy.maxWaiverDays = obj.maxWaiverDays as number;
  }
  return policy;
}

/** Read a policy from a local file. Never fetches anything. */
export function loadPolicyFile(
  file: string,
  source: string = file,
  options: { insideRoot?: string; protectedChecks?: ReadonlySet<string> } = {},
): LoadedPolicy {
  let text: string;
  const outside = () =>
    policyError(
      `policy ${source} is outside the scanned repository; use --policy to apply a shared policy from elsewhere`,
    );
  const within = (root: string, target: string) => target === root || target.startsWith(root + path.sep);
  // Lexical check first, so the answer does not depend on whether the outside file exists.
  if (options.insideRoot !== undefined && !within(path.resolve(options.insideRoot), path.resolve(file)))
    outside();
  try {
    const real = fs.realpathSync(file);
    if (options.insideRoot !== undefined) {
      if (!within(fs.realpathSync(options.insideRoot), real)) outside();
    }
    text = fs.readFileSync(real, 'utf8');
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('harness-score config:')) throw error;
    policyError(`could not read policy ${source}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    // Never echo the parser message: it can quote the file's content.
    policyError(`policy ${source} is not valid JSON`);
  }
  return { ...parsePolicyObject(raw, source, options.protectedChecks), source };
}

function gatedChecks(report: Pick<Report, 'gate' | 'checks' | 'effective'>): CheckResult[] {
  return report.gate === 'effective' ? report.effective.checks : report.checks;
}

/**
 * Judge a finished report against a policy and the repository's waivers.
 * Pure: reads nothing but its arguments, so it is easy to test for any date.
 */
export function evaluatePolicy(
  report: Pick<Report, 'gate' | 'checks' | 'effective' | 'level' | 'scan'>,
  input: { policy?: LoadedPolicy; waivers: Waiver[]; asOf: string },
): PolicyReport {
  const { policy, waivers, asOf } = input;
  const checks = new Map(gatedChecks(report).map((c) => [c.id, c]));
  const required = policy?.require ?? [];
  const noWaiver = new Set(policy?.noWaiver ?? []);
  const violations: PolicyViolation[] = [];
  const today = dayNumber(asOf);

  const all: Array<Waiver & { source: 'repo' | 'policy' }> = [
    ...(policy?.approvedWaivers ?? []).map((w) => ({ ...w, source: 'policy' as const })),
    ...waivers.map((w) => ({ ...w, source: 'repo' as const })),
  ];
  const entries: WaiverEntry[] = all
    .sort((a, b) => a.check.localeCompare(b.check) || a.source.localeCompare(b.source))
    .map((w) => {
      const result = checks.get(w.check);
      const base = { ...w };
      const fails =
        result !== undefined && result.applicable !== false && result.severity !== 'off' && !result.passed;
      if (w.source === 'repo' && policy && !policy.allowRepoWaivers) {
        const note = 'the policy does not accept waivers from a repository config; add it to approvedWaivers';
        violations.push(
          violation(
            'waiver-rejected',
            `${w.check}: ${note}`,
            `Remove the ${w.check} waiver from .harness-score.json, or have the company add it to approvedWaivers in the policy file.`,
            w.check,
          ),
        );
        return { ...base, status: 'rejected' as const, note };
      }
      if (noWaiver.has(w.check)) {
        const note = `policy does not allow waiving ${w.check}`;
        violations.push(
          violation(
            'waiver-rejected',
            `${w.check}: ${note}`,
            `Fix ${w.check} instead of waiving it; the policy forbids a waiver for this check.`,
            w.check,
          ),
        );
        return { ...base, status: 'rejected' as const, note };
      }
      if (policy?.maxWaiverDays !== undefined && dayNumber(w.expires) - today > policy.maxWaiverDays) {
        const note = `expires more than ${policy.maxWaiverDays} days from ${asOf}`;
        violations.push(
          violation(
            'waiver-rejected',
            `${w.check}: waiver ${note}`,
            `Set the ${w.check} waiver's expires date no more than ${policy.maxWaiverDays} days after ${asOf}.`,
            w.check,
          ),
        );
        return { ...base, status: 'rejected' as const, note };
      }
      if (dayNumber(w.expires) < today) {
        return { ...base, status: 'expired' as const, note: `expired on ${w.expires}` };
      }
      if (!fails) {
        return { ...base, status: 'unused' as const, note: `${w.check} is not failing; remove the waiver` };
      }
      return {
        ...base,
        status: 'active' as const,
        note: `${w.check} still fails; excused until ${w.expires}`,
      };
    });

  const active = new Set(entries.filter((e) => e.status === 'active').map((e) => e.check));
  for (const id of required) {
    const result = checks.get(id);
    if (!result) continue;
    if (result.severity === 'off') {
      violations.push(
        violation(
          'required-off',
          `${id} is required by the policy but turned off in this repository's configuration`,
          `Remove ${id} from rules (or the preset that turns it off) in .harness-score.json.`,
          id,
        ),
      );
    } else if (result.applicable !== false && !result.passed && !active.has(id)) {
      const waiver = entries.find((e) => e.check === id);
      const why = waiver && waiver.status === 'expired' ? ` (waiver ${waiver.note})` : '';
      violations.push(
        violation(
          'required-failing',
          `${id} is required and fails${why}`,
          `${result.remediation} Or add a waiver for ${id} with a reason, an owner and an expiry date if the policy allows it.`,
          id,
        ),
      );
    }
  }
  const exclude = report.scan?.exclude;
  if (policy?.noExclude && exclude) {
    violations.push(
      violation(
        'exclude-forbidden',
        `the policy forbids scan.exclude, but this repository excludes ${exclude.paths.join(', ')}`,
        'Remove scan.exclude from .harness-score.json.',
      ),
    );
  }
  for (const id of required) {
    const change = exclude?.changedChecks.find((c) => c.id === id);
    if (change && change.without === 'fail' && change.with !== 'fail') {
      violations.push(
        violation(
          'required-excluded',
          `${id} is required and passes only because scan.exclude hides ${exclude?.paths.join(', ')}`,
          `Remove the paths that hide ${id}'s failure from scan.exclude in .harness-score.json, or fix ${id} for real.`,
          id,
        ),
      );
    }
  }
  if (policy?.minLevel !== undefined && report.level && gatedLevelIndex(report) < policy.minLevel) {
    violations.push(
      violation(
        'below-min-level',
        `level L${gatedLevelIndex(report)} is below the policy minimum L${policy.minLevel}`,
        `Raise the repository to at least L${policy.minLevel}; run harness-score to see the next level's gaps. Waivers do not count.`,
      ),
    );
  }

  return {
    ...(policy?.name !== undefined && { name: policy.name }),
    ...(policy && { source: policy.source }),
    asOf,
    required,
    ...(policy?.minLevel !== undefined && { minLevel: policy.minLevel }),
    ...(policy?.maxWaiverDays !== undefined && { maxWaiverDays: policy.maxWaiverDays }),
    waivers: entries,
    violations,
    passed: violations.length === 0,
  };
}

function gatedLevelIndex(report: Pick<Report, 'gate' | 'level' | 'effective'>): number {
  return report.gate === 'effective' ? report.effective.level.index : report.level.index;
}

/** Plain-text lines describing the policy outcome, shared by the terminal and Markdown reports. */
export function describePolicy(policy: PolicyReport): { heading: string; lines: string[] } {
  const title = policy.name ?? (policy.source ? `policy ${policy.source}` : 'waivers');
  const heading = `Policy: ${title} (as of ${policy.asOf}) — ${policy.passed ? 'met' : `${policy.violations.length} violation${policy.violations.length === 1 ? '' : 's'}`}`;
  const lines: string[] = [];
  for (const v of policy.violations) lines.push(`violation: ${v.message}`);
  for (const w of policy.waivers) {
    const by = w.source === 'repo' ? 'granted by repo config' : 'granted by policy';
    lines.push(
      `waiver ${w.check} [${w.status}, ${by}] owner ${w.owner}, until ${w.expires}: ${w.reason} (${w.note})`,
    );
  }
  if (policy.waivers.length > 0)
    lines.push('Waivers excuse the policy check only; the score and level above are unchanged.');
  return { heading, lines };
}
