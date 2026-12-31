import type { Check, ScanContext } from '../types.js';
import { gatingCommandSegments, safeJsonParse } from '../util.js';
import { indirectTestCommand } from './ci-scripts.js';
import { expandCiWithComposerScripts } from './composer.js';
import { TEST_FILE_RE } from './sensors.js';

// Every provider is matched depth-independently: in a workspace layout the
// agent harness lives in a control repo at the root and the code repos are
// subfolders, each carrying its own pipeline file. Matching only at depth 0
// scored those repos 0/14 on CI while the harness itself was complete.
const WORKFLOW_RE = /(^|\/)\.(github|forgejo|gitea)\/workflows\/[^/]+\.(yml|yaml)$/;
const BUILDKITE_RES = [/(^|\/)\.?buildkite\/pipeline\.(yml|yaml)$/, /(^|\/)buildkite\.(yml|yaml)$/];
const TRAVIS_RE = /(^|\/)\.travis\.yml$/;
/** Woodpecker reads `.woodpecker/*.{yml,yaml}` (no subfolders) or one root file; Drone reads `.drone.yml`. */
const WOODPECKER_DRONE_RES = [
  /(^|\/)\.woodpecker\/[^/]+\.(yml|yaml)$/,
  /(^|\/)\.woodpecker\.(yml|yaml)$/,
  /(^|\/)\.drone\.yml$/,
];
/** Default file name; matched at the root only, since `cloudbuild.yaml` elsewhere may be any YAML. */
const CLOUDBUILD_ROOT_RE = /^cloudbuild\.(yml|yaml)$/;
/** Configs under a `cloudbuild/` directory, at any depth (a sub-repository's own pipeline). */
const CLOUDBUILD_DIR_RE = /(^|\/)cloudbuild\/.+\.(yml|yaml)$/;
/**
 * Main config names lefthook loads (https://lefthook.dev/configuration/):
 * `lefthook.<ext>` and `.lefthook.<ext>` at the root, and only the undotted
 * `lefthook.<ext>` under `.config/`.
 */
const LEFTHOOK_CONFIGS = ['yml', 'yaml', 'toml', 'json', 'jsonc'].flatMap((ext) => [
  `lefthook.${ext}`,
  `.lefthook.${ext}`,
  `.config/lefthook.${ext}`,
]);
/** GitLab's docs show local includes under `/.gitlab-ci/` (https://docs.gitlab.com/ci/yaml/includes/). */
const GITLAB_RES = [/(^|\/)\.gitlab-ci\.yml$/, /(^|\/)\.gitlab-ci\/.+\.(yml|yaml)$/];
const AZURE_RES = [/(^|\/)azure-pipelines\.yml$/];
const CIRCLECI_RE = /(^|\/)\.circleci\/config\.yml$/;
const JENKINS_RE = /(^|\/)Jenkinsfile$/;
const SEMAPHORE_RE = /(^|\/)\.semaphore\/[^/]+\.(yml|yaml)$/;
const APPVEYOR_RE = /(^|\/)\.?appveyor\.(yml|yaml)$/;
const CIRRUS_RE = /(^|\/)\.cirrus\.yml$/;
const CODEFRESH_RE = /(^|\/)codefresh\.(yml|yaml)$/;
const OTHER_CI_RES = [
  ...GITLAB_RES,
  ...AZURE_RES,
  CIRCLECI_RE,
  JENKINS_RE,
  SEMAPHORE_RE,
  APPVEYOR_RE,
  CIRRUS_RE,
  CODEFRESH_RE,
  /(^|\/)bitbucket-pipelines\.yml$/,
  CLOUDBUILD_DIR_RE,
  CLOUDBUILD_ROOT_RE,
  TRAVIS_RE,
  ...WOODPECKER_DRONE_RES,
  ...BUILDKITE_RES,
];

function ciFiles(ctx: ScanContext): string[] {
  return [...new Set([WORKFLOW_RE, ...OTHER_CI_RES].flatMap((re) => ctx.matching(re)))];
}

function jsonObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function nodeTestRemediation(ctx: ScanContext): string | undefined {
  const packageContent = ctx.read('package.json');
  if (!packageContent) return undefined;

  const manifest = jsonObject(safeJsonParse(packageContent));
  const scripts = jsonObject(manifest?.scripts);
  if (typeof scripts?.test !== 'string' || scripts.test.trim() === '') return undefined;

  const declaredManager =
    typeof manifest?.packageManager === 'string'
      ? /^(npm|pnpm|yarn|bun)(?:@|$)/.exec(manifest.packageManager)?.[1]
      : undefined;
  const lockfiles = [
    ['npm', 'package-lock.json'],
    ['npm', 'npm-shrinkwrap.json'],
    ['pnpm', 'pnpm-lock.yaml'],
    ['yarn', 'yarn.lock'],
    ['bun', 'bun.lock'],
    ['bun', 'bun.lockb'],
  ] as const;
  const lockfileManagers = [...new Set(lockfiles.filter(([, file]) => ctx.has(file)).map(([name]) => name))];
  const manager = declaredManager ?? (lockfileManagers.length === 1 ? lockfileManagers[0] : undefined);
  const command = manager ? `${manager} run test` : undefined;

  return command
    ? `For this Node.js repo, configure a pre-commit hook to run the existing test script (${command}) when it is fast enough; use lint-staged for quick checks scoped to staged files.`
    : 'For this Node.js repo, configure a pre-commit hook to run its existing test script with the package manager your team uses when it is fast enough; use lint-staged for quick checks scoped to staged files.';
}

const CI_COMMAND_KEYS = {
  workflow: ['run'],
  gitlab: ['script', 'before_script', 'after_script'],
  azure: ['script', 'bash', 'pwsh', 'powershell', 'command', 'customCommand'],
  bitbucket: ['script', 'after-script'],
  cloudbuild: ['args', 'entrypoint', 'script'],
  buildkite: ['command', 'commands'],
  // Install phases are left out: they name test and lint tools without running them.
  // after_* phases too: their exit code does not change the build result.
  travis: ['before_script', 'script'],
  woodpeckerDrone: ['commands'],
  semaphore: ['commands'],
  // AppVeyor runs only the phases below; `install` and `deploy_script` name tools without gating.
  appveyor: ['before_test', 'test_script', 'build_script', 'before_build'],
  cirrus: ['script', 'test_script', 'lint_script', 'build_script'],
  codefresh: ['commands'],
} as const;

/**
 * Extraction is a pure function of the file text and the keys, and per-package scoring re-reads the same shared
 * workflow files for every package, so results are remembered by exact content.
 */
const extractionCache = new Map<string, Map<string, string>>();
const EXTRACTION_CACHE_LIMIT = 2048;

function memoized(kind: string, content: string, compute: () => string): string {
  let byContent = extractionCache.get(kind);
  if (!byContent) {
    byContent = new Map();
    extractionCache.set(kind, byContent);
  }
  const cached = byContent.get(content);
  if (cached !== undefined) return cached;
  const value = compute();
  if (byContent.size >= EXTRACTION_CACHE_LIMIT) byContent.clear();
  byContent.set(content, value);
  return value;
}

/**
 * Failure-neutralising settings: a test/lint command under one of these
 * cannot turn CI red, so it is not evidence for CI-02/CI-03. Only a literal
 * `true` neutralises — an expression (`${{ matrix.experimental }}`) may be
 * false for the runs that matter, so those commands still count.
 */
interface NeutraliserSpec {
  keys: readonly string[];
  /**
   * GitLab: a job's own `allow_failure` overrides the `default:` block, so
   * the nearest enclosing setting decides. GitHub/Buildkite have no such
   * override (a job-level `continue-on-error: true` keeps the workflow
   * green whatever a step says), so any enclosing `true` neutralises.
   */
  nearestWins?: boolean;
  /** Top-level block whose setting every job inherits (GitLab `default:`). */
  defaultBlockKey?: string;
}

const NEUTRALISERS = {
  workflow: { keys: ['continue-on-error'] },
  gitlab: { keys: ['allow_failure'], nearestWins: true, defaultBlockKey: 'default' },
  buildkite: { keys: ['soft_fail'] },
} as const satisfies Record<string, NeutraliserSpec>;

interface YamlBlock {
  id: number;
  key?: string;
}

/**
 * For each line, the chain of enclosing YAML blocks (mapping keys and list
 * items), outermost first. A list item is its own block so sibling steps do
 * not share one: `- run: x` and the `continue-on-error:` under it belong to
 * the item, the next `- run: y` belongs to a different item.
 */
