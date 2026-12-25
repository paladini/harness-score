import type { ScanContext } from './types.js';

/**
 * Workspace discovery for per-package scores. Packages come only from real workspace definitions
 * (`package.json` workspaces, `pnpm-workspace.yaml`, `Cargo.toml`, `go.work`, `settings.gradle`, ...), never
 * from folder naming conventions, so a package list can be explained by pointing at the file that declared it.
 */

/** Which definition declared a package. */
export type WorkspaceSource =
  | 'npm'
  | 'pnpm'
  | 'lerna'
  | 'rush'
  | 'nx'
  | 'cargo'
  | 'go'
  | 'gradle'
  | 'maven'
  | 'bazel'
  | 'uv'
  | 'dotnet'
  | 'dart'
  | 'mix';

export interface WorkspacePackage {
  /** Directory relative to the repository root, POSIX separators, no trailing slash. */
  path: string;
  /** Name from the package manifest when it has one, otherwise the directory path. */
  name: string;
  source: WorkspaceSource;
}

export interface WorkspaceInfo {
  /** Tools whose workspace definition was found at the root, in detection order. */
  tools: string[];
  /** Sorted by path, de-duplicated, never the root itself. */
  packages: WorkspacePackage[];
}

const PROJECT_FILE_RE =
  /^(package\.json|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml|pubspec\.yaml|mix\.exs|project\.json|build\.gradle(\.kts)?|BUILD(\.bazel)?|[^/]+\.(csproj|fsproj|vbproj))$/;

/** Everything a glob can match: directories that exist in the scan, and which of them hold a project file. */
interface DirIndex {
  dirs: Set<string>;
  projects: Set<string>;
}

function indexDirs(files: readonly string[]): DirIndex {
  const dirs = new Set<string>();
  const projects = new Set<string>();
  for (const file of files) {
    const slash = file.lastIndexOf('/');
    if (slash < 0) continue;
    let dir = file.slice(0, slash);
    if (PROJECT_FILE_RE.test(file.slice(slash + 1))) projects.add(dir);
    while (dir && !dirs.has(dir)) {
      dirs.add(dir);
      const up = dir.lastIndexOf('/');
      dir = up < 0 ? '' : dir.slice(0, up);
    }
  }
  return { dirs, projects };
}

function normalizeEntry(entry: string): string {
  return entry
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '')
    .replace(/\/package\.json$/, '');
}

function globRegex(glob: string): RegExp {
  let out = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i += 1;
        if (glob[i + 1] === '/') {
          i += 1;
          out += '(?:.*/)?';
        } else out += '.*';
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '{') out += '(?:';
    else if (c === '}') out += ')';
    else if (c === ',' && out.includes('(?:')) out += '|';
    else out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

/** Directories selected by include globs minus exclude globs (a leading `!` excludes). */
function resolveGlobs(patterns: string[], index: DirIndex): string[] {
  const include: string[] = [];
  const exclude: RegExp[] = [];
  for (const raw of patterns) {
    const negated = raw.trim().startsWith('!');
    const entry = normalizeEntry(negated ? raw.trim().slice(1) : raw);
    if (!entry || entry === '.' || entry.startsWith('../')) continue;
    if (negated) exclude.push(globRegex(entry));
    else include.push(entry);
  }
  const out = new Set<string>();
  for (const entry of include) {
    if (!/[*?{]/.test(entry)) {
      if (index.dirs.has(entry)) out.add(entry);
      continue;
    }
    const re = globRegex(entry);
    for (const dir of index.projects)
      if (re.test(dir) && !dir.split('/').includes('node_modules')) out.add(dir);
  }
  return [...out].filter((dir) => !exclude.some((re) => re.test(dir)));
}

/** Quoted strings inside the first `[ ... ]` that follows `key =` or `key:` in the text. */
function listAfter(text: string, key: string): string[] {
  const m = new RegExp(`(?:^|\\n)\\s*"?${key}"?\\s*[=:]\\s*\\[([^\\]]*)\\]`).exec(text);
  return m ? [...m[1]!.matchAll(/["']([^"'\n]+)["']/g)].map((x) => x[1]!) : [];
}

/** `- item` lines in the YAML block that follows `key:`. */
function yamlList(text: string, key: string): string[] {
  const out: string[] = [];
  let inBlock = false;
  for (const line of text.split(/\r?\n/)) {
    if (new RegExp(`^${key}\\s*:`).test(line)) {
      inBlock = true;
      continue;
    }
    if (!inBlock) continue;
    const item = /^\s*-\s*['"]?([^'"#\n]+?)['"]?\s*(?:#.*)?$/.exec(line);
    if (item) out.push(item[1]!);
    else if (/^\S/.test(line)) inBlock = false;
  }
  return out;
}

function packageJsonWorkspaces(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { workspaces?: unknown };
    const ws = parsed.workspaces;
    const list = Array.isArray(ws) ? ws : (ws as { packages?: unknown } | undefined)?.packages;
    return Array.isArray(list) ? list.filter((g): g is string => typeof g === 'string') : [];
  } catch {
    return [];
  }
}

function tomlSection(text: string, header: string): string | null {
  const m = new RegExp(`^\\[${header.replace(/\./g, '\\.')}\\]\\s*$`, 'm').exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const next = /^\[/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

function goWorkDirs(text: string): string[] {
  const out: string[] = [];
  const block = /^use\s*\(([^)]*)\)/m.exec(text);
  if (block)
    for (const line of block[1]!.split(/\r?\n/)) if (line.trim()) out.push(line.trim().split(/\s+/)[0]!);
  for (const m of text.matchAll(/^use\s+([^\s(]+)/gm)) out.push(m[1]!);
  return out;
}

function gradleModules(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\binclude(?:Flat)?\b\s*\(?([^)\n]*(?:\n\s*,[^)\n]*)*)/g)) {
    for (const s of m[1]!.matchAll(/["']:?([^"']+)["']/g)) out.push(s[1]!.replace(/:/g, '/'));
  }
  return out;
}

