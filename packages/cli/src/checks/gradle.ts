import type { ScanContext } from '../types.js';

const KOTLIN_COMMENTS_AND_STRINGS = /"""[\s\S]*?(?:"""|$)|"(?:\\.|[^"\\\r\n])*"|\/\*|\/\/[^\r\n]*/g;
const INCLUDE_RE = /(?:^|[;\n])[ \t]*include\s*\((\s*"[^"\r\n]+"(?:\s*,\s*"[^"\r\n]+")*\s*(?:,\s*)?)\)/g;
const PROJECT_PATH_RE = /^:?[A-Za-z0-9_-][\w.-]*(?::[A-Za-z0-9_-][\w.-]*)*$/;
const PROJECT_DIRECTORY_RE =
  /(?:^|[;\n])[ \t]*project\s*\(\s*"([^"\r\n]+)"\s*\)\s*\.\s*projectDir[ \t]*=[ \t]*([^\r\n;]*)/g;
const RELATIVE_DIRECTORY_RE = /^(?:\.\/)?[A-Za-z0-9_-][\w.-]*(?:\/[A-Za-z0-9_-][\w.-]*)*\/?$/;
const SCRIPT_STRUCTURE_RE = /(?:^|[;\n])[ \t]*plugins\s*\{|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[{}]/g;
const PLUGIN_RE =
  /(?:^|[;\n])[ \t]*(?:id\(\s*"([^"\r\n]+)"\s*\)|kotlin\(\s*"(jvm|android)"\s*\)|\x60(java-library)\x60|(java|application|checkstyle)\b|alias\(\s*libs\.plugins\.([A-Za-z][\w.]*)\s*\))(?=[\s;}]|$)([^\r\n;}]*)/g;
const TEST_RE =
  /(?:^|[;{}\n])[ \t]*(?:useJUnit(?:Platform|Jupiter)?\s*\(|testImplementation\s*\(\s*(?:kotlin\(\s*"test(?:-junit5?)?"\s*\)|"(?:junit:junit|org\.junit\.jupiter:[\w-]+)(?=[:"])))/;
const TEST_ALIAS_RE = /(?:^|[;{}\n])[ \t]*testImplementation\s*\(\s*libs\.([A-Za-z][\w.]*)\s*\)/g;
const TEST_MODULE_RE =
  /^(?:junit:junit|org\.junit\.jupiter:[\w-]+|org\.jetbrains\.kotlin:kotlin-test(?:-junit5?)?)(?=:|$)/;
const CATALOG_ENTRY_RE =
  /^(?:"([\w.-]+)"|'([\w.-]+)'|([\w-]+))\s*=\s*(?:\{([^{}]*)\}|"([^"]+)"|'([^']+)')\s*(?:#.*)?$/;
const CATALOG_FIELD_RE =
  /(?:^|,)\s*(id|module|group|name)\s*=\s*(?:"([\w.:-]+)"|'([\w.:-]+)')(?=\s*(?:,|$))/g;

function maskCommentsAndRawStrings(source: string): string {
  const tokens = new RegExp(KOTLIN_COMMENTS_AND_STRINGS);
  const segments: string[] = [];
  let copiedUntil = 0;
  for (let match = tokens.exec(source); match; match = tokens.exec(source)) {
    if (match[0].startsWith('"') && !match[0].startsWith('"""')) continue;
    if (match[0] === '/*') {
      const delimiters = /\/\*|\*\//g;
      delimiters.lastIndex = tokens.lastIndex;
      let depth = 1;
      for (let next = delimiters.exec(source); next; next = delimiters.exec(source)) {
        depth += next[0] === '/*' ? 1 : -1;
        if (depth === 0) break;
      }
      tokens.lastIndex = depth === 0 ? delimiters.lastIndex : source.length;
    }
    segments.push(source.slice(copiedUntil, match.index));
    segments.push(source.slice(match.index, tokens.lastIndex).replace(/[^\r\n]/g, ' '));
    copiedUntil = tokens.lastIndex;
  }
  segments.push(source.slice(copiedUntil));
  return segments.join('');
}

function buildPaths(ctx: ScanContext): string[] {
  const paths = new Set(['build.gradle.kts']);
  const settings = ctx.read('settings.gradle.kts');
  if (!settings) return [...paths];
  const source = maskCommentsAndRawStrings(settings);
  const mappedDirectories = new Map<string, string | null>();
  for (const [, project, assignment] of source.matchAll(PROJECT_DIRECTORY_RE)) {
    const directory = assignment?.match(/^file\s*\(\s*"([^"]+)"\s*\)\s*$/)?.[1];
    // A recognized assignment takes precedence over the default even when its value is dynamic.
    mappedDirectories.set(
      project!.replace(/^:/, ''),
      directory && RELATIVE_DIRECTORY_RE.test(directory) ? directory.replace(/^\.\/|\/$/g, '') : null,
    );
  }
  for (const [, args] of source.matchAll(INCLUDE_RE)) {
    for (const [, name] of args!.matchAll(/"([^"]+)"/g)) {
      if (!PROJECT_PATH_RE.test(name!)) continue;
      const project = name!.replace(/^:/, '');
      const mapped = mappedDirectories.get(project);
      if (mapped !== null) paths.add(`${mapped ?? project.replaceAll(':', '/')}/build.gradle.kts`);
    }
  }
  return [...paths];
}

