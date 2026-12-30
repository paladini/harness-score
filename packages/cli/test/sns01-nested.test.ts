import { expect, test } from 'vitest';
import { check, fakeContext } from './helpers.js';

const passes = async (files: Record<string, string>) =>
  (await check('SNS-01')).run(fakeContext(files)).passed;

const root = { 'package.json': '{}' };
const vitest = '{"scripts":{"test":"vitest run"}}';

test('a nested project outside the conventional folders counts when it has tests', async () => {
  expect(await passes({ ...root, 'api/package.json': vitest, 'api/src/a.test.ts': '' })).toBe(true);
  expect(
    await passes({
      ...root,
      'frontend/app/pubspec.yaml': 'dev_dependencies:\n  flutter_test:\n    sdk: flutter\n',
      'frontend/app/lib/a.dart': '',
      'frontend/app/test/a_test.dart': '',
    }),
  ).toBe(true);
});

test('nested projects without tests of their own do not count', async () => {
  expect(await passes({ ...root, 'api/package.json': vitest })).toBe(false);
  expect(
    await passes({
      ...root,
      'web/package.json': '{"scripts":{"test":"react-scripts test"}}',
      'web/src/App.test.js': '',
    }),
  ).toBe(false);
  expect(await passes({ ...root, 'examples/a/package.json': vitest, 'examples/a/a.test.ts': '' })).toBe(
    false,
  );
  expect(await passes({ ...root, 'a/b/c/d/package.json': vitest, 'a/b/c/d/a.test.ts': '' })).toBe(false);
  expect(await passes({ ...root, 'third_party/x/package.json': vitest, 'third_party/x/a.test.ts': '' })).toBe(
    false,
  );
});

test('the wider search applies to the test check only', async () => {
  const files = {
    ...root,
    'api/package.json': '{"devDependencies":{"eslint":"9"},"scripts":{"test":"vitest"}}',
    'api/a.test.ts': '',
  };
  expect((await check('SNS-02')).run(fakeContext(files)).passed).toBe(false);
});

test('copied third-party projects do not count', async () => {
  for (const dir of [
    'sources_non_forked/plugin',
    '3rdparty/x',
    'submodules/x',
    'test/bats',
    'app/_vendor/x',
  ]) {
    expect(await passes({ ...root, [`${dir}/package.json`]: vitest, [`${dir}/test/a.test.ts`]: '' })).toBe(
      false,
    );
  }
  expect(
    await passes({
      ...root,
      'rust_builder/pubspec.yaml': 'name: rust_builder\n',
      'rust_builder/cargokit/build_tool/test/a_test.dart': '',
    }),
  ).toBe(false);
});
