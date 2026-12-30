import { expect, test } from 'vitest';
import { check, fakeContext } from './helpers.js';

const passes = async (files: Record<string, string>) =>
  (await check('SNS-01')).run(fakeContext(files)).passed;

test('a Julia package with test/runtests.jl has a test runner', async () => {
  const run = { 'test/runtests.jl': 'using Test\n@test 1 == 1\n' };
  expect(await passes({ 'Project.toml': 'name = "A"', ...run })).toBe(true);
  expect(await passes({ 'lib/B/Project.toml': 'name = "B"', 'lib/B/test/runtests.jl': 'using Test\n' })).toBe(
    true,
  );
  expect(await passes(run)).toBe(false);
  expect(await passes({ 'Project.toml': 'name = "A"', 'test/runtests.jl': '\n' })).toBe(false);
  expect(await passes({ 'Project.toml': 'name = "A"', 'test/other.jl': 'using Test\n' })).toBe(false);
  expect(await passes({ 'vendor/B/Project.toml': '', 'vendor/B/test/runtests.jl': 'using Test\n' })).toBe(
    false,
  );
});