/** Read declarations from the top-level plugins block, excluding strings and nested blocks. */
function pluginDeclarations(source: string): string {
  let depth = 0;
  let start: number | undefined;
  for (const match of source.matchAll(SCRIPT_STRUCTURE_RE)) {
    const token = match[0];
    if (token.endsWith('{')) {
      if (depth === 0 && token !== '{') start = match.index + token.length;
      depth++;
    } else if (token === '}') {
      depth--;
      if (depth === 0 && start !== undefined) return source.slice(start, match.index);
    }
  }
  return '';
}

/** Resolve plugin IDs or library coordinates from the default Gradle version catalog. */
function catalogEntries(ctx: ScanContext, section: 'plugins' | 'libraries'): Map<string, string> {
  const entries = new Map<string, string>();
  let currentSection: string | undefined;
  for (const line of (ctx.read('gradle/libs.versions.toml') ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) currentSection = /^\[(\w+)\]\s*(?:#.*)?$/.exec(trimmed)?.[1];
    if (currentSection !== section) continue;
    const entry = CATALOG_ENTRY_RE.exec(trimmed);
    if (!entry) continue;
    const [, quotedKey, literalKey, bareKey, table, quotedValue, literalValue] = entry;
    const fields = new Map(
      Array.from((table ?? '').matchAll(CATALOG_FIELD_RE), ([, key, quoted, literal]) => [
        key,
        quoted ?? literal,
      ]),
    );
    const group = fields.get('group');
    const name = fields.get('name');
    const value =
      section === 'plugins'
        ? fields.get('id')
        : (quotedValue ??
          literalValue ??
          fields.get('module') ??
          (group && name ? `${group}:${name}` : undefined));
    if (value) entries.set((quotedKey ?? literalKey ?? bareKey)!.replace(/[-_.]+/g, '.'), value);
  }
  return entries;
}

const JVM_PLUGINS = new Set([
  'java',
  'java-library',
  'application',
  'org.jetbrains.kotlin.jvm',
  'org.jetbrains.kotlin.android',
  'com.android.application',
  'com.android.library',
]);
const LINTER_PLUGINS = new Map([
  ['checkstyle', 'Checkstyle'],
  ['org.jlleitschuh.gradle.ktlint', 'ktlint'],
  ['io.gitlab.arturbosch.detekt', 'detekt'],
  ['dev.detekt', 'detekt'],
]);

export function gradleKotlinEvidence(
  ctx: ScanContext,
  signal: 'test' | 'lint' | 'types' | 'format',
): string | undefined {
  let catalog: Map<string, string> | undefined;
  for (const path of buildPaths(ctx)) {
    if (signal === 'types' && path === 'build.gradle.kts') continue;
    const raw = ctx.read(path);
    if (raw === null) continue;
    const source = maskCommentsAndRawStrings(raw);
    if (signal === 'test') {
      if (TEST_RE.test(source)) return `Gradle test configuration in ${path}`;
      for (const [, alias] of source.matchAll(TEST_ALIAS_RE)) {
        catalog ??= catalogEntries(ctx, 'libraries');
        if (TEST_MODULE_RE.test(catalog.get(alias!) ?? '')) return `Gradle test configuration in ${path}`;
      }
      continue;
    }
    for (const [, id, kotlin, backquoted, bare, alias, suffix] of pluginDeclarations(source).matchAll(
      PLUGIN_RE,
    )) {
      if (/\bapply\s+false\b/.test(suffix!)) continue;
      if (alias) catalog ??= catalogEntries(ctx, 'plugins');
      const plugin = alias
        ? catalog?.get(alias)
        : (id ?? backquoted ?? bare ?? `org.jetbrains.kotlin.${kotlin}`);
      if (!plugin) continue;
      if (signal === 'types' && JVM_PLUGINS.has(plugin)) return `Gradle JVM or Android plugin in ${path}`;
      if (signal === 'format' && plugin === 'com.diffplug.spotless') return `Spotless in ${path}`;
      const linter = LINTER_PLUGINS.get(plugin);
      if (signal === 'lint' && linter) return `${linter} in ${path}`;
    }
  }
  return undefined;
}
