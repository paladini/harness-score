import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { SCHEMA_BASE_URL, SCHEMA_VERSION } from '../src/index.js';
import { orgReportDocument, teamDiffDocument } from '../src/json-documents.js';
import type { TeamReport } from '../src/team.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, '..', 'dist', 'cli.js');
const SCHEMAS = path.join(here, '..', 'schemas', `v${SCHEMA_VERSION}`);
const FIXTURES = path.join(here, '..', '..', '..', 'fixtures');

type Json = Record<string, unknown>;

function run(args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

function runJson(args: string[]): Json {
  const result = run([...args, '--json', '--quiet']);
  expect(result.status, `${args.join(' ')}: ${result.stderr}`).toBe(0);
  return JSON.parse(result.stdout) as Json;
}

const schemaFiles = fs.readdirSync(SCHEMAS).filter((f) => f.endsWith('.schema.json'));
const loose = new Map(
  schemaFiles.map((f) => [f, JSON.parse(fs.readFileSync(path.join(SCHEMAS, f), 'utf8'))]),
);

/** Same schemas, but every object that lists `properties` rejects any other key: this is what catches drift. */
function strictCopy(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictCopy);
  if (!node || typeof node !== 'object') return node;
  const copy: Json = {};
  for (const [key, value] of Object.entries(node))
    copy[key] = key === 'properties' ? value : strictCopy(value);
  if (copy.properties && typeof copy.properties === 'object') {
    copy.properties = Object.fromEntries(
      Object.entries(copy.properties as Json).map(([k, v]) => [k, strictCopy(v)]),
    );
    if (copy.additionalProperties === undefined) copy.additionalProperties = false;
  }
  return copy;
}

function validator(strict: boolean) {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  for (const [file, schema] of loose) {
    // The snapshot is a team report plus one key, so it is only checked loosely here and strictly in its own test.
    ajv.addSchema(strict && file !== 'team-snapshot.schema.json' ? strictCopy(schema) : schema);
  }
  return (file: string, value: unknown) => {
    const validate = ajv.getSchema(`${SCHEMA_BASE_URL}/${file}`);
    if (!validate) throw new Error(`no schema ${file}`);
    const ok = validate(value);
    return { ok, errors: ok ? [] : (validate.errors ?? []).slice(0, 8) };
  };
}

describe('JSON contract: schemas', () => {
  test('every schema is published under the versioned base URL', () => {
    for (const [file, schema] of loose) expect(schema.$id).toBe(`${SCHEMA_BASE_URL}/${file}`);
    expect([...loose.keys()].sort()).toEqual([
      'agent-recheck.schema.json',
      'agent-score.schema.json',
      'check-explanation.schema.json',
      'check-list.schema.json',
      'init-result.schema.json',
      'org-report.schema.json',
      'report-diff.schema.json',
      'report.schema.json',
      'team-diff.schema.json',
      'team-report.schema.json',
      'team-snapshot.schema.json',
    ]);
  });

  test('every schema compiles as JSON Schema 2020-12', () => {
    const check = validator(false);
    for (const file of loose.keys()) expect(() => check(file, {})).not.toThrow();
  });
});

