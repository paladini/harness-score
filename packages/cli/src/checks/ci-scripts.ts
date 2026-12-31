/**
 * CI often runs tests one step away from the workflow file: `npm run verify`, `make check`, `./ci/test.sh`.
 * These helpers collect the commands such a step reaches, and recognize test commands in them.
 */
import type { ScanContext } from '../types.js';
import { gatingCommandSegments, safeJsonParse } from '../util.js';

const MAX_DEPTH = 2;
const MAX_SCRIPT_BYTES = 64 * 1024;
const MAKEFILES = ['Makefile', 'makefile', 'GNUmakefile'];

const PACKAGE_SCRIPT_RE = /\b(?:npm|pnpm|yarn|bun)\s+(?:run(?:-script)?\s+)?([\w:.-]+)/g;
const MAKE_RE = /(?:^|[\s;&|(])make((?:[ \t]+(?:-[\w=-]+|[\w.=/-]+))+)/g;
const SCRIPT_PATH_RE =
  /(?:^|[\s;&|(="'])(?:\.\/)?((?:[\w.-]+\/)+[\w.-]+|[\w.-]+\.(?:sh|bash))(?=$|[\s;&|)"'])/g;

/** Test commands precise enough to search inside scripts, where the bare word `test` means too little. */
const SCRIPT_TEST_RE =
  /(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|(?<![\w.-])(?:vitest|jest|mocha|pytest|py\.test|nosetests|nose2|ctest|phpunit|paratest|rspec|tox|nox|busted|gotestsum|karma)\b(?![.\w-])|\b(?:go|cargo|dotnet|swift|mix|dart|flutter|deno|zig\s+build)\s+test\b|\bcargo\s+(?:nextest\s+run|tarpaulin|llvm-cov)\b|\bbazel(?:isk)?\s+(?:test|coverage)\b|-m\s+unittest\b|\bnode\s+[^\n]*--test\b|\brake\s+(?:test|spec)\b|\bPkg\.test\b|\bmake\s+(?:[\w=-]+\s+)*tests\b/i;

/** Maven and Gradle run the tests as part of the build unless told not to. */
const MAVEN_BUILD_RE = /\bmvnw?\b[^\n]*\s(?:test|package|verify|install|deploy)\b/;
/** `-DskipTests` and the like, or a profile named for skipping them (Jenkins: `-Pquick-build`). */
const MAVEN_SKIP_RE =
  /-DskipTests(?!=false)|-Dmaven\.test\.skip(?!=false)|-P\S*(?:quick|skip-?tests)|-Dquickly\b/i;
const GRADLE_BUILD_RE = /\bgradlew?\b[^\n]*\s(?:build|check|test\w*)\b/;
const GRADLE_SKIP_RE = /(?:-x|--exclude-task)\s+test\b/;

const TEST_ACTION_RE =
  /^[ \t]*(?:-[ \t]*)?uses[ \t]*:[ \t]*["']?(julia-actions\/julia-runtest|r-lib\/actions\/check-r-package)\b/m;

function packageScripts(ctx: ScanContext): Record<string, unknown> {
  const parsed = safeJsonParse(ctx.read('package.json') ?? '') as {
    scripts?: Record<string, unknown>;
  } | null;
  return parsed?.scripts ?? {};
}

/** The recipe of a make target and of its direct prerequisites. Lines that ignore errors (`-cmd`) are left out. */
function makeRecipe(makefile: string, target: string, seen: Set<string>): string[] {
  if (seen.has(target)) return [];
  seen.add(target);
  const out: string[] = [];
  let inside = false;
  for (const line of makefile.split(/\r?\n/)) {
    if (line.startsWith('\t')) {
      if (inside && !/^\t\s*@?-/.test(line))
        out.push(line.replace(/^\t\s*@?/, '').replace(/\$[({]MAKE[)}]/g, 'make'));
      continue;
    }
    const rule = /^([^\s:#=][^:#=]*):(?!=)([^=]*)$/.exec(line);
    if (!rule) {
      if (line.trim() !== '' && !line.startsWith('#')) inside = false;
      continue;
    }
    inside = rule[1]!.trim().split(/\s+/).includes(target);
    if (inside && seen.size === 1) {
      for (const dep of rule[2]!.split(/[#;]/)[0]!.trim().split(/\s+/)) {
        if (dep) out.push(...makeRecipe(makefile, dep, seen));
      }
    }
  }
  return out;
}

function referencedCommands(segment: string, ctx: ScanContext): string[] {
  const out: string[] = [];
  const scripts = packageScripts(ctx);
  for (const match of segment.matchAll(PACKAGE_SCRIPT_RE)) {
    const body = scripts[match[1]!];
    if (typeof body === 'string') out.push(body);
  }
  const makefile = MAKEFILES.map((name) => ctx.read(name)).find((content) => content !== null);
  if (makefile) {
    for (const match of segment.matchAll(MAKE_RE)) {
      for (const target of match[1]!.trim().split(/\s+/)) {
        if (!target.startsWith('-') && !target.includes('='))
          out.push(...makeRecipe(makefile, target, new Set()));
      }
    }
  }
  for (const match of segment.matchAll(SCRIPT_PATH_RE)) {
    const path = match[1]!;
    if (!ctx.has(path)) continue;
    const content = ctx.read(path);
    if (!content || content.length > MAX_SCRIPT_BYTES) continue;
    // Shell scripts only: by extension, or by shebang for extensionless ones such as `script/test`.
    if (/\.(sh|bash)$/.test(path) || /^#!.*\b(ba|z)?sh\b/.test(content)) out.push(content);
  }
  return out;
}

function commandSegments(content: string): string[] {
  return content
    .replace(/\\\r?\n/g, ' ')
    .split(/\r?\n/)
    .filter((line) => !/^\s*(#|echo\b|printf\b)/.test(line))
    .flatMap((line) => gatingCommandSegments(line));
}

/**
 * A test command that CI reaches through a script, a make target, a package script, a build tool or an action,
 * or `null`. `commands` is the CI command text, `workflows` the raw workflow files.
 */
export function indirectTestCommand(
  ctx: ScanContext,
  commands: string,
  workflows: string,
  hasTestFiles: boolean,
): string | null {
  let segments = commandSegments(commands);
  const seen = new Set<string>();
  for (let depth = 0; depth <= MAX_DEPTH; depth++) {
    const next: string[] = [];
    for (const segment of segments) {
      if (/^\s*(echo|printf)\b/.test(segment)) continue;
      const direct = SCRIPT_TEST_RE.exec(segment);
      if (direct) return direct[0].trim();
      if (hasTestFiles) {
        const maven = MAVEN_BUILD_RE.exec(segment);
        if (maven && !MAVEN_SKIP_RE.test(segment)) return maven[0].trim();
        const gradle = GRADLE_BUILD_RE.exec(segment);
        if (gradle && !GRADLE_SKIP_RE.test(segment)) return gradle[0].trim();
      }
      if (depth === MAX_DEPTH) continue;
      for (const body of referencedCommands(segment, ctx)) {
        if (!seen.has(body)) {
          seen.add(body);
          next.push(...commandSegments(body));
        }
      }
    }
    segments = next;
  }
  return TEST_ACTION_RE.exec(workflows)?.[1] ?? null;
}