function mavenModules(
  read: (p: string) => string | null,
  dir: string,
  seen: Set<string>,
  out: string[],
): void {
  const pom = read(dir ? `${dir}/pom.xml` : 'pom.xml');
  if (!pom) return;
  for (const m of pom.matchAll(/<module>\s*([^<\s]+)\s*<\/module>/g)) {
    const child = normalizeEntry(dir ? `${dir}/${m[1]}` : m[1]!).replace(/(^|\/)\.\//g, '$1');
    if (seen.has(child) || child.includes('..')) continue;
    seen.add(child);
    out.push(child);
    mavenModules(read, child, seen, out);
  }
}

function dotnetProjects(sln: string): string[] {
  const out: string[] = [];
  for (const m of sln.matchAll(/^Project\("[^"]*"\)\s*=\s*"[^"]*",\s*"([^"]+\.[a-z]+proj)"/gim)) {
    const dir = m[1]!.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
    if (dir) out.push(dir);
  }
  return out;
}

function nameOf(ctx: ScanContext, dir: string): string {
  const pkg = ctx.read(`${dir}/package.json`);
  if (pkg) {
    const m = /"name"\s*:\s*"([^"]+)"/.exec(pkg);
    if (m) return m[1]!;
  }
  const cargo = ctx.read(`${dir}/Cargo.toml`);
  if (cargo) {
    const m = /\[package\][^[]*?\bname\s*=\s*"([^"]+)"/.exec(cargo);
    if (m) return m[1]!;
  }
  const py = ctx.read(`${dir}/pyproject.toml`);
  if (py) {
    const m = /\[project\][^[]*?\bname\s*=\s*"([^"]+)"/.exec(py);
    if (m) return m[1]!;
  }
  return dir;
}

