/**
 * Scoring model 2: three questions about whether a repository shows the basic means to check a change.
 * The level is the number of "yes" answers, in any order. Model 1's checks still run and are reported as
 * recommendations; they do not count.
 *
 * The questions do not predict how well an agent will do: no file-visible property has been shown to.
 * @module
 */
import { indirectTestCommand } from './checks/ci-scripts.js';
import { TEST_FILE_RE } from './checks/sensors.js';
import type {
  CheckResult,
  LevelInfo,
  Report,
  ScanContext,
  Verification,
  VerificationAnswer,
} from './types.js';

export type ModelId = 1 | 2;

/** Folders whose test-like files say nothing about the repository's own tests. */
const NOT_OWN_RE =
  /(^|\/)(node_modules|vendor|vendored|third[-_]?party|examples?|samples?|fixtures?|testdata|templates?)\//i;
/** Snapshots, data and docs that sit in test folders are not tests. */
const NOT_CODE_RE =
  /(^|\/)__snapshots__\/|\.(snap|json|ya?ml|md|txt|csv|xml|html|svg|png|jpe?g|lock|toml|ini)$/i;
/** A file with any of these holds a test rather than only a test-like name. */
const TEST_CONTENT_RE =
  /\b(?:assert\w*|expect\w*|should\w*)\b|\b(?:it|test|describe|testthat|test_that|TEST(?:_F|_P)?)\s*[({'"]|\bdef\s+test|\bfunc\s+Test|@(?:Test|testset|test)\b|#\[(?:\w+::)?test\]|\bTestCase\b/;
const MAX_TEST_FILES = 200;

const DOC_RE =
  /^((README|CONTRIBUTING|AGENTS?|CLAUDE|GEMINI|DEVELOPMENT|DEVELOPING|DEVELOP|TESTING|HACKING)(\.[\w-]+)?\.(md|mdx|rst|txt|adoc)|\.github\/CONTRIBUTING\.md|docs?\/(development|developing|contributing|testing)\.(md|rst))$/i;
const DOC_COMMAND_RE =
  /(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\b(?:go|cargo|dotnet|swift|mix|dart|flutter|deno|bazel|zig\s+build)\s+test\b|\bcargo\s+nextest\b|\b(?:pytest|tox|nox|ctest|rspec|phpunit|vitest)\b(?=\s+\S|$)|-m\s+(?:unittest|pytest)\b|\bmake\s+(?:test|tests|check)\b|\bmvnw?\s+(?:\S+\s+)*(?:test|verify)\b|\bgradlew?\s+(?:\S+\s+)*(?:test|check)\b|\brake\s+(?:test|spec)\b|(?:^|\s)\.?\/?(?:scripts?|bin)\/[\w-]*test[\w.-]*|\bjest\b(?=\s+-|$)|\bPkg\.test\b|\bcomposer\s+(?:run\s+)?test\b|\bnode\s+--test\b/m;

/** CI steps whose content a static scan cannot read, so "no tests in CI" would be a guess. */
const OPAQUE_CI_RE =
  /uses[ \t]*:[ \t]*["']?[\w.-]+\/[\w.-]+\/\.github\/workflows\/|\bdocker(?:[ \t-]+compose)?[ \t]+(?:run|up|exec|build)\b|\b(?:python3?|bash|sh)[ \t]+[\w./-]+\.(?:py|sh)\b/;
const EXTERNAL_CI_RE = /(^|\/)(\.prow\.yaml|\.?zuul\.yaml|\.zuul\.d\/.+|OWNERS_ALIASES)$/;
const CI_FILE_RE =
  /(^|\/)\.(github|forgejo|gitea)\/workflows\/[^/]+\.ya?ml$|(^|\/)(\.gitlab-ci\.yml|azure-pipelines\.yml|\.travis\.yml|Jenkinsfile|bitbucket-pipelines\.yml)$|(^|\/)\.(circleci|buildkite)\//;

/** Where documented test commands are read from: fenced or inline code, indented blocks and `$ ` lines. */
function codeIn(content: string): string {
  const out: string[] = [];
  let fenced = false;
  for (const line of content.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || /^( {4}|\t|\s*\$\s)/.test(line)) out.push(line.replace(/^\s*\$\s/, ''));
    else for (const match of line.matchAll(/``?([^`]+)``?/g)) out.push(match[1]!);
  }
  return out.join('\n');
}

function testContent(ctx: ScanContext): { files: number; withContent: string | null } {
  const files = ctx.matching(TEST_FILE_RE).filter((f) => !NOT_OWN_RE.test(f) && !NOT_CODE_RE.test(f));
  const withContent = files.slice(0, MAX_TEST_FILES).find((f) => TEST_CONTENT_RE.test(ctx.read(f) ?? ''));
  return { files: files.length, withContent: withContent ?? null };
}

function realTests(
  ctx: ScanContext,
  passed: Set<string>,
  evidence: Map<string, string>,
): [VerificationAnswer, string] {
  const runner = passed.has('SNS-01');
  const { files, withContent } = testContent(ctx);
  if (runner && withContent) return ['yes', `${evidence.get('SNS-01')} Test content in ${withContent}.`];
  // Rust keeps unit tests inside source files, which have no test-like name.
  if (runner && /unit-test attribute/.test(evidence.get('SNS-01') ?? ''))
    return ['yes', evidence.get('SNS-01')!];
  if (withContent)
    return ['unknown', `Test files found (${withContent}), but no recognized way to run them.`];
  if (runner) {
    return [
      'no',
      files > 0
        ? 'Test-like files hold no test.'
        : 'A test runner is configured, but no test file was found.',
    ];
  }
  return ['no', 'No tests found.'];
}

function ciRunsTests(
  ctx: ScanContext,
  passed: Set<string>,
  evidence: Map<string, string>,
): [VerificationAnswer, string] {
  if (passed.has('CI-02')) return ['yes', evidence.get('CI-02')!];
  const ciFiles = ctx.matching(CI_FILE_RE);
  if (ciFiles.some((f) => OPAQUE_CI_RE.test(ctx.read(f) ?? ''))) {
    return ['unknown', 'CI calls a script, container or reusable workflow that the scan cannot follow.'];
  }
  if (ctx.matching(EXTERNAL_CI_RE).length > 0)
    return ['unknown', 'CI appears to run outside this repository.'];
  return ['no', evidence.get('CI-02') ?? 'No CI configuration.'];
}

function documentedCommand(ctx: ScanContext): [VerificationAnswer, string] {
  for (const file of ctx.matching(DOC_RE)) {
    const match = DOC_COMMAND_RE.exec(codeIn(ctx.read(file) ?? ''));
    if (match) return ['yes', `${file} shows "${match[0].trim()}".`];
  }
  return ['no', 'No test command in README, CONTRIBUTING or an agent instruction file.'];
}

export function verify(ctx: ScanContext, checks: CheckResult[]): Verification {
  const passed = new Set(checks.filter((c) => c.passed).map((c) => c.id));
  const evidence = new Map(checks.map((c) => [c.id, c.evidence]));
  const question = (id: string, title: string, [answer, why]: [VerificationAnswer, string]) => ({
    id,
    title,
    answer,
    evidence: why,
  });
  const questions = [
    question('tests', 'There are real tests', realTests(ctx, passed, evidence)),
    question('ci', 'CI runs them', ciRunsTests(ctx, passed, evidence)),
    question('documented', 'The test command is documented', documentedCommand(ctx)),
  ];
  // Safety is shown beside the level and never changes it.
  const alerts = checks
    .filter(
      (c) => ['HYG-03', 'HYG-04', 'HYG-06', 'HYG-08'].includes(c.id) && !c.passed && c.applicable !== false,
    )
    .map((c) => ({ id: c.id, title: c.title, evidence: c.evidence }));
  return { questions, alerts };
}

export function verificationLevel(verification: Verification): LevelInfo {
  const yes = verification.questions.filter((q) => q.answer === 'yes').length;
  const unknown = verification.questions.some((q) => q.answer === 'unknown');
  return {
    index: yes,
    name: `${unknown ? 'at least ' : ''}${yes} of ${verification.questions.length} checks`,
    nextLevelGaps: verification.questions
      .filter((q) => q.answer !== 'yes')
      .map((q) => `${q.title}: ${q.evidence}`),
    capped: false,
    capReason: undefined,
  };
}

export function reportModel(report: { model?: number }): ModelId {
  return report.model === 2 ? 2 : 1;
}

/** Throws when two reports were scored with different models: their points and levels are not comparable. */
export function assertSameModel(baseline: Pick<Report, 'model'>, current: Pick<Report, 'model'>): void {
  const a = reportModel(baseline);
  const b = reportModel(current);
  if (a !== b) {
    throw new Error(
      `the baseline was scored with model ${a} and this run uses model ${b}; re-run with --model ${a}, or save a new baseline with --model ${b}.`,
    );
  }
}
