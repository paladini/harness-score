import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { score } from '../src/index.js';
import { InheritedMatches, packageContext } from '../src/package-scores.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { renderTeamMarkdown, renderTeamTerminal } from '../src/report/team.js';
import { renderTeamHtml } from '../src/report/team-html.js';
import { renderTerminal } from '../src/report/terminal.js';
import { buildTeamReport } from '../src/team.js';
import { discoverWorkspaces } from '../src/workspaces.js';
import { fakeContext } from './helpers.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

const names = (files: Record<string, string>) =>
  discoverWorkspaces(fakeContext(files)).packages.map((p) => p.path);

describe('workspace discovery', () => {
  test('npm workspaces with globs and negation', () => {
    expect(
      names({
        'package.json': JSON.stringify({ workspaces: ['packages/*', '!packages/skip'] }),
        'packages/a/package.json': '{"name":"@x/a"}',
        'packages/skip/package.json': '{}',
        'packages/loose/readme.md': 'no manifest',
        'other/b/package.json': '{}',
      }),
    ).toEqual(['packages/a']);
  });

  test('pnpm, yarn object form and nested glob', () => {
    expect(
      names({
        'pnpm-workspace.yaml': 'packages:\n  - \'apps/*\'\n  - "tools/**"\nother: x\n',
        'apps/web/package.json': '{}',
        'tools/a/b/package.json': '{}',
      }),
    ).toEqual(['apps/web', 'tools/a/b']);
    expect(
      names({
        'package.json': JSON.stringify({ workspaces: { packages: ['libs/*'] } }),
        'libs/x/package.json': '{}',
      }),
    ).toEqual(['libs/x']);
  });

  test('cargo members and exclude, go.work, gradle, maven, uv, dotnet, dart, mix', () => {
    expect(
      names({
        'Cargo.toml': '[workspace]\nmembers = [\n  "crates/*",\n]\nexclude = ["crates/old"]\n',
        'crates/a/Cargo.toml': '[package]\nname = "a"\n',
        'crates/old/Cargo.toml': '',
      }),
    ).toEqual(['crates/a']);
    expect(
      names({
        'go.work': 'go 1.22\nuse (\n  ./svc/a\n  ./svc/b\n)\nuse ./c\n',
        'svc/a/go.mod': '',
        'svc/b/go.mod': '',
        'c/go.mod': '',
      }),
    ).toEqual(['c', 'svc/a', 'svc/b']);
    expect(
      names({
        'settings.gradle.kts': 'include(":app", ":libs:core")\n',
        'app/build.gradle.kts': '',
        'libs/core/build.gradle.kts': '',
      }),
    ).toEqual(['app', 'libs/core']);
    expect(
      names({
        'pom.xml': '<modules><module>api</module><module>core</module></modules>',
        'api/pom.xml': '<modules><module>impl</module></modules>',
        'api/impl/pom.xml': '',
        'core/pom.xml': '',
      }),
    ).toEqual(['api', 'api/impl', 'core']);
    expect(
      names({
        'pyproject.toml': '[tool.uv.workspace]\nmembers = ["pkgs/*"]\n',
        'pkgs/one/pyproject.toml': '[project]\nname = "one"\n',
      }),
    ).toEqual(['pkgs/one']);
    expect(
      names({
        'x.sln': 'Project("{1}") = "Api", "src\\Api\\Api.csproj", "{2}"\n',
        'src/Api/Api.csproj': '',
      }),
    ).toEqual(['src/Api']);
    expect(names({ 'melos.yaml': 'packages:\n  - packages/*\n', 'packages/p/pubspec.yaml': '' })).toEqual([
      'packages/p',
    ]);
    expect(names({ 'mix.exs': 'apps_path: "apps"', 'apps/a/mix.exs': '' })).toEqual(['apps/a']);
  });

  test('nx projects and turborepo label', () => {
    const info = discoverWorkspaces(
      fakeContext({
        'nx.json': '{}',
        'turbo.json': '{}',
        'apps/web/project.json': '{}',
        'libs/ui/project.json': '{}',
      }),
    );
    expect(info.packages.map((p) => p.path)).toEqual(['apps/web', 'libs/ui']);
    expect(info.tools).toEqual(['turborepo', 'nx']);
  });

  test('no workspace definition means no packages, folder names alone are not enough', () => {
    expect(names({ 'packages/a/package.json': '{}', 'package.json': '{}' })).toEqual([]);
  });

  test('uses the manifest name', () => {
    const info = discoverWorkspaces(
      fakeContext({
        'package.json': '{"workspaces":["p/*"]}',
        'p/a/package.json': '{"name":"@x/a"}',
      }),
    );
    expect(info.packages[0]!.name).toBe('@x/a');
  });
});