/** Packages declared by the workspace definitions at the repository root. */
export function discoverWorkspaces(ctx: ScanContext): WorkspaceInfo {
  const index = indexDirs(ctx.files);
  const tools: string[] = [];
  const found = new Map<string, WorkspaceSource>();
  const add = (source: WorkspaceSource, dirs: string[]) => {
    for (const dir of dirs) if (dir && dir !== '.' && !found.has(dir)) found.set(dir, source);
  };
  const rootRead = (p: string) => ctx.read(p);

  const pkgJson = ctx.read('package.json');
  const npmGlobs = packageJsonWorkspaces(pkgJson);
  const pnpm = ctx.read('pnpm-workspace.yaml');
  if (pnpm) {
    tools.push('pnpm');
    add('pnpm', resolveGlobs(yamlList(pnpm, 'packages'), index));
  }
  if (npmGlobs.length > 0) {
    tools.push(ctx.has('yarn.lock') ? 'yarn' : 'npm');
    add('npm', resolveGlobs(npmGlobs, index));
  }
  if (ctx.has('turbo.json')) tools.push('turborepo');
  const lerna = ctx.read('lerna.json');
  if (lerna) {
    tools.push('lerna');
    let globs: string[] = [];
    try {
      const parsed = JSON.parse(lerna) as { packages?: unknown };
      if (Array.isArray(parsed.packages))
        globs = parsed.packages.filter((g): g is string => typeof g === 'string');
    } catch {}
    add('lerna', resolveGlobs(globs.length > 0 ? globs : ['packages/*'], index));
  }
  const rush = ctx.read('rush.json');
  if (rush) {
    tools.push('rush');
    add(
      'rush',
      resolveGlobs(
        [...rush.matchAll(/"projectFolder"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!),
        index,
      ),
    );
  }
  if (ctx.has('nx.json')) {
    tools.push('nx');
    const dirs = ctx
      .matching(/(^|\/)project\.json$/)
      .map((f) => f.split('/').slice(0, -1).join('/'))
      .filter((d) => d && !d.split('/').includes('node_modules'));
    add('nx', dirs);
    if (dirs.length === 0) add('nx', resolveGlobs(['apps/*', 'libs/*', 'packages/*'], index));
  }
  const cargo = ctx.read('Cargo.toml');
  const cargoWs = cargo ? tomlSection(cargo, 'workspace') : null;
  if (cargoWs !== null) {
    tools.push('cargo');
    add(
      'cargo',
      resolveGlobs(
        [...listAfter(cargoWs, 'members'), ...listAfter(cargoWs, 'exclude').map((e) => `!${e}`)],
        index,
      ),
    );
  }
  const goWork = ctx.read('go.work');
  if (goWork) {
    tools.push('go');
    add('go', resolveGlobs(goWorkDirs(goWork), index));
  }
  const gradle = ctx.read('settings.gradle.kts') ?? ctx.read('settings.gradle');
  if (gradle) {
    tools.push('gradle');
    add('gradle', resolveGlobs(gradleModules(gradle), index));
  }
  if (ctx.has('pom.xml')) {
    const modules: string[] = [];
    mavenModules(rootRead, '', new Set(), modules);
    if (modules.length > 0) {
      tools.push('maven');
      add('maven', resolveGlobs(modules, index));
    }
  }
  if (ctx.has('MODULE.bazel') || ctx.has('WORKSPACE') || ctx.has('WORKSPACE.bazel')) {
    tools.push('bazel');
    // Bazel has no package list: a package is any directory with a BUILD file, so only the first two levels count.
    const dirs = ctx
      .matching(/^[^/]+(\/[^/]+)?\/BUILD(\.bazel)?$/)
      .map((f) => f.split('/').slice(0, -1).join('/'));
    const top = new Set(dirs.filter((d) => !d.includes('/')));
    add(
      'bazel',
      dirs.filter((d) => d.includes('/') || !dirs.some((o) => o.startsWith(`${d}/`)) || top.has(d)),
    );
  }
  const pyproject = ctx.read('pyproject.toml');
  const uvWs = pyproject ? tomlSection(pyproject, 'tool.uv.workspace') : null;
  if (uvWs !== null) {
    tools.push('uv');
    add(
      'uv',
      resolveGlobs([...listAfter(uvWs, 'members'), ...listAfter(uvWs, 'exclude').map((e) => `!${e}`)], index),
    );
  }
  const sln = ctx.matching(/^[^/]+\.sln$/)[0];
  if (sln) {
    const text = ctx.read(sln);
    if (text) {
      tools.push('dotnet');
      add('dotnet', resolveGlobs(dotnetProjects(text), index));
    }
  }
  const melos = ctx.read('melos.yaml');
  const pubspec = ctx.read('pubspec.yaml');
  const dartGlobs = [
    ...(melos ? yamlList(melos, 'packages') : []),
    ...(pubspec ? yamlList(pubspec, 'workspace') : []),
  ];
  if (dartGlobs.length > 0) {
    tools.push('dart');
    add('dart', resolveGlobs(dartGlobs, index));
  }
  const mix = ctx.read('mix.exs');
  const apps = mix ? /apps_path:\s*"([^"]+)"/.exec(mix) : null;
  if (apps) {
    tools.push('mix');
    add('mix', resolveGlobs([`${apps[1]}/*`], index));
  }

  const packages = [...found.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, source]) => ({ path, name: nameOf(ctx, path), source }));
  return { tools: [...new Set(tools)], packages };
}
