import type { Check, ScanContext } from '../types.js';
import { safeJsonParse } from '../util.js';
import { expandCiWithComposerScripts } from './composer.js';

// Every provider is matched depth-independently: in a workspace layout the
// agent harness lives in a control repo at the root and the code repos are
// subfolders, each carrying its own pipeline file. Matching only at depth 0
// scored those repos 0/14 on CI while the harness itself was complete.
const WORKFLOW_RE = /(^|\/)\.(github|forgejo)\/workflows\/[^/]+\.(yml|yaml)$/;
const BUILDKITE_RES = [/(^|\/)\.?buildkite\/pipeline\.(yml|yaml)$/, /(^|\/)buildkite\.(yml|yaml)$/];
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
const OTHER_CI_RES = [
  /(^|\/)\.gitlab-ci\.yml$/,
  /(^|\/)azure-pipelines\.yml$/,
  /(^|\/)\.circleci\/config\.yml$/,
  /(^|\/)Jenkinsfile$/,
  /(^|\/)bitbucket-pipelines\.yml$/,
  /(^|\/)cloudbuild\/.+\.(yml|yaml)$/,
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
} as const;

/**
 * Extracted commands, one entry per independent command block: a block
 * scalar's lines stay together (shell quotes may span them), while each
 * single-line value is its own block.
 */
function extractYamlCommands(content: string, keys: readonly string[], emptyValueIsBlock = true): string[] {
  const commandKey = new RegExp(`^\\s*(?:-\\s*)?(?:${keys.join('|')})\\s*:\\s*(.*)$`, 'i');
  const commands: string[] = [];
  let blockIndent: number | null = null;
  let blockLines: string[] = [];

  const flushBlock = () => {
    if (blockIndent !== null) commands.push(blockLines.join('\n'));
    blockIndent = null;
    blockLines = [];
  };

  for (const line of content.split(/\r?\n/)) {
    const indent = line.match(/^\s*/)?.[0].length ?? 0;
    if (blockIndent !== null) {
      if (line.trim() === '') {
        blockLines.push('');
        continue;
      }
      if (indent > blockIndent) {
        blockLines.push(line.slice(blockIndent + 1));
        continue;
      }
      flushBlock();
    }

    const match = commandKey.exec(line);
    if (!match) continue;

    const value = match[1]!.trim();
    if (value === '' || /^[|>][+-]?$/.test(value)) {
      if (value !== '' || emptyValueIsBlock) blockIndent = indent;
    } else {
      commands.push(value);
    }
  }
  flushBlock();

  return commands;
}

function extractJenkinsCommands(content: string): string[] {
  const commands: string[] = [];
  const shellStep =
    /\b(?:sh|bat|powershell|pwsh)\s*(?:\(\s*(?:[^)]*?\bscript\s*:\s*)?)?(?:'''([\s\S]*?)'''|"""([\s\S]*?)"""|'([^']*)'|"([^"]*)")/g;
  for (const match of content.matchAll(shellStep)) {
    commands.push(match[1] ?? match[2] ?? match[3] ?? match[4] ?? '');
  }
  return commands;
}

function extractCircleCiCommands(content: string): string[] {
  return [...extractYamlCommands(content, ['command']), ...extractYamlCommands(content, ['run'], false)];
}

function ciCommandBlocks(ctx: ScanContext): string[] {
  return ciFiles(ctx).flatMap((file) => {
    const content = ctx.read(file) ?? '';
    if (/(^|\/)Jenkinsfile$/.test(file)) return extractJenkinsCommands(content);

    const keys = BUILDKITE_RES.some((re) => re.test(file))
      ? CI_COMMAND_KEYS.buildkite
      : file.startsWith('cloudbuild/')
        ? CI_COMMAND_KEYS.cloudbuild
        : file.endsWith('.gitlab-ci.yml')
          ? CI_COMMAND_KEYS.gitlab
          : file.endsWith('azure-pipelines.yml')
            ? CI_COMMAND_KEYS.azure
            : file.endsWith('.circleci/config.yml')
              ? null
              : file.endsWith('bitbucket-pipelines.yml')
                ? CI_COMMAND_KEYS.bitbucket
                : CI_COMMAND_KEYS.workflow;

    return keys === null ? extractCircleCiCommands(content) : extractYamlCommands(content, keys);
  });
}