describe('JSON contract: real output validates against the strict schemas', () => {
  const check = validator(true);
  const looseCheck = validator(false);
  let work: string;
  let repo: string;
  let repos: string;

  function expectValid(file: string, value: unknown) {
    const result = check(file, value);
    expect(result.errors, `${file}: ${JSON.stringify(result.errors, null, 2)}`).toEqual([]);
  }

  beforeAll(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-contract-'));
    repo = path.join(work, 'repo');
    fs.mkdirSync(repo);
    fs.writeFileSync(
      path.join(repo, 'AGENTS.md'),
      '# Repo\n\nUse pnpm for everything. Indent with 2 spaces.\n\nSee [guide](./docs/missing.md) and `src/nowhere.ts`.\n',
    );
    fs.writeFileSync(
      path.join(repo, 'CLAUDE.md'),
      '# Repo\n\nUse npm for everything. Indent with 4 spaces.\n',
    );
    fs.writeFileSync(
      path.join(repo, 'package.json'),
      JSON.stringify({ name: 'x', packageManager: 'pnpm@9.0.0' }),
    );
    fs.writeFileSync(
      path.join(repo, '.harness-score.json'),
      JSON.stringify({ rules: { 'CTX-07': 'off', 'HYG-05': 'off' } }),
    );
    repos = path.join(work, 'repos');
    for (const name of ['level-1', 'level-3']) {
      const dest = path.join(repos, name);
      fs.cpSync(path.join(FIXTURES, name), dest, { recursive: true });
      fs.mkdirSync(path.join(dest, '.git'));
    }
  });
  afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

  test('single report, with and without the optional sections', () => {
    const plain = runJson([repo]);
    expectValid('report.schema.json', plain);
    expect(plain.schemaVersion).toBe(SCHEMA_VERSION);
    expect(plain.kind).toBe('report');
    const full = runJson([repo, '--references', '--conflicts']);
    expectValid('report.schema.json', full);
    expect((full.conflicts as { findings: unknown[] }).findings.length).toBeGreaterThan(0);
    expect(
      (full.references as { summary: { byState: Record<string, number> } }).summary.byState.inconsistent,
    ).toBeGreaterThan(0);
  });

  test('policy section, waived and violated', () => {
    const dir = fs.mkdtempSync(path.join(work, 'pol-'));
    fs.cpSync(path.join(FIXTURES, 'level-2'), dir, { recursive: true });
    const waiver = {
      check: 'HKS-01',
      reason: 'Sandbox blocks hooks',
      owner: 'platform',
      expires: '2027-03-31',
    };
    fs.writeFileSync(path.join(dir, '.harness-score.json'), JSON.stringify({ waivers: [waiver] }));
    const policyFile = path.join(work, 'pol.json');
    fs.writeFileSync(
      policyFile,
      JSON.stringify({ name: 'Acme', require: ['HKS-01'], minLevel: 1, maxWaiverDays: 400 }),
    );
    const ok = runJson([dir, '--policy', policyFile, '--as-of', '2027-01-01']);
    expectValid('report.schema.json', ok);
    expect((ok.policy as { passed: boolean }).passed).toBe(true);
    const bad = run([dir, '--policy', policyFile, '--as-of', '2027-06-01', '--json', '--quiet']);
    expect(bad.status).toBe(1);
    const doc = JSON.parse(bad.stdout) as Json;
    expectValid('report.schema.json', doc);
    const v = (doc.policy as { violations: Array<{ id: string; fix: string; docsUrl: string }> }).violations;
    expect(v[0]?.id).toBe('required-failing:HKS-01');
    expect(v[0]?.fix).toContain('waiver');
    expect(v[0]?.docsUrl).toContain('#policies-and-waivers');
    expect(JSON.parse(run([repo, '--json', '--quiet']).stdout).policy).toBeUndefined();
  });

  test('per-package scores, alone and in a team report', () => {
    const mono = path.join(work, 'mono');
    fs.mkdirSync(path.join(mono, 'packages', 'a', 'src'), { recursive: true });
    fs.mkdirSync(path.join(mono, '.git'));
    fs.writeFileSync(path.join(mono, 'package.json'), JSON.stringify({ workspaces: ['packages/*'] }));
    fs.writeFileSync(path.join(mono, 'AGENTS.md'), '# Mono\n\nRun npm test.\n');
    fs.writeFileSync(path.join(mono, 'packages', 'a', 'package.json'), JSON.stringify({ name: 'a' }));
    fs.writeFileSync(path.join(mono, 'packages', 'a', 'src', 'index.ts'), 'export {};\n');
    expect(runJson([mono]).packages).toBeUndefined();
    const withPackages = runJson([mono, '--packages']);
    expectValid('report.schema.json', withPackages);
    expect(
      (withPackages.packages as { packages: Array<{ origins: Record<string, string> }> }).packages[0]!
        .origins,
    ).toHaveProperty('CTX-01', 'inherited');
    const none = runJson([repo, '--packages']);
    expectValid('report.schema.json', none);
    const teamRoot = path.join(work, 'team-mono');
    fs.cpSync(mono, path.join(teamRoot, 'mono'), { recursive: true });
    const team = runJson(['--repos', teamRoot, '--packages']);
    expectValid('team-report.schema.json', team);
    expect((team.repos as Array<{ packages?: { count: number } }>)[0]!.packages?.count).toBe(1);
  });

  test('report with --verify validates against the strict schema and keeps the score', () => {
    const work2 = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-contract-verify-'));
    try {
      fs.writeFileSync(
        path.join(work2, 'package.json'),
        JSON.stringify({ scripts: { test: 'node -e "process.exit(0)"', lint: 'node -e "process.exit(3)"' } }),
      );
      fs.mkdirSync(path.join(work2, '.claude'));
      fs.writeFileSync(
        path.join(work2, '.claude', 'settings.json'),
        JSON.stringify({
          hooks: {
            PreToolUse: [
              { matcher: 'Bash', hooks: [{ type: 'command', command: 'node leaky.cjs # rm -rf' }] },
            ],
          },
        }),
      );
      fs.writeFileSync(path.join(work2, 'leaky.cjs'), 'process.stdin.resume();');
      const plain = runJson([work2]);
      const verified = runJson([work2, '--verify', '--yes']);
      expectValid('report.schema.json', verified);
      const { verify, ...rest } = verified as Json & { verify: { findings: { id: string }[] } };
      expect(rest).toEqual(plain);
      expect(verify.findings.map((f) => f.id).sort()).toEqual([
        'verify-command-failed',
        'verify-gate-misses-risky-call',
      ]);
    } finally {
      fs.rmSync(work2, { recursive: true, force: true });
    }
  });

  test('scan.exclude section', () => {
    const dir = fs.mkdtempSync(path.join(work, 'exc-'));
    fs.cpSync(path.join(FIXTURES, 'level-2'), dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, '.harness-score.json'),
      JSON.stringify({ scan: { exclude: ['README.md'] } }),
    );
    const doc = runJson([dir]);
    expectValid('report.schema.json', doc);
    const exclude = (doc.scan as { exclude: { paths: string[]; changedChecks: Array<{ id: string }> } })
      .exclude;
    expect(exclude.paths).toEqual(['README.md']);
    expect(exclude.changedChecks.map((c) => c.id)).toEqual(['CTX-07']);
    expect((runJson([repo]).scan as { exclude?: unknown }).exclude).toBeUndefined();
  });

  test('team report with scanExclude', () => {
    const root = path.join(work, 'team-exc');
    fs.cpSync(path.join(FIXTURES, 'level-2'), path.join(root, 'a'), { recursive: true });
    fs.mkdirSync(path.join(root, 'a', '.git'));
    fs.writeFileSync(
      path.join(root, 'a', '.harness-score.json'),
      JSON.stringify({ scan: { exclude: ['README.md'] } }),
    );
    const team = runJson(['--repos', root]);
    expectValid('team-report.schema.json', team);
    expect((team.repos as Array<{ scanExclude?: { count: number } }>)[0]?.scanExclude?.count).toBe(1);
  });

  test.each(['level-0', 'level-2', 'level-4'])('fixture %s', (fixture) => {
    expectValid('report.schema.json', runJson([path.join(FIXTURES, fixture)]));
  });

  test('effective scope report', () => {
    expectValid('report.schema.json', runJson([repo, '--scope', 'user', '--gate', 'effective']));
  });

  test('report with --diff', () => {
    const baseline = path.join(work, 'baseline.json');
    fs.writeFileSync(baseline, JSON.stringify(runJson([path.join(FIXTURES, 'level-1')])));
    const diff = runJson([path.join(FIXTURES, 'level-3'), '--diff', baseline]);
    expect(diff.kind).toBe('report-diff');
    expectValid('report-diff.schema.json', diff);
  });

  test('a baseline written before schemaVersion existed is still accepted and passed through', () => {
    const baseline = path.join(work, 'old-baseline.json');
    const old = runJson([path.join(FIXTURES, 'level-1')]);
    delete old.schemaVersion;
    delete old.kind;
    fs.writeFileSync(baseline, JSON.stringify(old));
    const diff = runJson([path.join(FIXTURES, 'level-3'), '--diff', baseline]);
    expectValid('report-diff.schema.json', diff);
    expect((diff.baseline as Json).schemaVersion).toBeUndefined();
  });

  test('org report: a complete and a partial run validate against the strict schema', () => {
    const team = runJson(['--repos', repos]) as unknown as TeamReport;
    const base = {
      source: 'acme',
      selected: 3,
      scanned: 3,
      scanComplete: true,
      notScanned: [],
      failed: [],
      skipped: [],
    };
    const complete = orgReportDocument(team, base);
    expectValid('org-report.schema.json', complete as unknown as Json);
    const partial = orgReportDocument(team, {
      ...base,
      scanned: 1,
      scanComplete: false,
      notScanned: ['acme/c'],
      failed: [{ repo: 'acme/b', message: 'too big' }],
      skipped: [{ repo: 'acme/old', reason: 'archived' }],
    });
    expectValid('org-report.schema.json', partial as unknown as Json);
    expect(partial.scanComplete).toBe(false);
    expect(looseCheck('org-report.schema.json', { ...complete, kind: 'team' }).ok).toBe(false);
  });

  test('org team-diff carries coverage and validates; a plain team-diff does not', () => {
    const team = runJson(['--repos', repos]) as unknown as TeamReport;
    const coverage = {
      source: 'acme',
      selected: 2,
      scanned: 1,
      scanComplete: false,
      notScanned: ['acme/b'],
      failed: [],
      skipped: [],
    };
    const diff = { baselineTool: 'x', currentTool: 'x', maturityModelChanged: false } as never;
    const doc = teamDiffDocument(team, {}, diff, coverage);
    expect(doc).toMatchObject({ org: 'acme', scanComplete: false, coverage: { notScanned: ['acme/b'] } });
    expect(teamDiffDocument(team, {}, diff)).not.toHaveProperty('coverage');
  });

  test('team report, grouped team report, snapshot and team diff', () => {
    const team = runJson(['--repos', repos]);
    expect(team.kind).toBe('team');
    expectValid('team-report.schema.json', team);

    const teams = path.join(work, 'teams.json');
    fs.writeFileSync(teams, JSON.stringify({ teams: { A: ['level-1'], B: ['level-3', 'ghost'] } }));
    expectValid('team-report.schema.json', runJson(['--repos', repos, '--teams', teams]));

    const history = path.join(work, 'history');
    fs.mkdirSync(history);
    fs.writeFileSync(
      path.join(history, '2020-01-01.json'),
      JSON.stringify({ recordedAt: '2020-01-01', ...team }),
    );
    const withHistory = runJson(['--repos', repos, '--history', history]);
    expect(withHistory.kind).toBe('team-diff');
    expectValid('team-diff.schema.json', withHistory);

    const snapshot = JSON.parse(
      fs.readFileSync(path.join(history, `${new Date().toISOString().slice(0, 10)}.json`), 'utf8'),
    );
    expect(looseCheck('team-snapshot.schema.json', snapshot).ok).toBe(true);
    const { recordedAt, ...asTeam } = snapshot;
    expect(recordedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expectValid('team-report.schema.json', asTeam);
  });

  test('init preview and check explanations', () => {
    expectValid(
      'init-result.schema.json',
      JSON.parse(run(['init', path.join(FIXTURES, 'level-1'), '--json']).stdout),
    );
    expectValid('check-list.schema.json', JSON.parse(run(['--list-checks', '--json']).stdout));
    expectValid('check-explanation.schema.json', JSON.parse(run(['explain', 'CTX-01', '--json']).stdout));
  });

  test('MCP tool results are contract documents', async () => {
    const { callTool } = await import('../src/mcp/tools.js');
    const text = (r: ReturnType<typeof callTool>) => JSON.parse(r?.content[0]?.text ?? '{}');
    for (const dir of [repo, path.join(FIXTURES, 'level-3')]) {
      const scored = text(callTool(dir, 'harness_score', { limit: 10 }));
      expectValid('agent-score.schema.json', scored);
      expectValid(
        'agent-recheck.schema.json',
        text(callTool(dir, 'harness_recheck', { baseline: scored.baseline })),
      );
    }
    // A baseline from a different catalog size is flagged and never reports phantom regressions.
    const older = Buffer.from(JSON.stringify({ l: 0, e: 1, m: 50, f: ['CTX-01'] })).toString('base64url');
    const changed = text(callTool(repo, 'harness_recheck', { baseline: older }));
    expectValid('agent-recheck.schema.json', changed);
    expect(changed.maturityModelChanged).toBe(true);
    expect(changed.checksChanged.every((c: { change: string }) => c.change === 'newly-passing')).toBe(true);
    const viaCli = JSON.parse(run(['explain', 'CTX-01', '--json']).stdout);
    expect(text(callTool(repo, 'harness_explain_check', { id: 'ctx01' }))).toEqual(viaCli);
    expect(text(callTool(repo, 'harness_score', {})).customized).toBe(true);
  });

  test('strict validation really rejects an undeclared field, loose validation accepts it', () => {
    const report = runJson([path.join(FIXTURES, 'level-2')]);
    const extended = { ...report, futureField: 1, level: { ...(report.level as Json), futureField: true } };
    expect(check('report.schema.json', extended).ok).toBe(false);
    expect(looseCheck('report.schema.json', extended).ok).toBe(true);
  });

  test('schemaVersion is checked, not decorative', () => {
    const report = runJson([path.join(FIXTURES, 'level-2')]);
    expect(looseCheck('report.schema.json', { ...report, schemaVersion: 2 }).ok).toBe(false);
    const { schemaVersion: _drop, ...without } = report;
    expect(looseCheck('report.schema.json', without).ok).toBe(false);
  });
});

