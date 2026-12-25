import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { parseConfigObject } from '../src/config.js';
import {
  buildTeamReport,
  renderMarkdown,
  renderTeamMarkdown,
  renderTeamTerminal,
  renderTerminal,
  score,
} from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(here, '..', '..', '..');
const CLI = path.join(here, '..', 'dist', 'cli.js');
const FIXTURES = path.join(REPO_ROOT, 'fixtures');
const REPORT_ONLY = JSON.stringify({ reportOnly: true });

let workspace: string;

function repo(group: string, name: string, level: number, config?: string): string {
  const dest = path.join(workspace, group, name);
  fs.cpSync(path.join(FIXTURES, `level-${level}`), dest, { recursive: true });
  fs.mkdirSync(path.join(dest, '.git'), { recursive: true });
  if (config !== undefined) fs.writeFileSync(path.join(dest, '.harness-score.json'), config);
  return dest;
}

function write(name: string, content: string): string {
  const file = path.join(workspace, name);
  fs.writeFileSync(file, content);
  return file;
}

/** An extra root nested past the depth limit, which makes the effective snapshot incomplete. */
function deepRoot(): string {
  const shared = path.join(workspace, 'deep');
  const nested = path.join(shared, ...Array.from({ length: 10 }, (_, i) => `d${i}`));
  fs.mkdirSync(nested, { recursive: true });
  fs.writeFileSync(path.join(nested, 'AGENTS.md'), '# Too deep\n');
  return shared;
}

