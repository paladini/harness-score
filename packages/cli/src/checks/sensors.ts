import type { Check, ScanContext } from '../types.js';
import { safeJsonParse } from '../util.js';
import { hasComposerPackage } from './composer.js';
import { gradleKotlinEvidence } from './gradle.js';
import { gradleGroovyTestEvidence } from './gradle-groovy.js';
import { juliaTestEvidence } from './julia-tests.js';
import { pythonTestEvidence } from './python-tests.js';
import { rTestEvidence } from './r-tests.js';
import {
  own,
  stackFormatEvidence,
  stackLintEvidence,
  stackTestEvidence,
  stackTypeEvidence,
} from './stacks.js';

type Ecosystem = 'node' | 'python' | 'go' | 'rust' | 'java' | 'ruby' | 'php' | 'dotnet';

export function detectEcosystems(ctx: ScanContext): Ecosystem[] {
  const found: Ecosystem[] = [];
  if (ctx.has('package.json')) found.push('node');
  if (
    ctx.has('pyproject.toml') ||
    ctx.has('setup.py') ||
    ctx.has('requirements.txt') ||
    ctx.has('setup.cfg')
  ) {
    found.push('python');
  }
  if (ctx.has('go.mod')) found.push('go');
  if (ctx.has('Cargo.toml')) found.push('rust');
  if (ctx.has('pom.xml') || ctx.has('build.gradle') || ctx.has('build.gradle.kts')) found.push('java');
  if (ctx.has('Gemfile')) found.push('ruby');
  if (ctx.has('composer.json')) found.push('php');
  // Vendored solutions (deps/, third_party/) do not make this a .NET repository.
  if (own(ctx.matching(/\.(csproj|sln)$/)).length > 0) found.push('dotnet');
  return found;
}

function rootPackageJson(ctx: ScanContext): Record<string, any> | null {
  const content = ctx.read('package.json');
  const parsed = content ? safeJsonParse(content) : null;
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, any>) : null;
}

function hasDep(pkg: Record<string, any> | null, name: string): boolean {
  if (!pkg) return false;
  return Boolean(pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]);
}

function pyprojectHas(ctx: ScanContext, needle: string): boolean {
  const content = ctx.read('pyproject.toml');
  return content?.includes(needle) ?? false;
}

/** Astral ty tables: `[tool.ty]`, `[tool.ty.rules]`, `[[tool.ty.overrides]]`. Not `[tool.types]`. */
const TY_TABLE_RE = /^\[{1,2}tool\.ty(?:\]|\.)/m;

function hasTyConfig(ctx: ScanContext): boolean {
  if (ctx.matching(/(^|\/)ty\.toml$/).length > 0) return true;
  return ctx.matching(/(^|\/)pyproject\.toml$/).some((path) => TY_TABLE_RE.test(ctx.read(path) ?? ''));
}

function phpstanConfigEvidence(ctx: ScanContext): string | null {
  const paths = [
    ...ctx.matching(/(^|\/)phpstan\.neon(\.dist)?$/),
    ...ctx.matching(/(^|\/)phpstan\.dist\.neon$/),
  ];
  if (paths.length === 0) return null;
  const path = paths[0]!;
  const content = ctx.read(path) ?? '';
  const levelMatch = /^[^\S\r\n]*level\s*:\s*(\d+)/m.exec(content);
  return levelMatch ? `${path} (level: ${levelMatch[1]})` : path;
}

/** First of `names` declared with `gem "name"` in the root Gemfile (commented-out declarations do not count). */
function gemfileGem(ctx: ScanContext, names: string[]): string | null {
  // An unclosed block comment runs to the end of the file.
  const content = (ctx.read('Gemfile') ?? '').replace(/^=begin\b[\s\S]*?(?:^=end\b|(?![\s\S]))/gm, '');
  // [ \t]*, not \s*: crossing newlines makes a long run of blank lines quadratic.
  return names.find((name) => new RegExp(`^[ \\t]*gem[\\s(]+['"]${name}['"]`, 'm').test(content)) ?? null;
}

/** Static type checkers for Ruby. `sorbet-runtime` alone only checks at run time, so it is not listed. */
const RUBY_TYPE_GEMS = ['sorbet', 'sorbet-static', 'sorbet-static-and-runtime', 'steep'];

