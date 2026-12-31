import type { ScanContext } from '../types.js';
import { own } from './stacks.js';

/** testthat reads `tests/testthat/test*.R`; tinytest reads `inst/tinytest/test*.R`. */
const R_TEST_FILE_RE = /^(.*\/)?(tests\/testthat|inst\/tinytest)\/test[^/]*\.[rR]$/;
const R_EXPECTATION_RE = /^[^#\n]*\b(?:test_that|describe|it|expect_\w+)[ \t]*\(/m;

/** An R package (`DESCRIPTION`) whose testthat or tinytest files contain at least one expectation. */
export function rTestEvidence(ctx: ScanContext): string | null {
  for (const path of own(ctx.matching(R_TEST_FILE_RE))) {
    const [, root = '', folder] = R_TEST_FILE_RE.exec(path)!;
    if (ctx.has(`${root}DESCRIPTION`) && R_EXPECTATION_RE.test(ctx.read(path) ?? '')) {
      return `${folder!.startsWith('inst') ? 'tinytest' : 'testthat'} tests in an R package, e.g. ${path}`;
    }
  }
  return null;
}
