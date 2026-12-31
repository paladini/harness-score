import type { ScanContext } from '../types.js';
import { own } from './stacks.js';

// Strings are matched first, because a glob or a URL inside one can look like the start of a comment.
const STRING_OR_COMMENT_RE =
  /("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*/g;
const TEST_DECLARATION_RE =
  /(?:^|[;{}\n])[ \t]*(?:useJUnit(?:Platform)?\b|useTestNG\b|(?:testImplementation|testCompile)[ \t]*[("'\w])/;
/** Example projects say nothing about the repository's own tests. */
const NOT_OWN_RE = /(^|\/)(examples?|samples?|templates?|demos?)\//i;
const TEST_SOURCE_RE =
  /(^|\/)src\/test\/.*\/?(Test[A-Z][^/]*|[^/]*(?:Tests?|TestCase|Spec|IT))\.(java|kt|groovy|scala)$/;
/** Android Studio adds these two files, and a JUnit dependency, to every new project. */
const ANDROID_TEMPLATE_RE = /\/Example(Unit|Instrumented)Test\.(java|kt)$/;

/**
 * Gradle with the Groovy DSL. A JUnit dependency is part of the Android project template, so the declaration
 * only counts with a test source of the repository's own under the folder of the script that declares it.
 */
export function gradleGroovyTestEvidence(ctx: ScanContext): string | null {
  const scripts = own(ctx.matching(/(^|\/)build\.gradle$/)).filter((path) => !NOT_OWN_RE.test(path));
  if (scripts.length === 0) return null;
  const sources = own(ctx.matching(TEST_SOURCE_RE)).filter((path) => !ANDROID_TEMPLATE_RE.test(path));
  if (sources.length === 0) return null;
  for (const script of scripts) {
    const folder = script.slice(0, -'build.gradle'.length);
    const source = sources.find((path) => path.startsWith(folder));
    if (source && TEST_DECLARATION_RE.test((ctx.read(script) ?? '').replace(STRING_OR_COMMENT_RE, '$1')))
      return `Gradle test dependencies in ${script} (gradle test), e.g. ${source}`;
  }
  return null;
}
