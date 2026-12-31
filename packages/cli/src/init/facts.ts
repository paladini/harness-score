import { contextRootFile } from '../harness/index.js';
import type { ScanContext } from '../types.js';
import { compareLexically, safeJsonParse } from '../util.js';

/** A command a developer or agent can run, with where it was found. */
export interface DetectedCommand {
  label: 'Install' | 'Build' | 'Test' | 'Lint' | 'Format' | 'Typecheck';
  command: string;
  /** Evidence shown in the preview, e.g. `package.json scripts.test`. */
  source: string;
  /** True for a check that finishes in about a second, so it is safe to run after every edit. */
  fast?: boolean;
}

export interface RepoFacts {
  name: string;
  /** One-line project description taken verbatim from a manifest, or null. */
  description: string | null;
  ecosystems: string[];
  commands: DetectedCommand[];
  /** Top-level directories with a fixed, conservative role label (or null). */
  directories: Array<{ name: string; role: string | null }>;
  /** Other facts worth stating once: strict TypeScript, workspaces, pre-commit tooling, CI files. */
  notes: string[];
  hasEnvFiles: boolean;
  /** The project instruction file that already exists (AGENTS.md, CLAUDE.md, GEMINI.md, ...), or null. */
  contextFile: string | null;
  /** Tools whose native files already exist in the repository. Empty when none is visible. */
  tools: Array<'claude' | 'cursor' | 'codex' | 'gemini' | 'copilot'>;
}

type Json = Record<string, unknown>;

const MAX_TEXT = 200;

/**
 * Text read from the repository ends up in an instruction file, so it is untrusted: collapse it to one
 * plain line (no newlines, control characters, backticks or markdown heading/quote openers) and cap its length.
 */
export function oneLine(value: string): string | null {
  const text = value
    // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[#>*+\-=|<[]+\s*/, '')
    .slice(0, MAX_TEXT)
    .trim();
  return text === '' ? null : text;
}

/** A path segment that is safe to print inside backticks in markdown. */
const SAFE_SEGMENT = /^[\w.-]+$/;
const SAFE_PATH = /^[\w./-]+$/;

function asRecord(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null;
}

function readJson(ctx: ScanContext, file: string): Json | null {
  const content = ctx.read(file);
  return content ? asRecord(safeJsonParse(content)) : null;
}

/**
 * True when the project's own automation (CI workflows, Makefile, justfile, Taskfile) runs a command that
 * matches `re`. A tool the repository calls itself is evidence that it is set up; a tool that only exists
 * in the language's default toolchain is not.
 */
function projectRuns(ctx: ScanContext, re: RegExp): boolean {
  const files = [
    ...ctx.matching(/^\.github\/workflows\/[\w.-]+\.ya?ml$/),
    ...['Makefile', 'makefile', 'justfile', 'Justfile', 'Taskfile.yml', 'Taskfile.yaml'].filter((f) =>
      ctx.has(f),
    ),
  ];
  return files.some((f) => re.test(ctx.read(f) ?? ''));
}

type NodeManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

function nodeManager(ctx: ScanContext, pkg: Json): NodeManager {
  const declared = typeof pkg.packageManager === 'string' ? pkg.packageManager.split('@')[0] : '';
  if (declared === 'pnpm' || declared === 'yarn' || declared === 'bun' || declared === 'npm') return declared;
  if (ctx.has('pnpm-lock.yaml')) return 'pnpm';
  if (ctx.has('yarn.lock')) return 'yarn';
  if (ctx.has('bun.lock') || ctx.has('bun.lockb')) return 'bun';
  return 'npm';
}

function runScript(manager: NodeManager, script: string): string {
  if (script === 'test' && manager !== 'bun') return `${manager} test`;
  return manager === 'yarn' ? `yarn ${script}` : `${manager} run ${script}`;
}

/** ESLint without a cache is run after every edit only on a project this small (500 files is a guess, see the changeset) (source files). */
const ESLINT_MAX_SOURCE_FILES = 500;
const SOURCE_FILE_RE = /\.(m?[jt]sx?|vue|svelte)$/;

/**
 * A lint script is safe to run after every edit only when it is one linter over the project: Biome, oxlint,
 * ruff, Deno, ESLint with `--cache` or ESLint on a small project. A chain (`&&`, `;`, `|`), a task runner
 * (nx, turbo, lerna, `yarn workspaces`) or a script that fixes files in place is left to the done-gate: it can
 * take minutes or rewrite the edit the agent just made.
 */
