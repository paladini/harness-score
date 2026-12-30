import { expect, test } from 'vitest';
import { check, fakeContext } from './helpers.js';

const passes = async (files: Record<string, string>) =>
  (await check('SNS-01')).run(fakeContext(files)).passed;

test('testthat and tinytest suites count in an R package', async () => {
  const body = 'test_that("a", {\n  expect_equal(1, 1)\n})\n';
  expect(await passes({ DESCRIPTION: 'Package: a', 'tests/testthat/test-a.R': body })).toBe(true);
  expect(await passes({ DESCRIPTION: 'Package: a', 'inst/tinytest/test_a.R': 'expect_equal(1, 1)\n' })).toBe(
    true,
  );
  expect(await passes({ 'r/DESCRIPTION': 'Package: a', 'r/tests/testthat/test-a.R': body })).toBe(true);
  expect(await passes({ 'tests/testthat/test-a.R': body })).toBe(false);
  expect(
    await passes({ DESCRIPTION: 'Package: a', 'tests/testthat/test-a.R': '# expect_equal(1, 1)\n' }),
  ).toBe(false);
  expect(await passes({ DESCRIPTION: 'Package: a', 'tests/testthat.R': 'library(testthat)\n' })).toBe(false);
});