describe('JSON contract: the fix field', () => {
  let work: string;
  beforeAll(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-fix-'));
    fs.writeFileSync(path.join(work, '.harness-score.json'), JSON.stringify({ rules: { 'CTX-07': 'off' } }));
  });
  afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

  test('is present exactly on failed, applicable checks that are not switched off', () => {
    const report = runJson([work]) as unknown as {
      checks: Array<{ id: string; passed: boolean; applicable: boolean; severity: string; fix?: string }>;
    };
    const failing = report.checks.filter((c) => !c.passed && c.applicable && c.severity !== 'off');
    expect(failing.length).toBeGreaterThan(10);
    for (const check of report.checks) {
      if (failing.includes(check)) expect(check.fix, check.id).toMatch(/\S{3}/);
      else expect(check.fix, check.id).toBeUndefined();
    }
    expect(report.checks.find((c) => c.id === 'CTX-07')?.fix).toBeUndefined();
  });

  test('is a template: identical across two runs', () => {
    expect(run([work, '--json']).stdout).toBe(run([work, '--json']).stdout);
  });
});

describe('JSON contract: documents from a newer tool', () => {
  let work: string;
  beforeAll(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-newer-'));
  });
  afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

  test('--diff names the newer schemaVersion and exits 2, for a report and a team report', () => {
    const report = { ...runJson([path.join(FIXTURES, 'level-1')]), schemaVersion: 99 };
    const reportFile = path.join(work, 'report.json');
    fs.writeFileSync(reportFile, JSON.stringify(report));
    const single = run([path.join(FIXTURES, 'level-3'), '--diff', reportFile, '--quiet']);
    expect(single.status).toBe(2);
    expect(single.stderr).toContain('newer harness-score (schemaVersion 99');
    expect(single.stderr).toContain('Upgrade harness-score or regenerate');

    const repos = path.join(work, 'repos');
    fs.cpSync(path.join(FIXTURES, 'level-1'), path.join(repos, 'a'), { recursive: true });
    fs.mkdirSync(path.join(repos, 'a', '.git'));
    const team = { ...runJson(['--repos', repos]), schemaVersion: 2 };
    const teamFile = path.join(work, 'team.json');
    fs.writeFileSync(teamFile, JSON.stringify(team));
    const viaDiff = run(['--repos', repos, '--diff', teamFile, '--quiet']);
    expect(viaDiff.status).toBe(2);
    expect(viaDiff.stderr).toContain('newer harness-score (schemaVersion 2');
  });

  test('--history skips a snapshot from a newer tool with a warning and still succeeds', () => {
    const repos = path.join(work, 'repos');
    const history = path.join(work, 'history');
    fs.mkdirSync(history);
    const team = runJson(['--repos', repos]);
    fs.writeFileSync(
      path.join(history, '2020-01-01.json'),
      JSON.stringify({ recordedAt: '2020-01-01', ...team, schemaVersion: 2 }),
    );
    const result = run(['--repos', repos, '--history', history, '--json', '--quiet']);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('skipped');
    expect(result.stderr).toContain('newer harness-score');
    expect(JSON.parse(result.stdout).kind).toBe('team');
  });
});