let dir: string;

function write(rel: string, content: string) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-pkgs-'));
  write('package.json', JSON.stringify({ name: 'root', workspaces: ['packages/*'] }));
  write('AGENTS.md', '# Root guide\n\nRun `npm test` before committing.\n');
  write(
    '.github/workflows/ci.yml',
    'on: push\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test\n',
  );
  write(
    'packages/a/package.json',
    JSON.stringify({ name: 'a', scripts: { test: 'vitest', lint: 'eslint .' } }),
  );
  write('packages/a/AGENTS.md', '# Package a\n\nOwn guide.\n');
  write('packages/a/src/index.ts', 'export const a = 1;\n');
  write('packages/a/test/index.test.ts', "import { test } from 'vitest';\ntest('a', () => {});\n");
  write('packages/b/package.json', JSON.stringify({ name: 'b' }));
  write('packages/b/src/index.ts', 'export const b = 1;\n');
});

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('package scores', () => {
  test('are off by default and never change the repository score', () => {
    const plain = score(dir);
    const withPackages = score(dir, { packages: true });
    expect(plain.packages).toBeUndefined();
    const { packages, ...rest } = withPackages;
    expect(rest).toEqual(plain);
    expect(packages?.packages.map((p) => p.path)).toEqual(['packages/a', 'packages/b']);
  });

  test('a package with its own guide, tests and linter scores higher and says where evidence came from', () => {
    const [a, b] = score(dir, { packages: true }).packages!.packages;
    expect(a!.score.percent).toBeGreaterThan(b!.score.percent);
    expect(a!.origins['CTX-01']).toBe('package');
    expect(a!.origins['CI-01']).toBe('inherited');
    const bChecks = b!.checks;
    expect(b!.origins['CTX-01']).toBe('inherited');
    expect(bChecks.find((c) => c.id === 'SNS-05')!.passed).toBe(false);
    expect(b!.failedChecks).toContain('SNS-05');
  });

  test('renders in the terminal and Markdown reports', () => {
    const report = score(dir, { packages: true });
    expect(renderTerminal(report)).toContain('packages/b');
    const md = renderMarkdown(report);
    expect(md).toContain('## Packages');
    expect(md).toContain('| `packages/a` |');
    expect(md).toContain('What a package inherits');
  });

  test('explains a repository without workspaces', () => {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-nopkgs-'));
    fs.writeFileSync(path.join(plain, 'README.md'), '# x\n');
    const report = score(plain, { packages: true });
    expect(report.packages?.packages).toEqual([]);
    expect(renderMarkdown(report)).toContain('No workspace definition found');
    fs.rmSync(plain, { recursive: true, force: true });
  });

  test('team reports summarize the lowest packages', () => {
    const team = buildTeamReport([{ path: dir, report: score(dir, { packages: true }) }]);
    expect(team.repos[0]!.packages?.count).toBe(2);
    expect(renderTeamMarkdown(team)).toContain('## Packages');
    expect(renderTeamTerminal(team)).toContain('Packages (per repository)');
    const plainTeam = buildTeamReport([{ path: dir, report: score(dir) }]);
    expect(plainTeam.repos[0]!.packages).toBeUndefined();
  });

  test('--packages works from the CLI', () => {
    const out = spawnSync(process.execPath, [CLI, dir, '--packages', '--json', '--quiet'], {
      encoding: 'utf8',
    });
    expect(JSON.parse(out.stdout).packages.packages).toHaveLength(2);
  });

  test('scores hundreds of packages quickly', () => {
    const big = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-big-'));
    fs.writeFileSync(path.join(big, 'package.json'), JSON.stringify({ workspaces: ['packages/*'] }));
    for (let i = 0; i < 300; i += 1) {
      const p = path.join(big, 'packages', `p${i}`);
      fs.mkdirSync(path.join(p, 'src'), { recursive: true });
      fs.writeFileSync(path.join(p, 'package.json'), `{"name":"p${i}"}`);
      fs.writeFileSync(path.join(p, 'src', 'a.ts'), 'export {}\n');
    }
    const started = Date.now();
    const report = score(big, { packages: true });
    expect(report.packages!.packages).toHaveLength(300);
    expect(Date.now() - started).toBeLessThan(15000);
    fs.rmSync(big, { recursive: true, force: true });
  });
});