export function isFastLintScript(body: string, sourceFiles = 0): boolean {
  const script = body.trim();
  if (/&&|\|\||[;|`$()]/.test(script)) return false;
  if (/(^|\s)(--fix|--write|-w|--fix-type\S*|--unsafe)(\s|=|$)/.test(script)) return false;
  const command = script.replace(/^(npx|pnpm exec|pnpm dlx|yarn|bunx|bun x)\s+/, '');
  if (/^(biome|oxlint|ruff|rome)(\s|$)/.test(command)) return true;
  if (/^deno lint(\s|$)/.test(command)) return true;
  if (!/^eslint(\s|$)/.test(command)) return false;
  return /(^|\s)--cache(\s|=|$)/.test(command) || sourceFiles <= ESLINT_MAX_SOURCE_FILES;
}

const NODE_SCRIPTS: Array<[DetectedCommand['label'], string[]]> = [
  ['Build', ['build']],
  ['Test', ['test']],
  ['Lint', ['lint']],
  ['Typecheck', ['typecheck', 'type-check', 'check:types', 'tsc']],
  ['Format', ['format', 'fmt']],
];

function nodeFacts(ctx: ScanContext, facts: RepoFacts): void {
  const pkg = readJson(ctx, 'package.json');
  if (!pkg) return;
  if (typeof pkg.name === 'string') facts.name = oneLine(pkg.name) ?? facts.name;
  if (typeof pkg.description === 'string') facts.description = oneLine(pkg.description);
  const manager = nodeManager(ctx, pkg);
  facts.commands.push({
    label: 'Install',
    command: manager === 'yarn' ? 'yarn install' : `${manager} install`,
    source: 'package.json',
  });
  const scripts = asRecord(pkg.scripts) ?? {};
  const sourceFiles = ctx.matching(SOURCE_FILE_RE).length;
  for (const [label, names] of NODE_SCRIPTS) {
    const script = names.find(
      (n) => typeof scripts[n] === 'string' && !String(scripts[n]).includes('no test specified'),
    );
    if (script) {
      facts.commands.push({
        label,
        command: runScript(manager, script),
        source: `package.json scripts.${script}`,
        fast: label === 'Lint' && isFastLintScript(String(scripts[script]), sourceFiles),
      });
    }
  }
  if (pkg.workspaces)
    facts.notes.push(
      'This is a workspaces monorepo; run commands from the repository root unless a package says otherwise.',
    );
  // Root configs only: a tsconfig under fixtures/, examples/ or a test directory says nothing about the project.
  const ts = [...ctx.matching(/^tsconfig(\.[\w-]+)?\.json$/)]
    .sort(compareLexically)
    .find((f) => /"strict"\s*:\s*true/.test(ctx.read(f) ?? ''));
  if (ts)
    facts.notes.push(`TypeScript runs in strict mode (\`${ts}\`); do not loosen it to silence an error.`);
  if (ctx.matching(/(^|\/)\.husky\//).length > 0) {
    facts.notes.push(
      'Git hooks run through Husky (`.husky/`); fix what they report instead of bypassing them.',
    );
  }
}

function pythonFacts(ctx: ScanContext, facts: RepoFacts): void {
  const pyproject = ctx.read('pyproject.toml') ?? '';
  const runner = ctx.has('uv.lock') ? 'uv run ' : ctx.has('poetry.lock') ? 'poetry run ' : '';
  const name = /^\s*name\s*=\s*"([^"]+)"/m.exec(pyproject)?.[1];
  if (name) facts.name = oneLine(name) ?? facts.name;
  const description = /^\s*description\s*=\s*"([^"]+)"/m.exec(pyproject)?.[1];
  if (description) facts.description = oneLine(description);
  if (ctx.has('uv.lock')) facts.commands.push({ label: 'Install', command: 'uv sync', source: 'uv.lock' });
  else if (ctx.has('poetry.lock'))
    facts.commands.push({ label: 'Install', command: 'poetry install', source: 'poetry.lock' });
  else if (ctx.has('requirements.txt')) {
    facts.commands.push({
      label: 'Install',
      command: 'pip install -r requirements.txt',
      source: 'requirements.txt',
    });
  }
  if (
    ctx.has('pytest.ini') ||
    pyproject.includes('[tool.pytest') ||
    /\[tool:pytest\]/.test(ctx.read('setup.cfg') ?? '') ||
    /pytest/.test(ctx.read('tox.ini') ?? '')
  ) {
    facts.commands.push({ label: 'Test', command: `${runner}pytest`, source: 'pytest configuration' });
  }
  if (ctx.has('ruff.toml') || ctx.has('.ruff.toml') || pyproject.includes('[tool.ruff')) {
    facts.commands.push({
      label: 'Lint',
      command: `${runner}ruff check .`,
      source: 'ruff configuration',
      fast: true,
    });
    facts.commands.push({ label: 'Format', command: `${runner}ruff format .`, source: 'ruff configuration' });
  }
  const mypyConfig = ctx.has('mypy.ini')
    ? (ctx.read('mypy.ini') ?? '')
    : pyproject.includes('[tool.mypy')
      ? pyproject
      : null;
  if (mypyConfig !== null) {
    // A config that names its targets (files, packages, modules) is the authority: `mypy .` would override it
    // and check tests, docs and scripts the project deliberately leaves out.
    const targeted = /^\s*(files|packages|modules)\s*=/m.test(mypyConfig);
    facts.commands.push({
      label: 'Typecheck',
      command: `${runner}mypy${targeted ? '' : ' .'}`,
      source: 'mypy configuration',
    });
  }
}