describe('JSON contract: promises the schemas make', () => {
  const SRC = path.join(here, '..', 'src');

  /** The quoted literals of `type <name> = 'a' | 'b'` or `<field>: 'a' | 'b'` in a source file. */
  function literals(file: string, declaration: string): string[] {
    const text = fs.readFileSync(path.join(SRC, file), 'utf8');
    const start = text.indexOf(declaration);
    expect(start, `${declaration} in ${file}`).toBeGreaterThanOrEqual(0);
    const end = text.indexOf(';', start);
    return [...text.slice(start, end).matchAll(/'([^']+)'/g)].map((m) => m[1]!).sort();
  }

  function enumAt(schemaFile: string, pointer: string[]): string[] {
    let node: any = loose.get(schemaFile);
    for (const key of pointer) node = node[key];
    expect(node.enum, `${schemaFile} ${pointer.join('/')}`).toBeDefined();
    return [...node.enum].sort();
  }

  test.each([
    [
      'config.ts',
      'type Severity =',
      'report.schema.json',
      ['$defs', 'checkResult', 'properties', 'severity'],
    ],
    ['config.ts', 'type GateMode =', 'report.schema.json', ['properties', 'gate']],
    [
      'types.ts',
      'type ScanVerdictStatus =',
      'report.schema.json',
      ['$defs', 'verdict', 'properties', 'status'],
    ],
    ['types.ts', 'reason: ', 'report.schema.json', ['properties', 'enforcement', 'properties', 'reason']],
    ['references/types.ts', 'type ReferenceState =', 'report.schema.json', ['$defs', 'byState']],
    [
      'init/run.ts',
      'type FileAction =',
      'init-result.schema.json',
      ['properties', 'files', 'items', 'properties', 'action'],
    ],
    [
      'team-diff.ts',
      'type TeamRepoChange =',
      'team-diff.schema.json',
      ['$defs', 'teamDiff', 'properties', 'repos', 'items', 'properties', 'change'],
    ],
    [
      'diff.ts',
      'change: ',
      'report-diff.schema.json',
      ['$defs', 'reportDiff', 'properties', 'checksChanged', 'items', 'properties', 'change'],
    ],
  ] as const)('closed enum in %s (%s) equals the schema', (file, declaration, schemaFile, pointer) => {
    let expected = literals(file, declaration);
    if (declaration === 'type ReferenceState =') {
      const props = (loose.get(schemaFile) as any).$defs.byState.properties;
      expect(Object.keys(props).sort()).toEqual(expected);
      return;
    }
    if (declaration === 'reason: ') expected = literals(file, "reason: 'report-only'");
    expect(enumAt(schemaFile, [...pointer])).toEqual(expected);
  });

  test('checks come in catalog order, as the contract page says', async () => {
    const { ALL_CHECKS } = await import('../src/index.js');
    const report = runJson([path.join(FIXTURES, 'level-2')]) as unknown as { checks: Array<{ id: string }> };
    expect(report.checks.map((c) => c.id)).toEqual(ALL_CHECKS.map((c) => c.id));
  });

  test('the contract page lists every open-set field it promises', () => {
    const page = fs.readFileSync(
      path.join(here, '..', '..', '..', 'docs', 'reference', 'json-contract.md'),
      'utf8',
    );
    for (const open of [
      'dimensions[].id',
      'detectedHarnesses',
      'reasonCode',
      'sourceArtifactKind',
      'policy.asOf',
    ])
      expect(page, open).toContain(open);
  });
});