function yamlAncestors(lines: readonly string[]): YamlBlock[][] {
  const stack: (YamlBlock & { indent: number })[] = [];
  let nextId = 0;
  return lines.map((line) => {
    if (line.trim() === '' || line.trimStart().startsWith('#')) return [...stack];
    const indent = line.match(/^\s*/)?.[0].length ?? 0;
    const dash = /^\s*-(?:\s|$)/.test(line);
    if (dash) {
      while (stack.length > 0 && stack[stack.length - 1]!.indent >= indent) stack.pop();
      stack.push({ id: nextId++, indent });
    }
    // A key on a dash line (`- run: x`) sits one level inside the item.
    const effective = dash ? indent + 2 : indent;
    while (stack.length > 0 && stack[stack.length - 1]!.indent >= effective) stack.pop();
    const ancestors = [...stack];
    const key = /^\s*(?:-\s*)?([A-Za-z0-9_-]+)\s*:/.exec(line)?.[1];
    stack.push({ id: nextId++, indent: effective, ...(key ? { key } : {}) });
    return ancestors;
  });
}

/** Line indexes whose command is neutralised by an enclosing setting. */
function neutralisedLines(lines: readonly string[], spec: NeutraliserSpec): Set<number> {
  const ancestors = yamlAncestors(lines);
  const settingKey = new RegExp(
    `^\\s*(?:-\\s*)?(?:${spec.keys.join('|')})\\s*:\\s*(true|false)\\s*(?:#.*)?$`,
    'i',
  );
  const settings: { parent: YamlBlock | undefined; value: boolean }[] = [];
  lines.forEach((line, index) => {
    const match = settingKey.exec(line);
    if (match) {
      settings.push({ parent: ancestors[index]!.at(-1), value: match[1]!.toLowerCase() === 'true' });
    }
  });

  const neutralised = new Set<number>();
  lines.forEach((_, index) => {
    const chain = ancestors[index]!;
    // Depth of the setting's block in this line's chain; a `default:` block
    // is inherited by every job, so it applies at the outermost depth.
    const applicable = settings.flatMap((setting) => {
      const depth = chain.findIndex((block) => block.id === setting.parent?.id);
      if (depth >= 0) return [{ depth, value: setting.value }];
      if (spec.defaultBlockKey && setting.parent?.key === spec.defaultBlockKey) {
        return [{ depth: -1, value: setting.value }];
      }
      return [];
    });
    const isNeutralised = spec.nearestWins
      ? applicable.sort((a, b) => b.depth - a.depth)[0]?.value === true
      : applicable.some((setting) => setting.value);
    if (isNeutralised) neutralised.add(index);
  });
  return neutralised;
}

function extractYamlCommands(
  content: string,
  keys: readonly string[],
  emptyValueIsBlock = true,
  neutralisers?: NeutraliserSpec,
): string {
  return memoized(
    `yaml|${keys.join(',')}|${emptyValueIsBlock}|${JSON.stringify(neutralisers ?? null)}`,
    content,
    () => computeYamlCommands(content, keys, emptyValueIsBlock, neutralisers),
  );
}