function run(...args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

let before: string;
let after: string;
let legacy: string;
let service: string;

beforeAll(() => {
  workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-report-only-'));
  legacy = repo('before', 'legacy', 0, REPORT_ONLY);
  service = repo('before', 'service', 1);
  repo('after', 'legacy', 0, REPORT_ONLY);
  repo('after', 'service', 2);
  before = path.join(workspace, 'before');
  after = path.join(workspace, 'after');
});

afterAll(() => {
  fs.rmSync(workspace, { recursive: true, force: true });
});

describe('reportOnly configuration', () => {
  test('is an optional strict boolean', () => {
    expect(parseConfigObject({}, 'test')).not.toHaveProperty('reportOnly');
    expect(parseConfigObject({ reportOnly: false }, 'test').reportOnly).toBe(false);
    expect(parseConfigObject({ reportOnly: true }, 'test').reportOnly).toBe(true);
    for (const value of ['true', 1, null]) {
      expect(() => parseConfigObject({ reportOnly: value }, 'test')).toThrow('reportOnly must be a boolean');
    }
  });

  test('changes only the enforcement field, never the measured result', () => {
    const { enforcement, ...report } = score(legacy);
    const forced = score(legacy, { enforceMinLevel: true });
    const { root: _root, ...plain } = score(path.join(FIXTURES, 'level-0'));
    expect(enforcement).toEqual({ enforced: false, reason: 'report-only' });
    expect(forced.enforcement).toEqual({ enforced: true, reason: 'report-only-overridden' });
    expect(report).toMatchObject(plain);
    expect(score(service)).not.toHaveProperty('enforcement');
    expect(score(service, { enforceMinLevel: true })).not.toHaveProperty('enforcement');
  });
});

describe('single repository', () => {
  test.each(['maturity', 'effective'])('is reported but not enforced with the %s gate', (gate) => {
    const result = run(legacy, '--min-level', '2', '--gate', gate);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Minimum level: not enforced');
    expect(result.stderr).toContain(`${gate} L0 is below L2 — not enforced`);
    expect(run(legacy, '--min-level', '2', '--gate', gate, '--enforce-min-level').status).toBe(1);
    expect(run(service, '--min-level', '2', '--gate', gate).status).toBe(1);
  });

  test('--config replaces the repository file, and --enforce-min-level beats both', () => {
    const plain = write('plain.json', '{}');
    const advisory = write('advisory.json', REPORT_ONLY);
    expect(run(legacy, '--min-level', '2', '--config', plain).status).toBe(1);
    expect(run(service, '--min-level', '2', '--config', advisory).status).toBe(0);
    expect(run(service, '--min-level', '2', '--config', advisory, '--enforce-min-level').status).toBe(1);
  });

  test('Markdown and terminal name the policy, also when it is overridden', () => {
    expect(renderMarkdown(score(legacy))).toContain(
      '**Minimum level:** not enforced (the scan configuration sets reportOnly)',
    );
    const forced = score(legacy, { enforceMinLevel: true });
    expect(renderMarkdown(forced)).toContain('**Minimum level:** enforced (--enforce-min-level overrides');
    expect(renderTerminal(forced)).toContain('Minimum level: enforced (--enforce-min-level overrides');
    expect(renderMarkdown(score(service))).not.toContain('Minimum level');
  });
});

describe('team scan: legacy L0 with a new service, minimum L2', () => {
  test('fails for the service at L1 and names only it as a failure', () => {
    const result = run('--repos', before, '--min-level', '2', '--quiet');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('below L2 but not enforced (reportOnly): legacy (L0)');
    expect(result.stderr).toContain('1 of 1 enforced repositories below L2: service (L1)');
  });

  test.each(['maturity', 'effective'])('passes once the service reaches L2 (%s gate)', (gate) => {
    const result = run('--repos', after, '--min-level', '2', '--gate', gate, '--json');
    expect(result.status).toBe(0);
    const team = JSON.parse(result.stdout);
    expect(team.summary.levels).toEqual([1, 0, 1, 0, 0]);
    expect(team.summary.completeCount).toBe(2);
    expect(team.summary.lowestLevel).toBe(0);
    expect(team.repos[0].enforcement).toEqual({ enforced: false, reason: 'report-only' });
    expect(team.repos[1]).not.toHaveProperty('enforcement');
  });

  test('--enforce-min-level names both the legacy repository and the service at L1', () => {
    const forced = run('--repos', before, '--min-level', '2', '--enforce-min-level', '--quiet');
    expect(forced.status).toBe(1);
    expect(forced.stderr).toContain('2 of 2 repositories below L2: legacy (L0), service (L1)');
    expect(forced.stderr).not.toContain('not enforced');
  });

  test('--enforce-min-level and an explicit --config without the key enforce every repository', () => {
    const forced = run('--repos', after, '--min-level', '2', '--enforce-min-level');
    expect(forced.status).toBe(1);
    expect(forced.stdout).toContain('Report-only overridden: 1');
    expect(forced.stderr).toContain('1 of 2 repositories below L2: legacy (L0)');
    const plain = write('team-plain.json', '{}');
    expect(run('--repos', after, '--min-level', '2', '--config', plain).status).toBe(1);
    const advisory = write('team-advisory.json', REPORT_ONLY);
    expect(run('--repos', before, '--min-level', '2', '--config', advisory).status).toBe(0);
  });

  test('both renderers mark the repository and explain the marker', () => {
    const team = buildTeamReport([
      { path: 'legacy', report: score(legacy) },
      { path: 'service', report: score(service) },
    ]);
    const markdown = renderTeamMarkdown(team);
    expect(markdown).toMatch(/\| legacy \| L0 \w+ \(report-only\) \|/);
    expect(markdown).toMatch(/\| service \| L1 [^(|]+ \|/);
    expect(markdown).toContain('- Report-only: 1 (scan configuration sets reportOnly');
    expect(renderTeamTerminal(team)).toMatch(/legacy .*\(report-only\)/);
    expect(renderTeamTerminal(team)).toContain('Report-only: 1');
  });
});

describe('report-only never hides other failures', () => {
  test('invalid configuration exits 2 in both modes', () => {
    const typo = repo('invalid', 'typo', 0, JSON.stringify({ reportOnly: 'yes' }));
    const unknown = repo('invalid', 'unknown', 0, JSON.stringify({ reportOnly: true, reportonly: true }));
    expect(run(typo, '--min-level', '2').status).toBe(2);
    expect(run(unknown, '--min-level', '2').status).toBe(2);
    expect(run(legacy, typo, '--min-level', '2').status).toBe(2);
  });

  test('an incomplete gated scan exits 2 in both modes', () => {
    const config = JSON.stringify({
      reportOnly: true,
      gate: 'effective',
      extraRoots: [{ id: 'team', path: deepRoot() }],
    });
    const incomplete = repo('incomplete', 'legacy', 0, config);
    expect(run(incomplete, '--min-level', '2', '--quiet').status).toBe(2);
    const team = run(incomplete, service, '--gate', 'effective', '--quiet');
    expect(team.status).toBe(2);
    expect(team.stderr).toContain('scan is incomplete');
  });
});

/** Git Bash on Windows (`bash` there may be WSL, which cannot run the Windows Node). */
const BASH = process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash';
const hasBash = spawnSync(BASH, ['-c', 'exit 0']).status === 0;

describe.skipIf(!hasBash)('GitHub Action scan step', { timeout: 60_000 }, () => {
  /** Run the real script from action.yml with `npx` replaced by the built CLI (or by `stub`). */
  function action(cwd: string, env: Record<string, string>, stub?: string) {
    const metadata = fs.readFileSync(path.join(REPO_ROOT, 'action.yml'), 'utf8').replace(/\r\n/g, '\n');
    const body = metadata.match(/ {4}- id: scan\n[\s\S]*? {6}run: \|\n([\s\S]*?)\n {4}- id: baseline\n/)?.[1];
    if (!body) throw new Error('scan step not found in action.yml');
    const script = body.replace(/^ {8}/gm, '');
    const cli = `shift 2; "${process.execPath.replaceAll('\\', '/')}" "${CLI.replaceAll('\\', '/')}" "$@"`;
    const output = path.join(workspace, 'github-output');
    const summary = path.join(workspace, 'github-summary');
    fs.writeFileSync(output, '');
    fs.writeFileSync(summary, '');
    const file = write('action.sh', `npx() { ${stub ?? cli}; }\n${script}\n`);
    const result = spawnSync(BASH, [file.replaceAll('\\', '/')], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: summary,
        HS_BADGE: '',
        HS_CONFIG: '',
        HS_ENFORCE_MIN_LEVEL: 'false',
        HS_GATE: 'maturity',
        HS_INCLUDE_SYSTEM_HARNESS: 'false',
        HS_INCLUDE_USER_HARNESS: 'false',
        HS_MIN_LEVEL: '2',
        HS_REPORT: '',
        HS_SARIF: '',
        HS_VERSION: 'test',
        ...env,
      },
    });
    return {
      status: result.status,
      log: result.stdout + result.stderr,
      outputs: fs.readFileSync(output, 'utf8'),
      summary: fs.readFileSync(summary, 'utf8'),
    };
  }

  test.each(['maturity', 'effective'])('honors the CLI decision with the %s gate', (gate) => {
    const advisory = action(legacy, { HS_GATE: gate });
    expect(advisory.status).toBe(0);
    expect(advisory.log).toContain('::notice::');
    expect(advisory.outputs).toContain('level=0\n');
    expect(advisory.outputs).toContain('enforced=false\n');
    expect(advisory.summary).toContain('Report-only');

    const enforced = action(service, { HS_GATE: gate });
    expect(enforced.status).toBe(1);
    expect(enforced.outputs).toContain('enforced=true\n');
    expect(enforced.summary).not.toContain('Report-only');
  });

  test('enforce-min-level wins, reaches the report, and rejects unclear values', () => {
    const report = path.join(workspace, 'action-report.md');
    const forced = action(legacy, { HS_ENFORCE_MIN_LEVEL: 'true', HS_REPORT: report });
    expect(forced.status).toBe(1);
    expect(forced.outputs).toContain('enforced=true\n');
    expect(fs.readFileSync(report, 'utf8')).toContain('**Minimum level:** enforced');
    expect(action(legacy, { HS_ENFORCE_MIN_LEVEL: 'yes' }).status).toBe(2);
  });

  test.each(['L2', '2.0', '5', '-1', ''])('rejects min-level %j instead of passing', (level) => {
    const invalid = action(service, { HS_MIN_LEVEL: level });
    expect(invalid.status).toBe(2);
    expect(invalid.log).toContain('min-level must be an integer between 0 and 4');
  });

  test.each([' 2', '2\n'])('ignores whitespace around min-level %j', (level) => {
    expect(action(service, { HS_MIN_LEVEL: level }).status).toBe(1);
  });

  test('rejects an empty enforce-min-level, as an unset variable would send', () => {
    expect(action(legacy, { HS_ENFORCE_MIN_LEVEL: '' }).status).toBe(2);
  });

  test('stays enforced with a CLI that predates the field, and fails on its config error', () => {
    const { enforcement: _enforcement, ...old } = score(legacy);
    const json = write('old-report.json', JSON.stringify(old)).replaceAll('\\', '/');
    expect(action(legacy, {}, `cat "${json}"`).status).toBe(1);
    expect(action(legacy, {}, 'echo "unknown key" >&2; return 2').status).toBe(2);
  });
});
