#!/usr/bin/env node
/**
 * Command-line entrypoint for scanning a repository and rendering its report.
 *
 * Run with `harness-score --help` to see available options. Import the main
 * package entrypoint instead when integrating the scanner into an application.
 * @module
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  type GateMode,
  parseScopeFlagList,
  type ResolvedScanConfig,
  resolveScanConfig,
  type ScopeFlag,
} from './config.js';
import { computeDiff } from './diff.js';
import { runExplain } from './explain/index.js';
import { applyInit, planInit, renderInit } from './init/run.js';
import { initDocument, orgReportDocument, reportDiffDocument, teamDiffDocument } from './json-documents.js';
import { reportModel } from './model2.js';
import { isIsoDate } from './policy.js';
import { harnessAnchor } from './report/anchor.js';
import { renderBadge, renderBadgeSnippet } from './report/badge.js';
import { renderCard } from './report/card.js';
import { renderCodeQuality } from './report/codequality.js';
import { renderHtml } from './report/html.js';
import { renderJunit } from './report/junit.js';
import { renderMarkdown } from './report/markdown.js';
import { renderSarif } from './report/sarif.js';
import { renderTeamMarkdown, renderTeamTerminal } from './report/team.js';
import {
  renderTeamCodeQuality,
  renderTeamJunit,
  renderTeamSarif,
  type TeamCiEntry,
} from './report/team-ci.js';
import { renderTeamHtml } from './report/team-html.js';
import { renderTerminal } from './report/terminal.js';
import { newerSchemaMessage, newerSchemaVersion } from './schema-version.js';
import { buildReport, TOOL_VERSION } from './score.js';
import {
  buildTeamReport,
  discoverRepositories,
  snapshotDecision,
  type TeamCoverage,
  type TeamReport,
} from './team.js';
import { computeTeamDiff, looksLikeTeamReport, type TeamDiff } from './team-diff.js';
import { groupTeamReport, readTeamsFile } from './team-groups.js';
import { earlierSnapshots, loadSnapshots, saveSnapshot } from './team-history.js';
import type { Report } from './types.js';
import {
  formatEnforcement,
  formatIncompleteReason,
  minLevelIsEnforced,
  reportScopeIsComplete,
  reportVerdict,
} from './verdict.js';
import { verifyFlow } from './verify/flow.js';

// A closed pipe (`harness-score | head`) is not an error: stop writing and exit quietly.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') process.exit(process.exitCode ?? 0);
    throw error;
  });
}

const HELP = `harness-score — deterministic harness-maturity scanner for AI-assisted repositories

Usage:
  harness-score [path] [options]
  harness-score <path> <path> [...] [options]   Team mode: scan several repositories
  harness-score --repos <dir> [options]         Team mode: scan every Git repository in <dir>
  harness-score --org <name> [options]          Team mode: scan every repository of a GitHub organization
                                                (the one option that uses the network; no cloning)

Init (generate missing harness files from facts read in the repo):
  harness-score init [path] [--write] [--force] [--json]
                       Preview by default. --write creates files that do not exist yet,
                       --force also overwrites existing ones. Run "harness-score ./init" to scan a directory named init.

MCP server (let a coding agent score and recheck the repo it is working in):
  harness-score mcp [path]
                       Read-only MCP server over stdio, limited to <path> (default: current directory).
                       Run "harness-score ./mcp" to scan a directory named mcp.

Explain (what a check looks for, why it matters to an agent, how to pass it):
  harness-score explain <check> [--json]   For example: harness-score explain CTX-01
  harness-score --list-checks [--json]     Every check with its points. Run "harness-score ./explain" to scan a directory named explain.

Options:
  --json               Print the full report as JSON instead of the terminal view. Every document carries
                       "schemaVersion"; the schemas are in the package under schemas/
  --md <file|->        Write a markdown report to <file> (or stdout with "-")
  --junit <file|->     Write a JUnit XML report (CI test tabs) to <file> (or stdout with "-")
  --codequality <file|->  Write a GitLab Code Quality report (JSON) to <file> (or stdout with "-")
  --sarif <file|->     Write a SARIF 2.1.0 report (GitHub Code Scanning) to <file> (or stdout with "-")
  --badge <file>       Write an SVG maturity badge to <file>
  --card <file>        Write a 1200x630 SVG share card (light and dark mode) for social posts
  --badge-snippet      Print the README badge markdown and a workflow that keeps it current
  --min-level <0-4>    Exit with code 1 when the gated score is below <n> (CI gate)
  --enforce-min-level  Apply --min-level even to repositories whose configuration sets
                       "reportOnly": true (by default those are reported but do not fail)
  --diff <file>        Compare against a baseline report (a previous --json output). In team mode
                       the baseline is a previous team --json output: shows which repositories
                       improved or regressed and which fixes now reach fewer repositories
  --teams <file>       Team mode: group repositories by team from {"teams": {"Name": ["repo", ...]}}
  --html <file|->      Write one self-contained HTML report (works offline, easy to share). "-" writes it
                       to stdout (one repository only). In team mode it also shows teams and, with
                       --history, the trend over saved snapshots
  --history <dir>      Team mode: save this run as <dir>/<YYYY-MM-DD>.json (plain files you own) and,
                       without --diff, compare with the latest earlier snapshot in <dir>
  --model <1|2>        Scoring model. 1 (default): 49 checks, L0-L4. 2: three questions (real tests, CI runs
                       them, test command documented), L0-L3; the checks become recommendations
  --config <file>      Load scan configuration from a JSON file
  --policy <file>      Apply a shared company policy (local JSON: required checks, minimum level, waiver
                       limits). Replaces the "policy" path in the config. Violations exit 1; waivers
                       listed in the config never change the score. See the guide, "Policies and waivers"
  --as-of <date>       Judge waiver expiry against YYYY-MM-DD instead of today (UTC)
  --scope <scopes>     Include global harness scopes: user, system (comma-separated)
  --gate <mode>        Score used for --min-level: maturity (repo-only, default) or effective
  --org <name>         Team mode over a GitHub organization (or user) without cloning. Opt-in network
                       use, the only one: reads the repository list, file trees and the files the
                       checks need from GitHub. Token from GITHUB_TOKEN, GH_TOKEN or \`gh auth login\`
                       (never an argument). Archived repositories and forks are skipped unless
                       --include-archived / --include-forks. --org-cache <dir> saves each result
                       so a stopped run resumes; --org-concurrency <n> sets parallel repositories (default 4)
  --repos <dir>        Team mode: scan each Git repository directly inside <dir> and print one
                       summary (levels, average score, fixes that help the most repositories).
                       Repeatable; combines with paths. --json and --md print the team report;
                       --min-level fails when any repository is below <n>, except those set to reportOnly
  --references         Also check the file, directory, glob and anchor references written in
                       AGENTS.md, rules, skills and specs (informational: never changes the
                       score, the level or the exit code)
  --conflicts          Also compare AGENTS.md, CLAUDE.md, Copilot instructions and always-on rules and
                       report contradictions (package manager, indentation, runtime version,
                       test/lint/build commands). Informational: never changes the score or exit code
  --verify             Opt-in: actually RUN the repository's detected test, lint and type commands and
                       test its hooks with sample events, then report whether they work. Executes code
                       from the repository, so use it only on repositories you trust. Lists everything
                       first and asks for confirmation. Single repository only. Results depend on the
                       machine and never change the score, level or exit code
  --verify-strict      With --verify: exit 1 when verification finds a failing or timed-out command or hook,
                       or a gate hook that blocks everything or lets a risky call through. Without it
                       verification never changes the exit code
  --yes                Confirm --verify without asking (required when not in an interactive terminal)
  --verify-timeout <s> Seconds each --verify process may run before it is stopped (default 120)
  --packages           Also score each workspace package (npm/pnpm/yarn, Nx, Turborepo, Cargo, Go, Gradle,
                       Maven, Bazel, uv, ...). Additional to the repository score, which never changes
  --quiet              Suppress the terminal report
  --version            Print version
  --help               Show this help

Exit codes: 0 complete/pass (or report-only), 1 complete scan below --min-level or with policy violations, 2 invalid usage or incomplete gated scan.

Configuration file (optional): .harness-score.json in the scan root.
See the guide: https://paladini.github.io/harness-score/guide/measure-and-improve

The scan is 100% deterministic: filesystem reads and parsing only.
No LLM calls, no telemetry, no network (except when you pass --org).

Guide: https://paladini.github.io/harness-score/
`;

interface Args {
  root: string;
  roots: string[];
  repoDirs: string[];
  json: boolean;
  md: string | null;
  junit: string | null;
  codequality: string | null;
  sarif: string | null;
  badge: string | null;
  card: string | null;
  badgeSnippet: boolean;
  minLevel: number | null;
  enforceMinLevel: boolean;
  diff: string | null;
  quiet: boolean;
  configPath: string | null;
  policyPath: string | null;
  asOf: string | null;
  scopeFlags: ScopeFlag[] | null;
  gate: GateMode | null;
  references: boolean;
  conflicts: boolean;
  packages: boolean;
  history: string | null;
  teams: string | null;
  html: string | null;
  model: 1 | 2 | null;
  org: string | null;
  includeArchived: boolean;
  includeForks: boolean;
  orgCache: string | null;
  orgConcurrency: number;
  verify: boolean;
  verifyStrict: boolean;
  yes: boolean;
  verifyTimeout: number | null;
  orgGroupBy: 'topics' | null;
}

/** `owner/repo` from .git/config origin, read locally; null when absent or not GitHub. */
function githubSlug(root: string): string | null {
  try {
    const cfg = fs.readFileSync(path.join(root, '.git', 'config'), 'utf8');
    const m = /\[remote "origin"\][^[]*?url\s*=\s*\S*github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\s*$/m.exec(
      cfg,
    );
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    root: '.',
    roots: [],
    repoDirs: [],
    json: false,
    md: null,
    junit: null,
    codequality: null,
    sarif: null,
    badge: null,
    card: null,
    badgeSnippet: false,
    minLevel: null,
    enforceMinLevel: false,
    diff: null,
    quiet: false,
    configPath: null,
    policyPath: null,
    asOf: null,
    scopeFlags: null,
    gate: null,
    references: false,
    conflicts: false,
    packages: false,
    history: null,
    teams: null,
    html: null,
    model: null,
    org: null,
    includeArchived: false,
    includeForks: false,
    orgCache: null,
    orgConcurrency: 4,
    verify: false,
    verifyStrict: false,
    yes: false,
    verifyTimeout: null,
    orgGroupBy: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    switch (arg) {
      case '--help':
      case '-h':
        process.stdout.write(HELP);
        process.exit(0);
        break;
      case '--version':
      case '-v':
        process.stdout.write(`${TOOL_VERSION}\n`);
        process.exit(0);
        break;
      case '--json':
        args.json = true;
        break;
      case '--enforce-min-level':
        args.enforceMinLevel = true;
        break;
      case '--conflicts':
        args.conflicts = true;
        break;
      case '--packages':
        args.packages = true;
        break;
      case '--references':
        args.references = true;
        break;
      case '--verify':
        args.verify = true;
        break;
      case '--verify-strict':
        args.verifyStrict = true;
        break;
      case '--yes':
        args.yes = true;
        break;
      case '--verify-timeout': {
        const value = Number(argv[++i]);
        if (!Number.isInteger(value) || value < 1)
          return fail('--verify-timeout requires a whole number of seconds');
        args.verifyTimeout = value;
        break;
      }
      case '--model': {
        const value = argv[++i];
        if (value !== '1' && value !== '2') return fail('--model must be 1 or 2');
        args.model = value === '2' ? 2 : 1;
        break;
      }
      case '--quiet':
      case '-q':
        args.quiet = true;
        break;
      case '--md':
        args.md = argv[++i] ?? '-';
        break;
      case '--junit': {
        const value = argv[++i];
        if (!value) return fail('--junit requires a file path or "-"');
        args.junit = value;
        break;
      }
      case '--codequality': {
        const value = argv[++i];
        if (!value) return fail('--codequality requires a file path or "-"');
        args.codequality = value;
        break;
      }
      case '--sarif': {
        const value = argv[++i];
        if (!value) return fail('--sarif requires a file path or "-"');
        args.sarif = value;
        break;
      }
      case '--badge': {
        const value = argv[++i];
        if (!value) return fail('--badge requires a file path');
        args.badge = value;
        break;
      }
      case '--card': {
        const value = argv[++i];
        if (!value) return fail('--card requires a file path');
        args.card = value;
        break;
      }
      case '--badge-snippet':
        args.badgeSnippet = true;
        break;
      case '--org': {
        const value = argv[++i];
        if (!value) return fail('--org requires a GitHub organization or user name');
        args.org = value;
        break;
      }
      case '--include-archived':
        args.includeArchived = true;
        break;
      case '--include-forks':
        args.includeForks = true;
        break;
      case '--org-cache': {
        const value = argv[++i];
        if (!value) return fail('--org-cache requires a directory');
        args.orgCache = value;
        break;
      }
      case '--org-group-by': {
        const value = argv[++i];
        if (value !== 'topics') return fail('--org-group-by must be "topics"');
        args.orgGroupBy = value;
        break;
      }
      case '--org-concurrency': {
        const value = Number(argv[++i]);
        if (!Number.isInteger(value) || value < 1 || value > 16) {
          return fail('--org-concurrency must be an integer from 1 to 16');
        }
        args.orgConcurrency = value;
        break;
      }
      case '--repos': {
        const value = argv[++i];
        if (!value) return fail('--repos requires a directory');
        args.repoDirs.push(value);
        break;
      }
      case '--diff': {
        const value = argv[++i];
        if (!value) return fail('--diff requires a path to a baseline JSON report');
        args.diff = value;
        break;
      }
      case '--teams': {
        const value = argv[++i];
        if (!value) return fail('--teams requires a JSON file');
        args.teams = value;
        break;
      }
      case '--html': {
        const value = argv[++i];
        if (!value) return fail('--html requires a file path');
        args.html = value;
        break;
      }
      case '--history': {
        const value = argv[++i];
        if (!value) return fail('--history requires a directory');
        args.history = value;
        break;
      }
      case '--config': {
        const value = argv[++i];
        if (!value) return fail('--config requires a file path');
        args.configPath = value;
        break;
      }
      case '--policy': {
        const value = argv[++i];
        if (!value) return fail('--policy requires a file path');
        args.policyPath = value;
        break;
      }
      case '--as-of': {
        const value = argv[++i];
        if (!value || !isIsoDate(value)) return fail('--as-of requires a date like 2027-03-31');
        args.asOf = value;
        break;
      }
      case '--scope': {
        const value = argv[++i];
        if (!value) return fail('--scope requires a comma-separated list (user, system)');
        try {
          args.scopeFlags = parseScopeFlagList(value);
        } catch (error) {
          return fail(String(error).replace(/^Error: /, ''));
        }
        break;
      }
      case '--gate': {
        const value = argv[++i];
        if (value !== 'maturity' && value !== 'effective') {
          return fail('--gate must be "maturity" or "effective"');
        }
        args.gate = value;
        break;
      }
      case '--min-level': {
        // Number('') is 0, which would turn an unset variable into a gate that always passes.
        const raw = argv[++i]?.trim();
        const value = raw ? Number(raw) : Number.NaN;
        if (!Number.isInteger(value) || value < 0 || value > 4) {
          return fail('--min-level must be an integer between 0 and 4');
        }
        args.minLevel = value;
        break;
      }
      default:
        if (arg.startsWith('-')) return fail(`Unknown option: ${arg}\n\n${HELP}`);
        args.roots.push(arg);
    }
  }
  if (args.roots.length > 0) args.root = args.roots[args.roots.length - 1]!;
  if (args.org !== null) {
    if (args.roots.length > 0 || args.repoDirs.length > 0)
      fail('--org cannot be combined with paths or --repos');
    for (const [flag, used] of [
      ['--config', args.configPath !== null],
      ['--scope', args.scopeFlags !== null],
      ['--references', args.references],
      ['--conflicts', args.conflicts],
      ['--policy', args.policyPath !== null],
      ['--as-of', args.asOf !== null],
      ['--sarif', args.sarif !== null],
      ['--junit', args.junit !== null],
      ['--codequality', args.codequality !== null],
    ] as const) {
      if (used)
        fail(
          `${flag} is not supported with --org (it reads local files or needs a checkout to anchor findings)`,
        );
    }
    if (args.orgGroupBy !== null && args.teams !== null)
      fail('--org-group-by and --teams both define groups; use one');
  } else if (
    args.includeArchived ||
    args.includeForks ||
    args.orgCache !== null ||
    args.orgGroupBy !== null
  ) {
    fail('--include-archived, --include-forks, --org-cache and --org-group-by need --org');
  }
  const teamMode = args.org !== null || args.repoDirs.length > 0 || args.roots.length > 1;
  const ignored = teamMode
    ? [['--packages', args.packages, 'it scores one repository']]
    : [
        ['--history', args.history !== null, 'it saves team snapshots'],
        ['--teams', args.teams !== null, 'it groups a team report'],
      ];
  for (const [flag, used, why] of ignored) {
    if (used) {
      const where = teamMode ? 'in team mode' : 'for a single repository';
      process.stderr.write(`harness-score: ${String(flag)} has no effect ${where}: ${String(why)}.\n`);
    }
  }
  return args;
}

function fail(message: string): never {
  process.stderr.write(`harness-score: ${message}\n`);
  process.exit(2);
}

/** Minimal structural check that parsed JSON is actually a harness-score Report, not just any JSON. */
function looksLikeReport(value: unknown): value is Report {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  const level = r.level as Record<string, unknown> | undefined;
  return (
    typeof level === 'object' &&
    level !== null &&
    typeof level.index === 'number' &&
    Array.isArray(r.checks) &&
    Array.isArray(r.dimensions) &&
    typeof r.score === 'object' &&
    r.score !== null
  );
}

function gatedLevel(report: Report): Report['level'] {
  if (report.gate === 'effective') return report.effective.level;
  return report.level;
}

function requestedVerdictScopes(report: Report): Array<'maturity' | 'effective'> {
  const scopes: Array<'maturity' | 'effective'> = ['maturity'];
  if (report.gate === 'effective' || report.scopes.effective.some((scope) => scope !== 'repo')) {
    scopes.push('effective');
  }
  return scopes;
}

function incompleteRequestedScopes(report: Report): Array<'maturity' | 'effective'> {
  return requestedVerdictScopes(report).filter((scope) => !reportScopeIsComplete(report, scope));
}

/** Options that only make sense on model 1's L0-L4 scale. */
function rejectModel2Options(args: Args, config: ResolvedScanConfig): void {
  if (config.model !== 2) return;
  if (args.minLevel !== null && args.minLevel > 3) fail('--min-level must be between 0 and 3 with --model 2');
  if (args.packages) fail('--packages is not supported with --model 2');
}

function gateExitCode(report: Report, minLevel: number | null): 0 | 1 | 2 {
  if (!reportScopeIsComplete(report, report.gate)) return 2;
  if (minLevel !== null && minLevelIsEnforced(report) && gatedLevel(report).index < minLevel) return 1;
  return 0;
}

/** Today's date (UTC) as YYYY-MM-DD: the only clock read in team mode, used to name history snapshots. */
function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Run team mode and return its exit code; the caller sets process.exitCode so piped output is flushed. */
function runTeam(
  args: Args,
  remote: Array<{ path: string; report: Report }> = [],
  coverage: TeamCoverage | null = null,
  topics: Map<string, string[]> | null = null,
): number {
  if (args.verify || args.verifyStrict) {
    fail('--verify runs one repository you trust; it cannot be combined with team mode');
  }
  if (args.badge !== null) fail('--badge describes one repository; it cannot be combined with team mode');
  if (args.card !== null) fail('--card describes one repository; it cannot be combined with team mode');
  const paths: string[] = [...args.roots];
  for (const dir of args.repoDirs) {
    const abs = path.resolve(dir);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) fail(`not a directory: ${abs}`);
    const found = discoverRepositories(dir);
    if (found.length === 0) fail(`--repos: no Git repositories found directly inside ${abs}`);
    paths.push(...found);
  }
  const seen = new Set<string>();
  const entries: Array<{ path: string; report: Report }> = [...remote];
  for (const repoPath of paths) {
    const abs = path.resolve(repoPath);
    if (seen.has(abs)) continue;
    seen.add(abs);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) fail(`not a directory: ${abs}`);
    let config: ResolvedScanConfig;
    try {
      config = resolveScanConfig(abs, {
        configPath: args.configPath,
        scopeFlags: args.scopeFlags,
        gate: args.gate,
        model: args.model,
        enforceMinLevel: args.enforceMinLevel,
        policyPath: args.policyPath,
        asOf: args.asOf,
      });
    } catch (error) {
      fail(`${repoPath}: ${String(error).replace(/^Error: /, '')}`);
    }
    rejectModel2Options(args, config);
    entries.push({
      path: repoPath,
      report: buildReport(abs, config, {
        references: args.references,
        conflicts: args.conflicts,
        packages: args.packages,
      }),
    });
  }
  let team: TeamReport;
  let teamDiff: TeamDiff | null = null;
  let baseline: TeamReport | null = null;
  try {
    team = buildTeamReport(entries);
  } catch (error) {
    fail(String(error).replace(/^Error: /, ''));
  }
  if (topics !== null && args.orgGroupBy === 'topics') team.groups = groupTeamReport(team, topics);
  if (args.teams !== null) {
    try {
      team.groups = groupTeamReport(team, readTeamsFile(args.teams));
    } catch (error) {
      fail(`--teams: ${String(error).replace(/^Error: /, '')}`);
    }
  }
  const readBaseline = (file: string): TeamReport => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      throw new Error(`could not read/parse baseline at ${file}: ${String(error)}`);
    }
    const newer = newerSchemaVersion(parsed);
    if (newer !== null) throw new Error(newerSchemaMessage(file, newer));
    if (!looksLikeTeamReport(parsed)) {
      throw new Error(
        `${file} is not a team report (expected the JSON output of a previous team-mode run, ` +
          'for example harness-score --repos <dir> --json).',
      );
    }
    return parsed;
  };
  if (args.diff !== null) {
    // An explicit baseline is a request: any problem with it is a hard failure.
    try {
      baseline = readBaseline(args.diff);
      teamDiff = computeTeamDiff(baseline, team);
    } catch (error) {
      fail(`--diff: ${String(error).replace(/^Error: /, '')}`);
    }
  } else if (args.history !== null) {
    // An automatic baseline never blocks the run: skip unusable snapshots so the history can heal.
    for (const file of earlierSnapshots(args.history, todayUtc())) {
      try {
        const candidate = readBaseline(file);
        teamDiff = computeTeamDiff(candidate, team);
        baseline = candidate;
        process.stderr.write(`harness-score: compared with ${file}\n`);
        break;
      } catch (error) {
        process.stderr.write(
          `harness-score: history: skipped ${file}: ${String(error).replace(/^Error: /, '')}\n`,
        );
      }
    }
  }
  if (args.history !== null) {
    const decision = snapshotDecision(coverage);
    if (!decision.save) {
      process.stderr.write(`harness-score: ${decision.message}\n`);
    } else {
      const saved = saveSnapshot(args.history, team, todayUtc());
      if (!args.quiet) process.stderr.write(`snapshot saved to ${saved}\n`);
    }
  }
  if (args.html === '-')
    fail('--html - (stdout) is only available for a single repository; give the team report a file name');
  if (args.html !== null) {
    // A trend line never mixes scoring models.
    const trend =
      args.history !== null
        ? loadSnapshots(args.history).filter((snap) => reportModel(snap.team) === reportModel(team))
        : [];
    fs.writeFileSync(args.html, renderTeamHtml(team, teamDiff, trend, coverage), 'utf8');
    if (!args.quiet) process.stderr.write(`HTML report written to ${args.html}\n`);
  }
  const stdoutOutputs = [
    args.json,
    args.md === '-',
    args.sarif === '-',
    args.junit === '-',
    args.codequality === '-',
  ];
  if (stdoutOutputs.filter(Boolean).length > 1) {
    fail(
      '--json, --md -, --sarif -, --junit - and --codequality - each write a document to stdout; choose one.',
    );
  }
  if (args.json) {
    const payload = teamDiff
      ? teamDiffDocument(team, baseline, teamDiff, coverage)
      : coverage
        ? orgReportDocument(team, coverage)
        : team;
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else if (!args.quiet && args.sarif !== '-' && args.junit !== '-' && args.codequality !== '-') {
    process.stdout.write(`${renderTeamTerminal(team, teamDiff, coverage)}\n`);
  }
  const ciEntries: TeamCiEntry[] = entries.map((entry) => {
    const abs = path.resolve(entry.path);
    return {
      label: path.relative(process.cwd(), abs).split(path.sep).join('/') || '.',
      report: entry.report,
      anchor: harnessAnchor(abs, process.cwd()),
    };
  });
  const writeCi = (target: string | null, document: () => string, name: string) => {
    if (target === null) return;
    if (target === '-') process.stdout.write(document());
    else {
      fs.writeFileSync(target, document(), 'utf8');
      if (!args.quiet) process.stderr.write(`${name} report written to ${target}\n`);
    }
  };
  writeCi(args.junit, () => renderTeamJunit(ciEntries), 'JUnit');
  writeCi(args.codequality, () => renderTeamCodeQuality(ciEntries), 'Code Quality');
  writeCi(args.sarif, () => renderTeamSarif(ciEntries), 'SARIF');
  if (args.md !== null) {
    const markdown = renderTeamMarkdown(team, teamDiff, coverage);
    if (args.md === '-') process.stdout.write(markdown);
    else {
      fs.writeFileSync(args.md, markdown, 'utf8');
      if (!args.quiet) process.stderr.write(`markdown report written to ${args.md}\n`);
    }
  }
  const incomplete = team.repos.filter((repo) => !repo.complete);
  for (const repo of incomplete) {
    process.stderr.write(
      `harness-score: ${repo.path}: ${team.gate} scan is incomplete; left out of the summary\n`,
    );
  }
  if (incomplete.length > 0) return 2;
  const policyFailing = entries.filter((entry) => entry.report.policy && !entry.report.policy.passed);
  for (const entry of policyFailing) {
    for (const v of entry.report.policy!.violations) {
      process.stderr.write(`harness-score: ${entry.path}: policy: ${v.message}\n`);
    }
  }
  const policyExit = policyFailing.length > 0 ? 1 : 0;
  if (args.minLevel !== null) {
    const allBelow = team.repos.filter((repo) => repo.level.index < args.minLevel!);
    const list = (repos: TeamReport['repos']) =>
      repos.map((repo) => `${repo.name} (L${repo.level.index})`).join(', ');
    const advisory = allBelow.filter((repo) => !minLevelIsEnforced(repo));
    if (advisory.length > 0) {
      process.stderr.write(
        `harness-score: below L${args.minLevel} but not enforced (reportOnly): ${list(advisory)}\n`,
      );
    }
    const below = allBelow.filter(minLevelIsEnforced);
    if (below.length > 0) {
      const enforcedCount = team.repos.filter(minLevelIsEnforced).length;
      const total = enforcedCount === team.repos.length ? `${enforcedCount}` : `${enforcedCount} enforced`;
      process.stderr.write(
        `harness-score: ${below.length} of ${total} repositories below L${args.minLevel}: ${list(below)}\n`,
      );
      return 1;
    }
  }
  return policyExit;
}