function goFacts(ctx: ScanContext, facts: RepoFacts): void {
  const module = /^module\s+(\S+)/m.exec(ctx.read('go.mod') ?? '')?.[1];
  if (module) facts.name = oneLine(module.split('/').pop() ?? module) ?? facts.name;
  facts.commands.push({ label: 'Build', command: 'go build ./...', source: 'go.mod' });
  if (ctx.matching(/_test\.go$/).length > 0) {
    facts.commands.push({ label: 'Test', command: 'go test ./...', source: '*_test.go files' });
  }
  // `go build` already type-checks; `go vet` is a separate policy, so it is listed only when the project runs it.
  if (projectRuns(ctx, /\bgo vet\b/)) {
    facts.commands.push({
      label: 'Typecheck',
      command: 'go vet ./...',
      source: 'CI or Makefile runs go vet',
    });
  }
  if (ctx.matching(/(^|\/)\.golangci\.(yml|yaml|toml)$/).length > 0) {
    facts.commands.push({ label: 'Lint', command: 'golangci-lint run', source: '.golangci config' });
  }
}

function rustFacts(ctx: ScanContext, facts: RepoFacts): void {
  const cargo = ctx.read('Cargo.toml') ?? '';
  const name = /^\s*name\s*=\s*"([^"]+)"/m.exec(cargo)?.[1];
  if (name) facts.name = oneLine(name) ?? facts.name;
  const description = /^\s*description\s*=\s*"([^"]+)"/m.exec(cargo)?.[1];
  if (description) facts.description = oneLine(description);
  facts.commands.push({ label: 'Build', command: 'cargo build', source: 'Cargo.toml' });
  facts.commands.push({ label: 'Test', command: 'cargo test', source: 'Cargo.toml' });
  // Clippy is optional policy: list it only when the project configures or runs it. `-D warnings` is left out
  // because a repository that does not deny warnings in CI would fail a gate its own CI passes.
  const clippyConfig =
    ctx.has('clippy.toml') ||
    ctx.has('.clippy.toml') ||
    /^\[(workspace\.)?lints\.clippy\]/m.test(cargo) ||
    projectRuns(ctx, /\bcargo clippy\b/);
  if (clippyConfig) {
    facts.commands.push({
      label: 'Lint',
      command: 'cargo clippy --all-targets',
      source: 'clippy configuration or CI',
    });
  }
  facts.commands.push({ label: 'Format', command: 'cargo fmt', source: 'Cargo.toml' });
}

function javaFacts(ctx: ScanContext, facts: RepoFacts): void {
  if (ctx.has('pom.xml')) {
    const mvn = ctx.has('mvnw') ? './mvnw' : 'mvn';
    facts.commands.push({ label: 'Build', command: `${mvn} package`, source: 'pom.xml' });
    facts.commands.push({ label: 'Test', command: `${mvn} test`, source: 'pom.xml' });
  } else {
    const gradle = ctx.has('gradlew') ? './gradlew' : 'gradle';
    facts.commands.push({ label: 'Build', command: `${gradle} build`, source: 'build.gradle' });
    facts.commands.push({ label: 'Test', command: `${gradle} test`, source: 'build.gradle' });
  }
}

function rubyFacts(ctx: ScanContext, facts: RepoFacts): void {
  facts.commands.push({ label: 'Install', command: 'bundle install', source: 'Gemfile' });
  if (ctx.has('.rspec'))
    facts.commands.push({ label: 'Test', command: 'bundle exec rspec', source: '.rspec' });
  else if (ctx.has('Rakefile'))
    facts.commands.push({ label: 'Test', command: 'bundle exec rake test', source: 'Rakefile' });
  if (ctx.has('.rubocop.yml'))
    facts.commands.push({
      label: 'Lint',
      command: 'bundle exec rubocop',
      source: '.rubocop.yml',
    });
}