/**
 * Drop shell comments from one command block so a commented-out command
 * earns no credit: a `#` at the start of a word (line start, or after
 * whitespace or a command separator) comments out the rest of the line,
 * unless it is quoted. Quote and parenthesis state carry across the
 * block's lines, since shell quotes and substitutions can span them;
 * callers strip each independent block separately so state never leaks
 * from one step into the next. A `#` glued to a word (`build#v1`, a URL
 * fragment, or `$(printf release)#v1`) is not a comment, while one glued
 * to a standalone subshell (`(echo building)# npm test`) is.
 */
function stripShellComments(content: string): string {
  let quote: "'" | '"' | null = null;
  // One entry per open parenthesis: true when it opens a command or
  // process substitution (`$(`, `>(`, `<(`), whose closing parenthesis
  // continues the surrounding word.
  const parenIsSubstitution: boolean[] = [];
  let substitutionCloseIndex = -1;
  let escapedIndex = -1;
  let result = '';

  for (let i = 0; i < content.length; i++) {
    const char = content[i]!;
    if (quote !== null) {
      result += char;
      if (char === '\\' && quote === '"' && i + 1 < content.length) {
        i += 1;
        result += content[i];
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      result += char;
    } else if (char === '\\') {
      result += char;
      if (i + 1 < content.length) {
        i += 1;
        result += content[i];
        escapedIndex = i;
      }
    } else if (char === '(') {
      const prev = content[i - 1];
      parenIsSubstitution.push(prev === '$' || prev === '>' || prev === '<');
      result += char;
    } else if (char === ')') {
      if (parenIsSubstitution.pop()) substitutionCloseIndex = i;
      result += char;
    } else if (
      char === '#' &&
      i - 1 !== substitutionCloseIndex &&
      i - 1 !== escapedIndex &&
      (i === 0 || /[\s;&|()]/.test(content[i - 1]!))
    ) {
      while (i < content.length && content[i] !== '\n') i += 1;
      if (i < content.length) result += '\n';
    } else {
      result += char;
    }
  }
  return result;
}

function ciInspectableContent(ctx: ScanContext): string {
  // Strip before composer expansion too, so a commented-out
  // `composer <script>` invocation does not pull the script body in.
  // Each block and each expanded script body is stripped on its own, so
  // an unterminated quote in one cannot swallow comments in another.
  const content = ciCommandBlocks(ctx).map(stripShellComments).join('\n');
  const expanded = expandCiWithComposerScripts(content, ctx, '\u0000');
  if (expanded === content) return content;
  const scriptBodies = expanded
    .slice(content.length)
    .split('\u0000')
    .filter((body) => body !== '');
  return [content, ...scriptBodies.map(stripShellComments)].join('\n');
}

const TEST_CMD_RE =
  /((npm|pnpm|yarn|bun)\s+(run\s+)?test)|vitest|\bjest\b|pytest|go\s+test|cargo\s+test|mvn\s+(test|verify)|gradle\w*\s+(test|check)|rake\s+test|phpunit|\bpest\b|paratest|codeception|behat|dotnet\s+test|\btest\b/i;
const LINT_CMD_RE =
  /\blint\b|eslint|biome|ruff|flake8|pylint|clippy|golangci|tsc\b|typecheck|type-check|mypy|pyright|(?:uv\s+run\s+|uvx\s+)?\bty(?:@\S+)?\s+check\b|rubocop|phpstan|psalm|\bphpcs\b|\bpint\b|php-cs-fixer|rector|\becs\b|checkstyle/i;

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
      const match = ciInspectableContent(ctx).match(TEST_CMD_RE);
      return match
        ? { passed: true, evidence: `CI invokes tests ("${match[0]}").` }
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
      const match = ciInspectableContent(ctx).match(LINT_CMD_RE);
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