function computeYamlCommands(
  content: string,
  keys: readonly string[],
  emptyValueIsBlock: boolean,
  neutralisers: NeutraliserSpec | undefined,
): string {
  const commandKey = new RegExp(`^\\s*(?:-\\s*)?(?:${keys.join('|')})\\s*:\\s*(.*)$`, 'i');
  const lines = content.split(/\r?\n/);
  const neutralised = neutralisers ? neutralisedLines(lines, neutralisers) : new Set<number>();
  const commands: string[] = [];
  let blockIndent: number | null = null;
  // YAML lets a list sit at its key's own indent (`script:` then `- npm test`),
  // unless the key is itself a list item, where that dash is the next sibling.
  let listAtKeyIndent = false;
  let inBlockScalar = false;
  let blockNeutralised = false;
  // A folded block scalar (`run: >-`) joins its physical lines with spaces,
  // so `composer run` / `teste` on separate lines is one command. Buffer
  // those lines and emit the reconstructed command; literal blocks (`|`)
  // and nested lists keep one command per line.
  let foldedLines: string[] | null = null;
  const flushFolded = () => {
    if (foldedLines !== null && foldedLines.length > 0) commands.push(foldedLines.join(' '));
    if (foldedLines !== null) foldedLines = [];
  };

  for (const [index, line] of lines.entries()) {
    const indent = line.match(/^\s*/)?.[0].length ?? 0;
    if (blockIndent !== null) {
      if (line.trim() === '') {
        // A blank line inside a folded block ends the paragraph; the block
        // stays open for further folded lines.
        flushFolded();
        if (!blockNeutralised) commands.push('');
        continue;
      }
      if (indent > blockIndent || (listAtKeyIndent && indent === blockIndent && /^\s*-\s/.test(line))) {
        if (!blockNeutralised) {
          if (foldedLines !== null) foldedLines.push(line.trim());
          else commands.push(line.slice(blockIndent + 1));
        }
        continue;
      }
      // A YAML comment never ends a list, whatever its indent.
      if (!inBlockScalar && /^\s*#/.test(line)) continue;
      flushFolded();
      foldedLines = null;
      blockIndent = null;
      blockNeutralised = false;
    }

    const match = commandKey.exec(line);
    if (!match) continue;

    const value = match[1]!.trim();
    const blockHeader = /^([|>])(?:[+-]?\d*|\d+[+-]?)?(?:\s+#.*)?$/.exec(value);
    if (value === '' || blockHeader) {
      if (value !== '' || emptyValueIsBlock) {
        blockIndent = indent;
        inBlockScalar = value !== '';
        listAtKeyIndent = value === '' && !/^\s*-/.test(line);
        blockNeutralised = neutralised.has(index);
        foldedLines = blockHeader?.[1] === '>' ? [] : null;
      }
    } else if (!neutralised.has(index)) {
      commands.push(value);
    }
  }
  flushFolded();

  return commands.join('\n');
}

function extractJenkinsCommands(content: string): string {
  return memoized('jenkins', content, () => computeJenkinsCommands(content));
}

function computeJenkinsCommands(content: string): string {
  const commands: string[] = [];
  const shellStep =
    /\b(?:sh|bat|powershell|pwsh)\s*(?:\(\s*(?:[^)]*?\bscript\s*:\s*)?)?(?:'''([\s\S]*?)'''|"""([\s\S]*?)"""|'([^']*)'|"([^"]*)")/g;
  for (const match of content.matchAll(shellStep)) {
    commands.push(match[1] ?? match[2] ?? match[3] ?? match[4] ?? '');
  }
  return commands.join('\n');
}

function extractCircleCiCommands(content: string): string {
  return [extractYamlCommands(content, ['command']), extractYamlCommands(content, ['run'], false)].join('\n');
}

function ciCommandContent(ctx: ScanContext): string {
  return ciFiles(ctx)
    .map((file) => {
      const content = ctx.read(file) ?? '';
      if (JENKINS_RE.test(file)) return extractJenkinsCommands(content);

      // Provider-specific paths first: CLOUDBUILD_DIR_RE is broad enough to also
      // match another provider's config inside a project named "cloudbuild"
      // (e.g. services/cloudbuild/.github/workflows/ci.yml), whose commands
      // live under run/command/bash rather than args/entrypoint/script.
      const keys = BUILDKITE_RES.some((re) => re.test(file))
        ? CI_COMMAND_KEYS.buildkite
        : WORKFLOW_RE.test(file)
          ? CI_COMMAND_KEYS.workflow
          : TRAVIS_RE.test(file)
            ? CI_COMMAND_KEYS.travis
            : WOODPECKER_DRONE_RES.some((re) => re.test(file))
              ? CI_COMMAND_KEYS.woodpeckerDrone
              : SEMAPHORE_RE.test(file)
                ? CI_COMMAND_KEYS.semaphore
                : APPVEYOR_RE.test(file)
                  ? CI_COMMAND_KEYS.appveyor
                  : CIRRUS_RE.test(file)
                    ? CI_COMMAND_KEYS.cirrus
                    : CODEFRESH_RE.test(file)
                      ? CI_COMMAND_KEYS.codefresh
                      : GITLAB_RES.some((re) => re.test(file))
                        ? CI_COMMAND_KEYS.gitlab
                        : AZURE_RES.some((re) => re.test(file))
                          ? CI_COMMAND_KEYS.azure
                          : CIRCLECI_RE.test(file)
                            ? null
                            : file.endsWith('bitbucket-pipelines.yml')
                              ? CI_COMMAND_KEYS.bitbucket
                              : CLOUDBUILD_DIR_RE.test(file) || CLOUDBUILD_ROOT_RE.test(file)
                                ? CI_COMMAND_KEYS.cloudbuild
                                : CI_COMMAND_KEYS.workflow;

      // Only providers whose neutralising syntax is understood get a filter; the rest are unchanged.
      const neutralisers =
        keys === CI_COMMAND_KEYS.buildkite
          ? NEUTRALISERS.buildkite
          : keys === CI_COMMAND_KEYS.gitlab
            ? NEUTRALISERS.gitlab
            : keys === CI_COMMAND_KEYS.workflow
              ? NEUTRALISERS.workflow
              : undefined;

      return keys === null
        ? extractCircleCiCommands(content)
        : extractYamlCommands(content, keys, true, neutralisers);
    })
    .join('\n');
}

/**
 * Drop shell comments so a commented-out command earns no credit: a `#` at
 * the start of a word (line start, or after whitespace or a command
 * separator) comments out the rest of the line, unless it is quoted.
 * A `#` glued to a word (`build#v1`, a URL fragment) is not a comment.
 */
function stripShellComments(content: string): string {
  return content
    .split('\n')
    .map((line) => {
      let quote: "'" | '"' | null = null;
      for (let i = 0; i < line.length; i++) {
        const char = line[i]!;
        if (quote !== null) {
          if (char === '\\' && quote === '"') i++;
          else if (char === quote) quote = null;
        } else if (char === "'" || char === '"') {
          quote = char;
        } else if (char === '\\') {
          i++;
        } else if (char === '#' && (i === 0 || /[\s;&|()]/.test(line[i - 1]!))) {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

/** CI-02 and CI-03 read the same content; one context is scanned once. */
const inspectable = new WeakMap<ScanContext, string>();

function ciInspectableContent(ctx: ScanContext): string {
  let value = inspectable.get(ctx);
  if (value === undefined) {
    // Strip before composer expansion too, so a commented-out
    // `composer <script>` invocation does not pull the script body in.
    value = stripShellComments(expandCiWithComposerScripts(stripShellComments(ciCommandContent(ctx)), ctx));
    inspectable.set(ctx, value);
  }
  return value;
}

/**
 * `rspec`, `tox`, `nox` and `ctest` count only as a whole word, so the
 * `.rspec` / `.tox` paths and names like `tox.ini` or `rspec-rails` do not.
 */
const TEST_CMD_RE =
  /((npm|pnpm|yarn|bun)\s+(run\s+)?test)|vitest|\bjest\b|pytest|go\s+test|cargo\s+(?:test|nextest\s+run\b)|mvn\s+(test|verify)|gradle\w*\s+(test|check)|rake\s+(?:test|spec\b)|(?<![\w.-])(?:rspec|tox|nox|ctest)(?![\w.-])|-m\s+unittest\b|phpunit|\bpest\b|paratest|codeception|behat|dotnet\s+test|\btest\b/i;
/**
 * The POSIX `test` builtin at command position (`test -f dist/index.js`,
 * `if test -n "$CI"`) checks a condition and runs no suite. It is removed
 * before `TEST_CMD_RE`, whose bare `\btest\b` exists for `make test`,
 * `turbo run test` and similar task-runner arguments.
 */
const SHELL_TEST_BUILTIN_RE = /(^|[;&|(!]|\b(?:if|elif|then|else|do|while|until)\b)(\s*)test(?=[ \t]+\S)/gim;
const LINT_CMD_RE =
  /\blint\b|eslint|biome|ruff|flake8|pylint|clippy|golangci|tsc\b|typecheck|type-check|mypy|pyright|(?:uv\s+run\s+|uvx\s+)?\bty(?:@\S+)?\s+check\b|rubocop|phpstan|psalm|\bphpcs\b|\bpint\b|php-cs-fixer|\brector\b|\becs\b|checkstyle/i;

/**
 * First test/lint invocation that can actually fail CI. An invocation whose
 * failure is swallowed (`npm test || true`) still runs the suite, but it is
 * not a sensor: no change can merge red because of it, so it earns no points.
 */
function gatingMatch(content: string, re: RegExp): RegExpMatchArray | null {
  for (const line of content.split(/\r?\n/)) {
    for (const segment of gatingCommandSegments(line)) {
      const match = segment.match(re);
      if (match) return match;
    }
  }
  return null;
}

export const ciChecks: Check[] = [
  {
    id: 'CI-01',
    dimension: 'ci',
    title: 'CI pipeline configured',
    points: 4,
    remediation:
      'Add a CI workflow (.github/workflows/ci.yml) — CI is the harness sensor that catches what slipped past local checks, on every push.',
    run(ctx) {
      const files = ciFiles(ctx);
      return files.length > 0
        ? { passed: true, evidence: `Found: ${files.slice(0, 3).join(', ')}.` }
        : {
            passed: false,
            evidence: 'No CI configuration detected (GitHub Actions, GitLab CI, CircleCI, Buildkite, etc.).',
          };
    },
  },
  {
    id: 'CI-02',
    dimension: 'ci',
    title: 'CI runs the test suite',
    points: 4,
    remediation:
      'Make CI execute the test suite (npm test, pytest, go test…) so no agent-authored change can merge without the sensors firing.',
    run(ctx) {
      if (ciFiles(ctx).length === 0) {
        return { passed: false, evidence: 'No CI configuration to inspect.' };
      }
      const match = gatingMatch(
        ciInspectableContent(ctx).replace(SHELL_TEST_BUILTIN_RE, '$1$2'),
        TEST_CMD_RE,
      );
      if (match) return { passed: true, evidence: `CI invokes tests ("${match[0]}").` };
      const indirect = indirectTestCommand(
        ctx,
        ciInspectableContent(ctx),
        ctx
          .matching(WORKFLOW_RE)
          .map((file) => ctx.read(file) ?? '')
          .join('\n'),
        ctx.matching(TEST_FILE_RE).length > 0,
      );
      return indirect
        ? { passed: true, evidence: `CI reaches tests ("${indirect}").` }
        : { passed: false, evidence: 'CI configuration does not appear to run tests.' };
    },
  },
  {
    id: 'CI-03',
    dimension: 'ci',
    title: 'CI runs lint / type checks',
    points: 3,
    remediation:
      'Add lint and typecheck steps to CI — cheap computational sensors belong on every push ("keep quality left").',
    run(ctx) {
      if (ciFiles(ctx).length === 0) {
        return { passed: false, evidence: 'No CI configuration to inspect.' };
      }
      const match = gatingMatch(ciInspectableContent(ctx), LINT_CMD_RE);
      return match
        ? { passed: true, evidence: `CI invokes static checks ("${match[0]}").` }
        : { passed: false, evidence: 'CI configuration does not appear to run lint or type checks.' };
    },
  },
  {
    id: 'CI-04',
    dimension: 'ci',
    title: 'Pre-commit checks installed',
    points: 3,
    remediation:
      'Add pre-commit tooling (husky + lint-staged, pre-commit, lefthook) so fast checks run before a commit exists — the earliest possible feedback loop.',
    run(ctx) {
      const evidence: string[] = [];
      const preCommitConfigs = ctx.matching(/(^|\/)\.pre-commit-config\.yaml$/);
      if (preCommitConfigs.length > 0) {
        evidence.push(...preCommitConfigs.slice(0, 3).map((file) => `pre-commit config (${file})`));
      }
      if (ctx.matching(/(^|\/)\.husky\/[^/]+$/).length > 0) evidence.push('.husky/');
      if (ctx.has('.githooks/pre-commit')) evidence.push('.githooks/pre-commit');
      const lefthook = LEFTHOOK_CONFIGS.find((file) => ctx.has(file));
      if (lefthook) evidence.push(lefthook);
      const pkgContent = ctx.read('package.json');
      const pkg = pkgContent ? (safeJsonParse(pkgContent) as Record<string, any> | null) : null;
      for (const key of ['husky', 'simple-git-hooks', 'lint-staged']) {
        if (pkg?.[key] !== undefined || pkg?.devDependencies?.[key] !== undefined) {
          evidence.push(`${key} in package.json`);
        }
      }
      const remediation = evidence.length === 0 ? nodeTestRemediation(ctx) : undefined;
      return evidence.length > 0
        ? { passed: true, evidence: `Found: ${[...new Set(evidence)].join(', ')}.` }
        : {
            passed: false,
            evidence: 'No pre-commit hook tooling detected.',
            ...(remediation ? { remediation } : {}),
          };
    },
  },
];