function phpFacts(ctx: ScanContext, facts: RepoFacts): void {
  const composer = readJson(ctx, 'composer.json');
  if (composer && typeof composer.description === 'string') facts.description = oneLine(composer.description);
  facts.commands.push({ label: 'Install', command: 'composer install', source: 'composer.json' });
  const scripts = asRecord(composer?.scripts) ?? {};
  for (const [label, name] of [
    ['Test', 'test'],
    ['Lint', 'lint'],
  ] as const) {
    if (name in scripts)
      facts.commands.push({
        label,
        command: `composer ${name}`,
        source: `composer.json scripts.${name}`,
      });
  }
  if (!('test' in scripts) && (ctx.has('phpunit.xml') || ctx.has('phpunit.xml.dist'))) {
    facts.commands.push({ label: 'Test', command: 'vendor/bin/phpunit', source: 'phpunit.xml' });
  }
}

function dotnetFacts(ctx: ScanContext, facts: RepoFacts): void {
  // `dotnet build` at the root only works with exactly one project or solution file there.
  const projects = ctx.matching(/\.(sln|slnx|csproj|fsproj)$/);
  const rootFiles = projects.filter((f) => !f.includes('/'));
  const target =
    rootFiles.length === 1
      ? ''
      : rootFiles.length === 0
        ? (projects.find((f) => /\.slnx?$/.test(f)) ?? null)
        : null;
  if (target === null || (target !== '' && !SAFE_PATH.test(target))) return;
  const suffix = target === '' ? '' : ` ${target}`;
  facts.commands.push({
    label: 'Build',
    command: `dotnet build${suffix}`,
    source: target || 'the .sln/.csproj file',
  });
  facts.commands.push({
    label: 'Test',
    command: `dotnet test${suffix}`,
    source: target || 'the .sln/.csproj file',
  });
}

function makefileFacts(ctx: ScanContext, facts: RepoFacts): void {
  const makefile = ctx.read('Makefile');
  if (!makefile) return;
  const targets = new Set([...makefile.matchAll(/^([A-Za-z][\w-]*):(?!=)/gm)].map((m) => m[1]!));
  for (const [label, target] of [
    ['Build', 'build'],
    ['Test', 'test'],
    ['Lint', 'lint'],
    ['Format', 'fmt'],
    ['Format', 'format'],
  ] as const) {
    if (targets.has(target) && !facts.commands.some((c) => c.label === label)) {
      facts.commands.push({ label, command: `make ${target}`, source: `Makefile target ${target}` });
    }
  }
}

const DIR_ROLES: Record<string, string> = {
  test: 'tests',
  tests: 'tests',
  spec: 'tests',
  docs: 'documentation',
  doc: 'documentation',
  scripts: 'helper scripts',
  examples: 'examples',
  fixtures: 'test fixtures',
  packages: 'workspace packages',
  apps: 'workspace applications',
  cmd: 'Go entrypoints',
  internal: 'Go internal packages',
  migrations: 'database migrations',
  '.github': 'GitHub configuration and workflows',
};

const IGNORED_DIRS = new Set(['.git', '.claude', '.cursor', '.agents', '.husky', '.vscode', '.idea']);