function rubyTypeEvidence(ctx: ScanContext): string | null {
  if (!detectEcosystems(ctx).includes('ruby')) return null;
  if (ctx.has('sorbet/config')) return 'Sorbet configuration (sorbet/config)';
  if (ctx.has('Steepfile')) return 'Steep configuration (Steepfile)';
  const gem = gemfileGem(ctx, RUBY_TYPE_GEMS);
  if (gem) return `${gem} in Gemfile`;
  const gemspec = ctx
    .matching(/^[^/]+\.gemspec$/)
    .find((path) =>
      /add_(?:development_)?dependency\s*\(?\s*['"](?:sorbet|sorbet-static|steep)['"]/.test(
        ctx.read(path) ?? '',
      ),
    );
  return gemspec ? `Sorbet or Steep in ${gemspec}` : null;
}

const RUBY_TEST_GEMS = ['rspec', 'rspec-rails', 'rspec-core', 'minitest', 'test-unit'];
/** RuboCop is both a linter and a formatter; Standard wraps it with a fixed config. */
const RUBY_STYLE_GEMS = ['rubocop', 'rubocop-rails-omakase', 'standard'];

/** A test project references Microsoft.NET.Test.Sdk or uses the MSTest.Sdk project SDK. */
const DOTNET_TEST_PROJECT_RE =
  /Include\s*=\s*["']Microsoft\.NET\.Test\.Sdk["']|\bSdk\s*=\s*["']MSTest\.Sdk[/"']/i;

const DOTNET_PROPS_RE = /(^|\/)(Directory\.(Build|Packages)\.(props|targets)|Packages\.props)$/i;
const DOTNET_ANALYZER_RE =
  /StyleCop\.Analyzers|Roslynator|SonarAnalyzer|Meziantou\.Analyzer|Microsoft\.CodeAnalysis\.(NetAnalyzers|Analyzers)|\bEnableNETAnalyzers\b|\bAnalysisMode\b|\bAnalysisLevel\b|\bEnforceCodeStyleInBuild\b/;
const DOTNET_EDITORCONFIG_RULE_RE =
  /^\s*(dotnet_diagnostic\.|dotnet_analyzer_diagnostic\.|dotnet_code_quality)/m;

/** Roslyn analyzers: packages or properties in MSBuild files, or rule severities in `.editorconfig` / `.globalconfig`. */
export function dotnetAnalyzerEvidence(ctx: ScanContext): string | null {
  if (own(ctx.matching(/\.(cs|vb)proj$/)).length === 0) return null;
  const msbuild = own(ctx.matching(/(\.(cs|vb)proj|\.props|\.targets)$/)).find(
    (path) =>
      (path.endsWith('proj') || DOTNET_PROPS_RE.test(path)) && DOTNET_ANALYZER_RE.test(ctx.read(path) ?? ''),
  );
  if (msbuild) return `.NET analyzers configured in ${msbuild}`;
  const config = own(ctx.matching(/(^|\/)(\.editorconfig|\.globalconfig|[^/]+\.globalconfig)$/)).find(
    (path) => DOTNET_EDITORCONFIG_RULE_RE.test(ctx.read(path) ?? ''),
  );
  return config ? `.NET analyzer rule severities in ${config}` : null;
}

/** A test SDK declared once for all projects (central package management or Directory.Build.props). */
function dotnetCentralTestSdk(ctx: ScanContext): string | null {
  if (own(ctx.matching(/\.(cs|vb)proj$/)).length === 0) return null;
  const props = own(ctx.matching(/\.(props|targets)$/)).find(
    (path) =>
      DOTNET_PROPS_RE.test(path) && /Microsoft\.NET\.Test\.Sdk|MSTest\.Sdk/.test(ctx.read(path) ?? ''),
  );
  return props ? `.NET test SDK declared in ${props} (dotnet test)` : null;
}

function dotnetTestEvidence(ctx: ScanContext): string | null {
  const project = own(ctx.matching(/\.csproj$/)).find((path) =>
    DOTNET_TEST_PROJECT_RE.test((ctx.read(path) ?? '').replace(/<!--[\s\S]*?(?:-->|$)/g, '')),
  );
  return project ? `.NET test project ${project} (dotnet test)` : dotnetCentralTestSdk(ctx);
}

const TEST_FILE_RE =
  /(\.(test|spec)\.[jt]sx?$)|(_test\.go$)|(_test\.rb$)|(Tests?\.cs$)|((^|\/)test_[^/]+\.py$)|([^/]+_test\.py$)|(Tests?\.java$)|(_spec\.rb$)|((^|\/)tests?\/[^/]+)|(Tests?\.(kt|kts|swift|php)$)|((Spec|Suite|Tests?)\.scala$)|(_test\.(exs|dart|c|cc|cpp|cxx)$)|((^|\/)test_[^/]+\.(c|cc|cpp|cxx)$)|(\.tftest\.(hcl|json)$)|((^|\/)Tests\/[^/]+)/;

const JS_SOURCE_EXT = '(?:js|mjs|cjs|ts|mts|cts|jsx|tsx)';

/** Test-like JS/TS paths, including Node's default `node --test` discovery names. */
const NODE_TEST_CANDIDATE_RE = new RegExp(
  String.raw`(?:\.(?:test|spec)\.${JS_SOURCE_EXT}$|_test\.${JS_SOURCE_EXT}$|(?:^|\/)test(?:-[^/]+)?\.${JS_SOURCE_EXT}$|(?:^|\/)tests?\/.*\.${JS_SOURCE_EXT}$)`,
);

/** `require('node:test')`, `from 'node:test'`, or `import('node:test')`, including subpaths. */
const NODE_TEST_LOAD_RE =
  /(?:\brequire\(\s*['"]node:test(?:\/[^'"]*)?['"]\s*\)|\bfrom\s+['"]node:test(?:\/[^'"]*)?['"]|\bimport\s*\(\s*['"]node:test(?:\/[^'"]*)?['"]\s*\))/;

function nodeBuiltinTestEvidence(ctx: ScanContext): string | null {
  for (const path of ctx.matching(NODE_TEST_CANDIDATE_RE)) {
    const content = ctx.read(path);
    if (content && NODE_TEST_LOAD_RE.test(content)) {
      return `node:test built-in (node --test), e.g. ${path}`;
    }
  }
  return null;
}

/** `#[test]` marks a Rust unit-test function; `#[cfg(test)]` alone is not a test. */
const RUST_TEST_ATTR_RE = /#\[\s*test\s*\]/;

/** Mask comments and string literals before interpreting Rust attributes. */
function rustCodeOnly(source: string): string {
  let code = '';
  for (let i = 0; i < source.length; ) {
    if (source.startsWith('//', i)) {
      const end = source.indexOf('\n', i + 2);
      i = end < 0 ? source.length : end;
      code += ' ';
    } else if (source.startsWith('/*', i)) {
      let depth = 1;
      i += 2;
      while (i < source.length && depth > 0) {
        if (source.startsWith('/*', i)) {
          depth += 1;
          i += 2;
        } else if (source.startsWith('*/', i)) {
          depth -= 1;
          i += 2;
        } else i += 1;
      }
      code += ' ';
    } else {
      const raw = source[i] === 'r' || source[i] === 'b' ? /^(?:br|r)(#*)"/.exec(source.slice(i)) : null;
      const character =
        source[i] === "'"
          ? /^'(?:\\(?:u\{[0-9a-fA-F_]+\}|x[0-9a-fA-F]{2}|.)|[^'\\\r\n])'/.exec(source.slice(i))
          : null;
      if (raw) {
        const end = source.indexOf(`"${raw[1]}`, i + raw[0].length);
        i = end < 0 ? source.length : end + 1 + raw[1]!.length;
        code += ' ';
      } else if (character) {
        i += character[0].length;
        code += ' ';
      } else if (source[i] === '"') {
        i += 1;
        while (i < source.length) {
          if (source[i] === '\\') i += 2;
          else if (source[i++] === '"') break;
        }
        code += ' ';
      } else {
        code += source[i++];
      }
    }
  }
  return code;
}

function rustUnitTestEvidence(ctx: ScanContext): string | null {
  for (const path of ctx.matching(/^src\/.*\.rs$/)) {
    if (RUST_TEST_ATTR_RE.test(rustCodeOnly(ctx.read(path) ?? ''))) {
      return `Rust unit-test attribute (cargo test built-in), e.g. ${path}`;
    }
  }
  return null;
}

export const sensorChecks: Check[] = [
  {
    id: 'SNS-01',
    dimension: 'sensors',
    title: 'Test runner configured',
    points: 6,
    remediation:
      'Wire up a test runner (vitest/jest, pytest, go test, cargo test, node --test…) with a standard entry point — tests are the strongest feedback sensor an agent can run on its own work.',
    run(ctx) {
      const evidence: string[] = [];
      const pkg = rootPackageJson(ctx);
      const testScript: string | undefined = pkg?.scripts?.test;
      if (testScript && !testScript.includes('no test specified')) {
        evidence.push(`package.json test script: "${testScript}"`);
      }
      for (const runner of ['vitest', 'jest', 'mocha', 'ava', '@playwright/test']) {
        if (hasDep(pkg, runner)) evidence.push(`${runner} in package.json`);
      }
      const nodeConfigs = ctx.matching(/(^|\/)(vitest|jest|playwright)\.config\.[cm]?[jt]s$/);
      if (nodeConfigs.length > 0) evidence.push(nodeConfigs[0]!);
      if (ctx.has('pytest.ini') || ctx.has('tox.ini') || pyprojectHas(ctx, '[tool.pytest')) {
        evidence.push('pytest configuration');
      }
      const pythonTest = pythonTestEvidence(ctx);
      if (pythonTest) evidence.push(pythonTest);
      if (ctx.matching(/_test\.go$/).length > 0) evidence.push('Go *_test.go files (go test built-in)');
      const juliaTest = juliaTestEvidence(ctx);
      if (juliaTest) evidence.push(juliaTest);
      if (ctx.has('Cargo.toml')) {
        if (ctx.matching(/(^|\/)tests\/[^/]+\.rs$/).length > 0) {
          evidence.push('Rust tests/ directory (cargo test built-in)');
        } else {
          const unitTests = rustUnitTestEvidence(ctx);
          if (unitTests) evidence.push(unitTests);
        }
      }
      if (ctx.has('pom.xml')) evidence.push('Maven test lifecycle');
      const gradleTest = gradleKotlinEvidence(ctx, 'test');
      if (gradleTest) evidence.push(gradleTest);
      const groovyTest = gradleGroovyTestEvidence(ctx);
      if (groovyTest) evidence.push(groovyTest);
      for (const f of [
        'phpunit.xml',
        'phpunit.xml.dist',
        'phpunit.dist.xml',
        'pest.php',
        'codeception.yml',
        'codeception.yml.dist',
        'behat.yml',
        'behat.yml.dist',
      ]) {
        if (ctx.has(f)) evidence.push(f);
      }
      if (ctx.has('tests/Pest.php')) evidence.push('tests/Pest.php');
      if (ctx.has('.rspec')) evidence.push('.rspec');
      const rubyTestGem = gemfileGem(ctx, RUBY_TEST_GEMS);
      if (rubyTestGem) evidence.push(`${rubyTestGem} in Gemfile`);
      const rTest = rTestEvidence(ctx);
      if (rTest) evidence.push(rTest);
      const dotnetTest = dotnetTestEvidence(ctx);
      if (dotnetTest) evidence.push(dotnetTest);
      const nodeBuiltin = nodeBuiltinTestEvidence(ctx);
      if (nodeBuiltin) evidence.push(nodeBuiltin);
      for (const runner of ['phpunit/phpunit', 'pestphp/pest', 'codeception/codeception', 'behat/behat']) {
        if (hasComposerPackage(ctx, runner)) evidence.push(`${runner} in composer.json`);
      }
      evidence.push(...stackTestEvidence(ctx));
      if (evidence.length > 0) {
        return { passed: true, evidence: `${evidence.slice(0, 3).join('; ')}.` };
      }
      const testFiles = ctx.matching(TEST_FILE_RE);
      return {
        passed: false,
        evidence:
          testFiles.length > 0
            ? `Found ${testFiles.length} test file(s), e.g. ${testFiles[0]}, but no test runner or standard entry point detected.`
            : 'No test runner configuration or test script detected.',
      };
    },
  },
  {
    id: 'SNS-02',
    dimension: 'sensors',
    title: 'Linter configured',
    points: 5,
    remediation:
      'Add a linter config (eslint/biome, ruff, golangci-lint, clippy.toml, rubocop…) — linters give the agent instant, deterministic feedback on every edit.',
    run(ctx) {
      const configs = [
        ...ctx.matching(/(^|\/)\.eslintrc(\.(json|js|cjs|yml|yaml))?$/),
        ...ctx.matching(/(^|\/)eslint\.config\.[cm]?[jt]s$/),
        ...ctx.matching(/(^|\/)biome\.jsonc?$/),
        ...ctx.matching(/(^|\/)(\.)?ruff\.toml$/),
        ...ctx.matching(/(^|\/)\.flake8$/),
        ...ctx.matching(/(^|\/)\.pylintrc$/),
        ...ctx.matching(/(^|\/)\.golangci\.(yml|yaml|toml)$/),
        ...ctx.matching(/(^|\/)clippy\.toml$/),
        ...ctx.matching(/(^|\/)\.rubocop\.yml$/),
        ...ctx.matching(/(^|\/)checkstyle\.xml$/),
        ...ctx.matching(/(^|\/)phpcs\.xml(\.dist)?$/),
        ...ctx.matching(/(^|\/)\.phpcs\.xml(\.dist)?$/),
        ...ctx.matching(/(^|\/)ecs\.php$/),
        ...ctx.matching(/(^|\/)rector\.php$/),
      ];
      configs.push(...stackLintEvidence(ctx));
      if (pyprojectHas(ctx, '[tool.ruff')) configs.push('pyproject.toml [tool.ruff]');
      const rubyLinter = gemfileGem(ctx, RUBY_STYLE_GEMS);
      if (rubyLinter) configs.push(`${rubyLinter} in Gemfile`);
      const dotnetLinter = dotnetAnalyzerEvidence(ctx);
      if (dotnetLinter) configs.push(dotnetLinter);
      const gradleLinter = gradleKotlinEvidence(ctx, 'lint');
      if (gradleLinter) configs.push(gradleLinter);
      for (const pkg of ['squizlabs/php_codesniffer', 'symplify/easy-coding-standard', 'rector/rector']) {
        if (hasComposerPackage(ctx, pkg)) configs.push(`${pkg} in composer.json`);
      }
      const pkg = rootPackageJson(ctx);
      if (hasDep(pkg, 'eslint') || hasDep(pkg, '@biomejs/biome') || hasDep(pkg, 'oxlint')) {
        configs.push('linter in package.json devDependencies');
      }
      return configs.length > 0
        ? { passed: true, evidence: `Found: ${[...new Set(configs)].slice(0, 3).join(', ')}.` }
        : { passed: false, evidence: 'No linter configuration detected.' };
    },
  },
  {
    id: 'SNS-03',
    dimension: 'sensors',
    title: 'Type checking in place',
    points: 4,
    remediation:
      'Enable static type checking (tsconfig.json with strict: true, mypy/pyright/ty for Python) — typed code is dramatically more harnessable: the compiler catches agent mistakes for free.',
    run(ctx) {
      const ecosystems = detectEcosystems(ctx);
      const staticLangs = ecosystems.filter((e) => ['go', 'rust', 'java', 'dotnet'].includes(e));
      const evidence: string[] = [];
      const tsconfigs = ctx.matching(/(^|\/)tsconfig(\..+)?\.json$/);
      if (tsconfigs.length > 0) {
        const strict = tsconfigs.some((t) => /"strict"\s*:\s*true/.test(ctx.read(t) ?? ''));
        evidence.push(`${tsconfigs[0]}${strict ? ' (strict: true)' : ' (strict mode not detected)'}`);
      }
      if (ctx.has('mypy.ini') || pyprojectHas(ctx, '[tool.mypy')) evidence.push('mypy configuration');
      if (ctx.has('pyrightconfig.json') || pyprojectHas(ctx, '[tool.pyright'))
        evidence.push('pyright configuration');
      if (hasTyConfig(ctx)) evidence.push('ty configuration');
      const rubyTypes = rubyTypeEvidence(ctx);
      if (rubyTypes) evidence.push(rubyTypes);
      if (!staticLangs.includes('java')) {
        const gradleTypeChecker = gradleKotlinEvidence(ctx, 'types');
        if (gradleTypeChecker) evidence.push(gradleTypeChecker);
      }
      const phpstan = phpstanConfigEvidence(ctx);
      if (phpstan) evidence.push(phpstan);
      for (const f of ['psalm.xml', 'psalm.xml.dist']) {
        if (ctx.has(f)) evidence.push(f);
      }
      for (const pkg of ['phpstan/phpstan', 'larastan/larastan', 'vimeo/psalm']) {
        if (hasComposerPackage(ctx, pkg)) evidence.push(`${pkg} in composer.json`);
      }
      evidence.push(...stackTypeEvidence(ctx));
      if (staticLangs.length > 0) {
        evidence.push(`statically typed language(s): ${staticLangs.join(', ')} (compiler-enforced)`);
      }
      if (evidence.length > 0) {
        return { passed: true, evidence: `${evidence.join('; ')}.` };
      }
      return {
        passed: false,
        evidence:
          ecosystems.length === 0
            ? 'No language ecosystem detected, and no type-checker configuration found.'
            : `No type-checker configuration for detected ecosystem(s): ${ecosystems.join(', ')}.`,
      };
    },
  },
  {
    id: 'SNS-04',
    dimension: 'sensors',
    title: 'Formatter configured',
    points: 3,
    remediation:
      'Add an auto-formatter (prettier/biome, black or ruff format, gofmt/rustfmt are built-in) — formatting noise in diffs hides real agent mistakes from review.',
    run(ctx) {
      const ecosystems = detectEcosystems(ctx);
      const evidence: string[] = [];
      const prettier = ctx.matching(
        /(^|\/)(\.prettierrc(\.(json5?|ya?ml|toml|[cm]?[jt]s))?|prettier\.config\.[cm]?[jt]s)$/,
      );
      if (prettier.length > 0) {
        evidence.push('prettier configuration');
      }
      const pkg = rootPackageJson(ctx);
      if (pkg?.prettier !== undefined) evidence.push('prettier key in package.json');
      if (hasDep(pkg, 'prettier') || hasDep(pkg, '@biomejs/biome') || hasDep(pkg, 'oxfmt'))
        evidence.push('formatter in devDependencies');
      if (ctx.matching(/(^|\/)biome\.jsonc?$/).length > 0) evidence.push('biome (formats + lints)');
      if (ctx.matching(/(^|\/)(\.oxfmtrc\.jsonc?|oxfmt\.config\.m?ts)$/).length > 0) {
        evidence.push('oxfmt configuration');
      }
      if (pyprojectHas(ctx, '[tool.black') || pyprojectHas(ctx, '[tool.ruff')) {
        evidence.push('python formatter via pyproject.toml');
      }
      if (ctx.matching(/(^|\/)\.?ruff\.toml$/).length > 0)
        evidence.push('ruff configuration (formats + lints)');
      if (ctx.matching(/(^|\/)\.rubocop\.yml$/).length > 0) {
        evidence.push('rubocop configuration (formats + lints)');
      }
      const rubyFormatter = gemfileGem(ctx, RUBY_STYLE_GEMS);
      if (rubyFormatter) evidence.push(`${rubyFormatter} in Gemfile`);
      // Not the `dotnet` ecosystem: a solution can hold only C++ or F#, which dotnet format does not support.
      if (own(ctx.matching(/\.(cs|vb)proj$/)).length > 0)
        evidence.push('dotnet format (built into .NET SDK)');
      if (ecosystems.includes('go')) evidence.push('gofmt (built into Go toolchain)');
      if (ecosystems.includes('rust')) evidence.push('rustfmt (built into Rust toolchain)');
      if (
        ctx.has('pom.xml') &&
        ctx.read('pom.xml')?.includes('<artifactId>spotless-maven-plugin</artifactId>')
      )
        evidence.push('spotless used in maven');
      const gradleFormatter = gradleKotlinEvidence(ctx, 'format');
      if (gradleFormatter) evidence.push(gradleFormatter);
      if (ctx.has('pint.json')) evidence.push('pint.json');
      for (const f of ['.php-cs-fixer.php', '.php-cs-fixer.dist.php', '.php_cs', '.php_cs.dist']) {
        if (ctx.has(f)) evidence.push(f);
      }
      for (const pkg of ['laravel/pint', 'friendsofphp/php-cs-fixer']) {
        if (hasComposerPackage(ctx, pkg)) evidence.push(`${pkg} in composer.json`);
      }
      evidence.push(...stackFormatEvidence(ctx));
      return evidence.length > 0
        ? { passed: true, evidence: `${[...new Set(evidence)].slice(0, 3).join('; ')}.` }
        : { passed: false, evidence: 'No formatter configuration detected.' };
    },
  },
  {
    id: 'SNS-05',
    dimension: 'sensors',
    title: 'Test files actually exist',
    points: 2,
    remediation:
      'Write at least one real test file — a configured runner with zero tests gives the agent a green light it did not earn.',
    run(ctx) {
      const testFiles = ctx.matching(TEST_FILE_RE);
      return testFiles.length > 0
        ? { passed: true, evidence: `Found ${testFiles.length} test file(s), e.g. ${testFiles[0]}.` }
        : { passed: false, evidence: 'No test files detected (*.test.*, *_test.go, test_*.py, tests/ …).' };
    },
  },
];