const sarifAnchor = (rootAbs: string): string => harnessAnchor(rootAbs);

function runSingle(args: Args): void {
  const rootAbs = path.resolve(args.root);
  if (!fs.existsSync(rootAbs) || !fs.statSync(rootAbs).isDirectory()) {
    fail(`not a directory: ${rootAbs}`);
  }

  let scanConfig: ResolvedScanConfig;
  try {
    scanConfig = resolveScanConfig(rootAbs, {
      configPath: args.configPath,
      scopeFlags: args.scopeFlags,
      gate: args.gate,
      model: args.model,
      enforceMinLevel: args.enforceMinLevel,
      policyPath: args.policyPath,
      asOf: args.asOf,
    });
  } catch (error) {
    fail(String(error).replace(/^Error: /, ''));
  }

  const stdoutDocuments = [
    args.json,
    args.md === '-',
    args.sarif === '-',
    args.junit === '-',
    args.codequality === '-',
    args.html === '-',
  ].filter(Boolean).length;
  if (stdoutDocuments > 1) {
    fail(
      '--json, --md -, --sarif -, --junit -, --codequality - and --html - each write a document to stdout; choose one or write the others to a file.',
    );
  }
  rejectModel2Options(args, scanConfig);
  const report = buildReport(rootAbs, scanConfig, {
    references: args.references,
    conflicts: args.conflicts,
    packages: args.packages,
  });

  if (args.verifyStrict && !args.verify) fail('--verify-strict needs --verify');
  if (args.verify) {
    const verified = verifyFlow({ root: rootAbs, yes: args.yes, timeoutSeconds: args.verifyTimeout });
    if (!verified.ok) fail(verified.message);
    report.verify = verified.report;
  }

  let baseline: Report | null = null;
  let diff: ReturnType<typeof computeDiff> | null = null;
  if (args.diff !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(args.diff, 'utf8'));
    } catch (error) {
      fail(`--diff: could not read/parse baseline report at ${args.diff}: ${String(error)}`);
    }
    const newer = newerSchemaVersion(parsed);
    if (newer !== null) fail(`--diff: ${newerSchemaMessage(args.diff, newer)}`);
    if (!looksLikeReport(parsed)) {
      fail(
        `--diff: ${args.diff} does not look like a harness-score report ` +
          '(expected the JSON output of a previous --json run).',
      );
    }
    baseline = parsed;
    if (!reportScopeIsComplete(baseline, 'maturity')) {
      fail('--diff: baseline maturity report is incomplete and cannot be compared.');
    }
    if (!reportScopeIsComplete(report, 'maturity')) {
      fail('--diff: current maturity report is incomplete and cannot be compared.');
    }
    try {
      diff = computeDiff(baseline, report);
    } catch (error) {
      fail(`--diff: ${String(error).replace(/^Error: /, '')}`);
    }
  }

  if (args.json) {
    const payload = diff ? reportDiffDocument(report, baseline, diff) : report;
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else if (
    !args.quiet &&
    args.sarif !== '-' &&
    args.junit !== '-' &&
    args.codequality !== '-' &&
    args.html !== '-'
  ) {
    process.stdout.write(`${renderTerminal(report, diff)}\n`);
  }

  if (args.md !== null) {
    const markdown = renderMarkdown(report, diff);
    if (args.md === '-') {
      process.stdout.write(markdown);
    } else {
      fs.writeFileSync(args.md, markdown, 'utf8');
      if (!args.quiet) process.stderr.write(`markdown report written to ${args.md}\n`);
    }
  }

  if (args.junit !== null) {
    const junit = renderJunit(report);
    if (args.junit === '-') {
      process.stdout.write(junit);
    } else {
      fs.writeFileSync(args.junit, junit, 'utf8');
      if (!args.quiet) process.stderr.write(`JUnit report written to ${args.junit}\n`);
    }
  }

  if (args.codequality !== null) {
    const codequality = renderCodeQuality(report, sarifAnchor(rootAbs));
    if (args.codequality === '-') {
      process.stdout.write(codequality);
    } else {
      fs.writeFileSync(args.codequality, codequality, 'utf8');
      if (!args.quiet) process.stderr.write(`Code Quality report written to ${args.codequality}\n`);
    }
  }

  if (args.sarif !== null) {
    const sarif = renderSarif(report, sarifAnchor(rootAbs));
    if (args.sarif === '-') {
      process.stdout.write(sarif);
    } else {
      fs.writeFileSync(args.sarif, sarif, 'utf8');
      if (!args.quiet) process.stderr.write(`SARIF report written to ${args.sarif}\n`);
    }
  }

  if (args.html !== null) {
    const html = renderHtml(report, diff);
    if (args.html === '-') {
      process.stdout.write(html);
    } else {
      fs.writeFileSync(args.html, html, 'utf8');
      if (!args.quiet) process.stderr.write(`HTML report written to ${args.html}\n`);
    }
  }

  if (args.badge !== null) {
    fs.writeFileSync(args.badge, renderBadge(report), 'utf8');
    if (!args.quiet) process.stderr.write(`badge written to ${args.badge}\n`);
  }

  if (args.card !== null) {
    fs.writeFileSync(args.card, renderCard(report, { name: path.basename(path.resolve(args.root)) }), 'utf8');
    if (!args.quiet) process.stderr.write(`share card written to ${args.card}\n`);
  }

  if (args.badgeSnippet) {
    process.stdout.write(renderBadgeSnippet(githubSlug(path.resolve(args.root))));
  }

  const incompleteScopes = incompleteRequestedScopes(report);
  for (const scope of incompleteScopes) {
    const reasons = reportVerdict(report, scope).reasons.map(formatIncompleteReason).join('; ');
    process.stderr.write(
      `harness-score: ${scope} scan is incomplete; no authoritative ${scope} verdict is available` +
        `${reasons ? `: ${reasons}` : '.'}\n`,
    );
  }

  const verifyErrors = report.verify?.findings.filter((f) => f.severity === 'error') ?? [];
  if (args.verifyStrict && verifyErrors.length > 0) {
    for (const f of verifyErrors) process.stderr.write(`harness-score: verify: ${f.id}: ${f.message}\n`);
    process.exitCode = 1;
  }

  const exitCode = gateExitCode(report, args.minLevel);
  if (exitCode === 2) {
    process.exit(2);
  }
  for (const w of report.policy?.waivers ?? []) {
    if (w.source === 'repo' && w.status === 'active') {
      process.stderr.write(
        `harness-score: waiver granted by repo config: ${w.check} until ${w.expires}, owner ${w.owner}\n`,
      );
    }
  }
  if (report.policy && !report.policy.passed) {
    for (const v of report.policy.violations) process.stderr.write(`harness-score: policy: ${v.message}\n`);
    process.exitCode = 1;
  }

  const level = gatedLevel(report);
  if (exitCode === 0 && args.minLevel !== null && level.index < args.minLevel) {
    process.stderr.write(
      `harness-score: ${report.gate} L${level.index} is below L${args.minLevel} — ${formatEnforcement(report.enforcement)}\n`,
    );
  }

  if (exitCode === 1 && args.minLevel !== null) {
    process.stderr.write(
      `harness-score: ${report.gate} L${level.index} is below required L${args.minLevel} — ` +
        `missing: ${level.nextLevelGaps.join('; ') || 'see failed checks'}\n`,
    );
    process.exit(1);
  }
}

