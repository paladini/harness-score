import type { Check, CheckOutcome, ScanContext } from '../types.js';
import { compareLexically } from '../util.js';

/**
 * Monorepo support for the sensor checks. Tests, linters and type checkers are often configured per
 * package (`packages/api/package.json`, `pkgs/http/pubspec.yaml`, `services/billing/go.mod`) while the
 * repository root only holds a workspace file. A sensor that fails at the root is retried inside each
 * package, using the same evidence rules against a context re-rooted at the package. Credit can only
 * be added this way: a root pass is never replaced, and a package that is not found changes nothing.
 */

const MANIFEST_RE =
  /^(package\.json|pyproject\.toml|setup\.py|requirements\.txt|go\.mod|Cargo\.toml|pom\.xml|pubspec\.yaml|mix\.exs|Package\.swift|composer\.json|Gemfile|build\.sbt|CMakeLists\.txt|[^/]+\.csproj)$/;

/** Directories that conventionally hold workspace packages. */
const PACKAGE_PARENTS = [
  'packages',
  'apps',
  'services',
  'libs',
  'pkgs',
  'crates',
  'modules',
  'components',
  'projects',
  'plugins',
];

/** Never treated as packages: examples and fixtures say nothing about the repository's own checks. */
const IGNORED_RE =
  /(^|\/)(node_modules|deps|vendor|vendored|third[-_]?party|external|extern|examples?|samples?|fixtures?|testdata|docs?|e2e|benchmarks?|demo|demos|\.[^/]+)(\/|$)/i;

/** Copied third-party code, by the folder names people keep it in. Used only for the wider search. */
const COPIED_RE =
  /(^|\/)(_?vendor(s|ed)?|3rd[-_]?party|third[-_]?part(y|ies)|externals?|submodules?|forks?|sources_(non_)?forked|dependencies|pods|carthage|cargokit|bats(-core)?)(\/|$)/i;

const MAX_PACKAGES = 24;
/** Folders between the root and the manifest, at most. */
const MAX_NESTED_DEPTH = 3;

