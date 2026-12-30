import { expect, test } from 'vitest';
import { check, fakeContext } from './helpers.js';

const passes = async (files: Record<string, string>) =>
  (await check('SNS-01')).run(fakeContext(files)).passed;

const UNITTEST =
  'import unittest\n\nclass TestA(unittest.TestCase):\n    def test_a(self):\n        self.assertTrue(True)\n';
const PYTEST = 'import pytest\n\ndef test_a():\n    assert 1 == 1\n';
const PLAIN = 'from pkg import f\n\ndef test_a():\n    assert f() == 1\n';

test('Python tests count without a configuration file', async () => {
  expect(await passes({ 'tests/test_a.py': UNITTEST })).toBe(true);
  expect(await passes({ 'pkg/tests/a_test.py': PYTEST })).toBe(true);
  expect(
    await passes({ 'app/tests.py': UNITTEST.replace('import unittest', 'from django.test import TestCase') }),
  ).toBe(true);
  expect(await passes({ 'setup.cfg': '[tool:pytest]\ntestpaths = tests\n' })).toBe(true);
});

test('plain test functions count only when the repository declares pytest', async () => {
  expect(await passes({ 'tests/test_a.py': PLAIN })).toBe(false);
  expect(await passes({ 'tests/test_a.py': PLAIN, 'requirements-dev.txt': 'pytest>=8\n' })).toBe(true);
  expect(await passes({ 'tests/test_a.py': PLAIN, 'requirements.txt': '# pytest\nnumpy\n' })).toBe(false);
  expect(await passes({ 'tests/test_a.py': PLAIN, '.github/workflows/ci.yml': 'run: pytest -q' })).toBe(true);
});

test('scripts, examples and copied packages with test-like names do not count', async () => {
  const declared = { 'requirements.txt': 'pytest\n' };
  expect(await passes({ ...declared, 'test_model.py': 'import torch\nprint(torch.rand(2))\n' })).toBe(false);
  expect(await passes({ ...declared, 'test.py': 'def main():\n    pass\n' })).toBe(false);
  expect(await passes({ 'examples/demo/test_a.py': PYTEST })).toBe(false);
  expect(await passes({ 'vendor/lib/test_a.py': PYTEST })).toBe(false);
  expect(await passes({ 'venv/lib/site-packages/x/test_a.py': PYTEST })).toBe(false);
  expect(await passes({ ...declared })).toBe(false);
});