describe('shared inherited matches', () => {
  test('give exactly the lists a plain filter over the merged files would', () => {
    const root = fakeContext({
      'AGENTS.md': 'root',
      'eslint.config.js': '',
      '.github/workflows/ci.yml': '',
      '.github/CODEOWNERS': '',
      'packages/a/AGENTS.md': 'own',
      'packages/a/src/a.test.ts': '',
      'packages/a/.github/extra.yml': '',
    });
    const own = ['.github/extra.yml', 'AGENTS.md', 'src/a.test.ts'];
    const inherited = ['.github/CODEOWNERS', '.github/workflows/ci.yml', 'AGENTS.md', 'eslint.config.js'];
    const ctx = packageContext(root, 'packages/a', own, new InheritedMatches(inherited));
    const plain = packageContext(root, 'packages/a', own, null);
    expect(plain.files).toEqual(own);
    const merged = [...new Set([...own, ...inherited])].sort();
    expect(ctx.files).toEqual(merged);
    for (const re of [/\.yml$/, /^\.github\//, /AGENTS\.md$/, /test/, /nothing/]) {
      expect(ctx.matching(re)).toEqual(merged.filter((f) => re.test(f)));
      expect(ctx.matching(re)).toEqual(merged.filter((f) => re.test(f))); // second call hits the cache
    }
    expect(ctx.matchingGlob?.('.github/**')).toEqual(merged.filter((f) => f.startsWith('.github/')));
    expect(ctx.read('AGENTS.md')).toBe('own');
  });
});

describe('more workspace definitions and report edge cases', () => {
  test('lerna, rush, bazel, melos-less dart and brace globs', () => {
    expect(
      names({
        'lerna.json': '{"packages":["mods/*"]}',
        'mods/a/package.json': '{}',
        'mods/b/package.json': '{}',
      }),
    ).toEqual(['mods/a', 'mods/b']);
    expect(names({ 'lerna.json': '{}', 'packages/a/package.json': '{}' })).toEqual(['packages/a']);
    expect(
      names({ 'rush.json': '{"projects":[{"projectFolder":"apps/web"}]}', 'apps/web/package.json': '{}' }),
    ).toEqual(['apps/web']);
    expect(
      names({ 'MODULE.bazel': '', 'svc/BUILD.bazel': '', 'svc/api/BUILD': '', 'top/BUILD': '' }),
    ).toEqual(['svc', 'svc/api', 'top']);
    expect(
      names({
        'pubspec.yaml': 'name: r\nworkspace:\n  - pkgs/a\n',
        'pkgs/a/pubspec.yaml': '',
      }),
    ).toEqual(['pkgs/a']);
    expect(
      names({
        'package.json': '{"workspaces":["{web,api}/*"]}',
        'web/x/package.json': '{}',
        'api/y/package.json': '{}',
        'cli/z/package.json': '{}',
      }),
    ).toEqual(['api/y', 'web/x']);
  });

  test('a definition that declares nothing that exists says so', () => {
    const plain = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-empty-'));
    fs.writeFileSync(path.join(plain, 'package.json'), '{"workspaces":["nope/*"]}');
    const report = score(plain, { packages: true });
    expect(report.packages?.tools).toEqual(['npm']);
    expect(renderMarkdown(report)).toContain('declares no package folder');
    expect(renderTerminal(report)).toContain('declares no package folder');
    fs.rmSync(plain, { recursive: true, force: true });
  });

  test('long package lists are cut in the terminal but complete in Markdown', () => {
    const many = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-many-'));
    fs.writeFileSync(path.join(many, 'package.json'), '{"workspaces":["p/*"]}');
    for (let i = 0; i < 35; i += 1) {
      fs.mkdirSync(path.join(many, 'p', `n${i}`), { recursive: true });
      fs.writeFileSync(path.join(many, 'p', `n${i}`, 'package.json'), '{}');
    }
    const report = score(many, { packages: true });
    expect(renderTerminal(report)).toContain('and 5 more');
    expect(renderMarkdown(report).match(/\| `p\/n\d+` \|/g)).toHaveLength(35);
    fs.rmSync(many, { recursive: true, force: true });
  });

  test('flags an incomplete repository scan', () => {
    const report = score(dir, { packages: true });
    report.packages!.complete = false;
    expect(renderMarkdown(report)).toContain('scan was incomplete');
    expect(renderTerminal(report)).toContain('scan was incomplete');
  });
});

describe('inherited credit stays visible', () => {
  const l4 = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures', 'level-4');
  let fx: string;

  beforeAll(() => {
    fx = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-l4-'));
    fs.cpSync(l4, fx, { recursive: true });
    const manifest = fs.existsSync(path.join(fx, 'package.json'))
      ? JSON.parse(fs.readFileSync(path.join(fx, 'package.json'), 'utf8'))
      : {};
    fs.writeFileSync(
      path.join(fx, 'package.json'),
      JSON.stringify({ ...manifest, workspaces: ['packages/*'] }),
    );
    fs.mkdirSync(path.join(fx, 'packages', 'empty'), { recursive: true });
    fs.writeFileSync(path.join(fx, 'packages', 'empty', 'package.json'), '{"name":"empty"}');
    fs.mkdirSync(path.join(fx, 'packages', 'real', 'src'), { recursive: true });
    fs.writeFileSync(path.join(fx, 'packages', 'real', 'package.json'), '{"name":"real"}');
    fs.writeFileSync(path.join(fx, 'packages', 'real', 'src', 'a.ts'), 'export {};\n');
  });

  afterAll(() => fs.rmSync(fx, { recursive: true, force: true }));

  test('a package with no source of its own is flagged and kept out of the averages', () => {
    const report = score(fx, { packages: true }).packages!;
    const empty = report.packages.find((p) => p.path === 'packages/empty')!;
    const real = report.packages.find((p) => p.path === 'packages/real')!;
    expect(empty.noOwnCode).toBe(true);
    expect(empty.level.index).toBe(4);
    expect(empty.ownLevel.index).toBeLessThan(2);
    expect(empty.inheritedPoints).toBeGreaterThan(empty.ownScore.earned);
    expect(real.noOwnCode).toBe(false);
    expect(report.withoutOwnCode).toBe(1);
    expect(report.levels.reduce((a, b) => a + b, 0)).toBe(1);
    expect(report.averagePercent).toBe(real.score.percent);
    const md = renderMarkdown(score(fx, { packages: true }));
    expect(md).toContain('inherits everything');
    expect(renderTerminal(score(fx, { packages: true }))).toContain(
      `own files: L${real.ownLevel.index} · ${real.ownScore.percent}%`,
    );
  });

  test('a package with code but no tests is not credited tests or the test suite from the root', () => {
    const real = score(fx, { packages: true }).packages!.packages.find((p) => p.path === 'packages/real')!;
    expect(real.origins['SNS-01']).toBeUndefined();
    expect(real.origins['SNS-05']).toBeUndefined();
    expect(real.failedChecks).toContain('SNS-05');
  });

  test('team summary leaves out packages without code of their own', () => {
    const team = buildTeamReport([{ path: fx, report: score(fx, { packages: true }) }]);
    expect(team.repos[0]!.packages?.count).toBe(1);
    expect(team.repos[0]!.packages?.lowest.map((p) => p.path)).toEqual(['packages/real']);
  });
});

describe('workspace globs cannot leave the root', () => {
  test('parent, absolute and dot-dot patterns find nothing and read nothing outside', () => {
    const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-out-'));
    const root = path.join(outer, 'repo');
    fs.mkdirSync(path.join(outer, 'x'), { recursive: true });
    fs.writeFileSync(path.join(outer, 'x', 'package.json'), '{"name":"outside"}');
    fs.mkdirSync(path.join(root, 'packages', 'in'), { recursive: true });
    fs.writeFileSync(path.join(root, 'packages', 'in', 'package.json'), '{"name":"inside"}');
    const escapes = [
      '../x',
      '../*',
      `${outer}/x`,
      '/etc/*',
      'packages/../../x',
      'packages/../../*',
      './../x',
    ];
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ workspaces: escapes }));
    const report = score(root, { packages: true }).packages!;
    expect(report.packages).toEqual([]);
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ workspaces: [...escapes, 'packages/*'] }),
    );
    const mixed = score(root, { packages: true }).packages!;
    expect(mixed.packages.map((p) => p.path)).toEqual(['packages/in']);
    expect(JSON.stringify(mixed)).not.toContain('outside');
    fs.rmSync(outer, { recursive: true, force: true });
  });
});

describe('team HTML report', () => {
  test('shows the lowest packages of each repository under its row, escaped', () => {
    const team = buildTeamReport([{ path: dir, report: score(dir, { packages: true }) }]);
    team.repos[0]!.packages!.lowest[0]!.path = '<b>x</b>';
    const html = renderTeamHtml(team);
    expect(html).toContain('2 packages with code, average');
    expect(html).toContain('<code>&lt;b&gt;x&lt;/b&gt;</code>');
    expect(html).not.toContain('<b>x</b>');
    const plain = renderTeamHtml(buildTeamReport([{ path: dir, report: score(dir) }]));
    expect(plain).not.toContain('with code, average');
  });
});