function declaredParents(ctx: ScanContext): string[] {
  const out = new Set(PACKAGE_PARENTS);
  const add = (glob: string) => {
    const m = /^\.?\/?([^*/][^*]*?)\/\*/.exec(glob.trim());
    if (m?.[1]) out.add(m[1].replace(/\/+$/, ''));
  };
  const pkg = ctx.read('package.json');
  if (pkg) {
    try {
      const parsed = JSON.parse(pkg) as { workspaces?: string[] | { packages?: string[] } };
      const ws = Array.isArray(parsed.workspaces) ? parsed.workspaces : (parsed.workspaces?.packages ?? []);
      for (const g of ws) if (typeof g === 'string') add(g);
    } catch {}
  }
  for (const m of (ctx.read('pnpm-workspace.yaml') ?? '').matchAll(/^\s*-\s*['"]?([^'"\n]+)/gm)) add(m[1]!);
  for (const m of (ctx.read('Cargo.toml') ?? '').matchAll(/"([^"]+\/\*)"/g)) add(m[1]!);
  for (const m of (ctx.read('go.work') ?? '').matchAll(/^\s*(?:use\s+)?\.\/([^\s)]+)/gm)) {
    const parent = m[1]!.split('/').slice(0, -1).join('/');
    if (parent) out.add(parent);
  }
  return [...out];
}

/** Package directories (relative, no trailing slash), sorted, capped. */
export function packageDirs(ctx: ScanContext): string[] {
  const rootHasManifest = ctx.files.some((f) => !f.includes('/') && MANIFEST_RE.test(f));
  const parents = declaredParents(ctx);
  const dirs = new Set<string>();
  for (const file of ctx.files) {
    const parts = file.split('/');
    const name = parts[parts.length - 1]!;
    if (parts.length < 2 || !MANIFEST_RE.test(name)) continue;
    const dir = parts.slice(0, -1).join('/');
    if (IGNORED_RE.test(dir)) continue;
    const parent = parts.slice(0, -2).join('/');
    const underParent = parts.length >= 3 && parents.includes(parent);
    const topLevelWithoutRootManifest = parts.length === 2 && !rootHasManifest;
    if (underParent || topLevelWithoutRootManifest) dirs.add(dir);
  }
  return [...dirs].sort().slice(0, MAX_PACKAGES);
}

/** A test file by name, in the layouts of the ecosystems in MANIFEST_RE. */
const TEST_FILE_RE =
  /(\.(test|spec|cy)\.[cm]?[jt]sx?$)|(_test\.(go|rb|dart|exs|cc?|cpp|py)$)|((^|\/)(tests?|__tests__|spec)\/)|((^|\/)(test_[^/]+\.py|run-tests?\.[cm]?[jt]s)$)|(Tests?\.(cs|java|kt|swift|php)$)/;

/** Tests that create-react-app, Flutter and Angular write into every new project. */
const TEMPLATE_TEST_RE =
  /(^|\/)(App\.test\.[jt]sx?|setupTests\.[jt]s|widget_test\.dart|app\.component\.spec\.ts|RunnerTests\.swift)$/;

/**
 * Every other nested project (`api/package.json`, `frontend/app/pubspec.yaml`), shallowest first. Only SNS-01
 * uses this wider list, and only for projects that hold a test file: a folder outside the conventional parents
 * is weaker evidence, and a linter or type checker found there may cover a small helper only.
 */
export function nestedTestDirs(ctx: ScanContext): string[] {
  const known = new Set(packageDirs(ctx));
  const skipped = (path: string) => IGNORED_RE.test(path) || COPIED_RE.test(path);
  const tests = ctx.matching(TEST_FILE_RE).filter((f) => !skipped(f) && !TEMPLATE_TEST_RE.test(f));
  const dirs = new Set<string>();
  for (const file of ctx.files) {
    const parts = file.split('/');
    const name = parts[parts.length - 1]!;
    if (parts.length < 2 || parts.length > MAX_NESTED_DEPTH + 1 || !MANIFEST_RE.test(name)) continue;
    // A nested CMake project is usually a copied library.
    if (name === 'CMakeLists.txt') continue;
    const dir = parts.slice(0, -1).join('/');
    if (known.has(dir) || dirs.has(dir) || skipped(dir)) continue;
    if (tests.some((test) => test.startsWith(`${dir}/`))) dirs.add(dir);
  }
  const depth = (dir: string) => dir.split('/').length;
  return [...dirs].sort((a, b) => depth(a) - depth(b) || compareLexically(a, b)).slice(0, MAX_PACKAGES);
}

function scoped(ctx: ScanContext, dir: string): ScanContext {
  const prefix = `${dir}/`;
  const files = ctx.files.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length));
  const set = new Set(files);
  return {
    root: `${ctx.root}/${dir}`,
    files,
    truncated: ctx.truncated,
    has: (p) => set.has(p),
    hasDirectory: (p) => files.some((f) => f.startsWith(`${p}/`)),
    read: (p) => (set.has(p) ? ctx.read(prefix + p) : null),
    matching: (re) => files.filter((f) => re.test(f)),
  };
}

/** Wraps a sensor so a root failure is retried in each workspace package. */
export function withPackages(check: Check): Check {
  const run = check.run.bind(check);
  return {
    ...check,
    run(ctx): CheckOutcome {
      const rootResult = run(ctx);
      if (rootResult.passed) return rootResult;
      const dirs = check.id === 'SNS-01' ? [...packageDirs(ctx), ...nestedTestDirs(ctx)] : packageDirs(ctx);
      for (const dir of dirs) {
        const result = run(scoped(ctx, dir));
        if (result.passed) {
          return { ...result, evidence: `${result.evidence.replace(/\.$/, '')} (package ${dir}).` };
        }
      }
      return rootResult;
    },
  };
}