function runInit(argv: string[]): void {
  let write = false;
  let force = false;
  let json = false;
  const paths: string[] = [];
  for (const arg of argv) {
    if (arg === '--write') write = true;
    else if (arg === '--force') force = true;
    else if (arg === '--json') json = true;
    else if (arg === '--help' || arg === '-h') {
      process.stdout.write(HELP);
      return;
    } else if (arg.startsWith('-')) fail(`init: unknown option: ${arg}`);
    else paths.push(arg);
  }
  if (paths.length > 1) fail('init takes a single path');
  const root = path.resolve(paths[0] ?? '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) fail(`not a directory: ${root}`);
  let result = planInit({ root, write, force });
  if (write) result = applyInit(result);
  process.stdout.write(json ? `${JSON.stringify(initDocument(result), null, 2)}\n` : renderInit(result));
}

const rawArgv = process.argv.slice(2);
const stdio = { out: (t: string) => process.stdout.write(t), err: (t: string) => process.stderr.write(t) };
if (rawArgv[0] === 'init') {
  runInit(rawArgv.slice(1));
} else if (rawArgv[0] === 'mcp') {
  const { runMcpServer } = await import('./mcp/server.js');
  const mcpArgs = rawArgv.slice(1);
  if (mcpArgs.some((a) => a === '--help' || a === '-h')) process.stdout.write(HELP);
  else if (mcpArgs.length > 1 || mcpArgs[0]?.startsWith('-')) fail('mcp takes a single path');
  else {
    const mcpRoot = path.resolve(mcpArgs[0] ?? '.');
    if (!fs.existsSync(mcpRoot) || !fs.statSync(mcpRoot).isDirectory()) fail(`not a directory: ${mcpRoot}`);
    await runMcpServer(mcpRoot);
  }
} else if (rawArgv[0] === 'explain') {
  process.exitCode = runExplain(rawArgv.slice(1), stdio);
} else if (rawArgv.includes('--list-checks')) {
  process.exitCode = runExplain(rawArgv, stdio, true);
} else {
  const args = parseArgs(rawArgv);
  if (args.org !== null) {
    // Loaded only for --org: every other run stays free of network code.
    const { OrgError, scanOrganization } = await import('./org/index.js');
    let scanned: Awaited<ReturnType<typeof scanOrganization>>;
    try {
      scanned = await scanOrganization({
        org: args.org,
        includeArchived: args.includeArchived,
        includeForks: args.includeForks,
        cacheDir: args.orgCache,
        concurrency: args.orgConcurrency,
        config: { gate: args.gate, model: args.model, enforceMinLevel: args.enforceMinLevel },
        onProgress: (message) => {
          if (!args.quiet) process.stderr.write(`harness-score: ${message}\n`);
        },
      });
    } catch (error) {
      if (error instanceof OrgError) fail(`--org: ${error.message}`);
      throw error;
    }
    for (const failure of scanned.failed) {
      process.stderr.write(`harness-score: ${failure.repo}: not scanned: ${failure.message}\n`);
    }
    if (scanned.entries.length === 0) fail(`--org: no repository of ${args.org} could be scored`);
    const code = runTeam(
      args,
      scanned.entries,
      {
        source: args.org,
        selected: scanned.selected,
        scanned: scanned.entries.length,
        scanComplete: !scanned.incomplete,
        notScanned: scanned.notScanned,
        failed: scanned.failed,
        skipped: scanned.skipped,
      },
      scanned.topics,
    );
    process.exitCode = scanned.incomplete ? 2 : code;
  } else if (args.repoDirs.length > 0 || args.roots.length > 1) {
    process.exitCode = runTeam(args);
  } else {
    runSingle(args);
  }
}
