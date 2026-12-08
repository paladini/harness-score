import type { ScanContext } from '../types.js';

const KOTLIN_COMMENTS_AND_STRINGS = /"""[\s\S]*?(?:"""|$)|"(?:\\.|[^"\\\r\n])*"|\/\*|\/\/[^\r\n]*/g;
const INCLUDE_RE = /(?:^|[;\n])[ \t]*include\s*\((\s*"[^"\r\n]+"(?:\s*,\s*"[^"\r\n]+")*\s*(?:,\s*)?)\)/g;
const PROJECT_PATH_RE = /^:?[A-Za-z0-9_-][\w.-]*(?::[A-Za-z0-9_-][\w.-]*)*$/;
const PLUGIN_RE =
  /(?:^|[;{}\n])[ \t]*(?:id\(\s*"([^"\r\n]+)"\s*\)|kotlin\(\s*"(jvm|android|multiplatform)"\s*\)|\x60(java-library)\x60|(java|application|checkstyle)\b)(?=[\s;}]|$)([^\r\n;}]*)/g;
const TEST_RE =
  /(?:^|[;{}\n])[ \t]*(?:useJUnit(?:Platform)?\s*\(|testImplementation\s*\(\s*(?:kotlin\(\s*"test(?:-junit5?)?"\s*\)|"(?:junit:junit|org\.junit\.jupiter:[\w-]+)(?=[:"])))/;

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
  for (const [, args] of maskCommentsAndRawStrings(settings).matchAll(INCLUDE_RE)) {
    for (const [, name] of args!.matchAll(/"([^"]+)"/g)) {
      if (!PROJECT_PATH_RE.test(name!)) continue;
      paths.add(`${name!.replace(/^:/, '').replaceAll(':', '/')}/build.gradle.kts`);
    }
  }
  return [...paths];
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
]);

export function gradleKotlinEvidence(
  ctx: ScanContext,
  signal: 'test' | 'lint' | 'types' | 'format',
): string | undefined {
  for (const path of buildPaths(ctx)) {
    if (signal === 'types' && path === 'build.gradle.kts') continue;
    const raw = ctx.read(path);
    if (raw === null) continue;
    const source = maskCommentsAndRawStrings(raw);
    if (signal === 'test') {
      if (TEST_RE.test(source)) return `Gradle test configuration in ${path}`;
      continue;
    }
    for (const [, id, kotlin, backquoted, bare, suffix] of source.matchAll(PLUGIN_RE)) {
      if (/\bapply\s+false\b/.test(suffix!)) continue;
      const plugin = kotlin ? `org.jetbrains.kotlin.${kotlin}` : (id ?? backquoted ?? bare)!;
      if (signal === 'types' && JVM_PLUGINS.has(plugin)) return `Gradle JVM or Android plugin in ${path}`;
      if (signal === 'format' && plugin === 'com.diffplug.spotless') return `Spotless in ${path}`;
      const linter = LINTER_PLUGINS.get(plugin);
      if (signal === 'lint' && linter) return `${linter} in ${path}`;
    }
  }
  return undefined;
}