function layoutFacts(ctx: ScanContext, facts: RepoFacts): void {
  const dirs = new Set<string>();
  for (const file of ctx.files) {
    const slash = file.indexOf('/');
    if (slash > 0) dirs.add(file.slice(0, slash));
  }
  facts.directories = [...dirs]
    .filter((d) => !d.startsWith('.') && !IGNORED_DIRS.has(d) && SAFE_SEGMENT.test(d))
    .sort()
    .slice(0, 12)
    .map((name) => ({ name, role: DIR_ROLES[name] ?? null }));
  const workflows = ctx.matching(/^\.github\/workflows\/[\w.-]+\.ya?ml$/).filter((w) => {
    const name = w.split('/').pop()!;
    // Trigger/dispatch/comment/label/bot workflows are not this repo's CI, even when the name also contains ci.
    return (
      /(^|[-_./])(ci|tests?|build|lint|checks?|verify|validate)([-_.]|$)/i.test(name) &&
      !/(^|[-_./])((trigger|dispatch|comment|label)(s|es|ed|er|ing)?|bots?)([-_.]|$)/i.test(name)
    );
  });
  if (workflows.length > 0) {
    facts.notes.push(
      `CI runs from ${workflows
        .map((w) => `\`${w}\``)
        .slice(0, 3)
        .join(', ')}; keep local commands and CI in step.`,
    );
  }
}

/** Template text that says nothing about this project. */
const BOILERPLATE_DESCRIPTION =
  /^(a new (flutter|react|vue|angular|expo|next\.?js) (project|app|application)\b|this (project|app) was bootstrapped with|this is a \[?(next\.?js|expo|vite|nuxt|svelte)|welcome to your )/i;

/**
 * The first prose sentence of the README, when it is plainly a sentence. A badge row, a heading, a list item
 * (vite's "feature" bullets), a line that starts with an emoji or markup, a shouted tagline or a line that
 * still carries markdown emphasis is not a description, so it is skipped rather than quoted.
 */
function readmeDescription(ctx: ScanContext): string | null {
  const readme = ctx.read('README.md');
  if (!readme) return null;
  for (const raw of readme.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^(#|!\[|\[!\[|<|\||```|---|>|[-*+]\s|\d+[.)]\s|=+$)/.test(line)) continue;
    if (line.length > 240) return null;
    if (!/^[\p{L}\p{N}]/u.test(line) || /[*_]{2}|\]\(|[<>]/.test(line)) return null;
    if (line === line.toUpperCase() && /[A-Z]/.test(line)) return null;
    if (BOILERPLATE_DESCRIPTION.test(line)) return null;
    return oneLine(line);
  }
  return null;
}

/** A one-word tagline, a name repeated, a sentence cut off at a colon or a bare link says nothing to an agent. */
function isUsefulDescription(text: string, name: string): boolean {
  if (text.endsWith(':') || /https?:\/\//.test(text)) return false;
  if (text.toLowerCase() === name.toLowerCase()) return false;
  return text.split(' ').length >= 4;
}

/** A tool counts as present only when it already has native files here; AGENTS.md alone is tool-neutral. */
function detectTools(ctx: ScanContext): RepoFacts['tools'] {
  const tools: RepoFacts['tools'] = [];
  if (ctx.has('CLAUDE.md') || ctx.matching(/^\.claude\//).length > 0) tools.push('claude');
  if (ctx.has('.cursorrules') || ctx.matching(/^\.cursor\//).length > 0) tools.push('cursor');
  if (ctx.matching(/^\.codex\//).length > 0) tools.push('codex');
  if (ctx.has('GEMINI.md') || ctx.matching(/^\.gemini\//).length > 0) tools.push('gemini');
  if (
    ctx.has('.github/copilot-instructions.md') ||
    ctx.matching(/^\.github\/(instructions|hooks|agents|prompts)\//).length > 0
  ) {
    tools.push('copilot');
  }
  return tools;
}

/** Read facts about the repository from the scan context only: deterministic, no network, no execution. */
export function detectFacts(ctx: ScanContext, fallbackName: string): RepoFacts {
  const facts: RepoFacts = {
    name: fallbackName,
    description: null,
    ecosystems: [],
    commands: [],
    directories: [],
    notes: [],
    tools: detectTools(ctx),
    contextFile: contextRootFile(ctx),
    hasEnvFiles: ctx
      .matching(/(^|\/)\.env(\.[\w.-]+)?$/)
      .some((f) => !/\.(example|sample|template)$/.test(f)),
  };
  const steps: Array<[string, boolean, (c: ScanContext, f: RepoFacts) => void]> = [
    ['node', ctx.has('package.json'), nodeFacts],
    ['python', ctx.has('pyproject.toml') || ctx.has('requirements.txt') || ctx.has('setup.py'), pythonFacts],
    ['go', ctx.has('go.mod'), goFacts],
    ['rust', ctx.has('Cargo.toml'), rustFacts],
    ['java', ctx.has('pom.xml') || ctx.has('build.gradle') || ctx.has('build.gradle.kts'), javaFacts],
    ['ruby', ctx.has('Gemfile'), rubyFacts],
    ['php', ctx.has('composer.json'), phpFacts],
    ['dotnet', ctx.matching(/\.(csproj|sln)$/).length > 0, dotnetFacts],
  ];
  for (const [id, present, run] of steps) {
    if (!present) continue;
    facts.ecosystems.push(id);
    run(ctx, facts);
  }
  makefileFacts(ctx, facts);
  layoutFacts(ctx, facts);
  facts.description ??= readmeDescription(ctx);
  if (facts.description && !isUsefulDescription(facts.description, facts.name)) facts.description = null;
  return facts;
}
