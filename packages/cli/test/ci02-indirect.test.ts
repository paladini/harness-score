import { expect, test } from 'vitest';
import { check, fakeContext } from './helpers.js';

const WF = '.github/workflows/ci.yml';
const wf = (run: string) =>
  `on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: ${run}\n`;
const passes = async (files: Record<string, string>) => (await check('CI-02')).run(fakeContext(files)).passed;

test('tests reached through a package script, a make target or a shell script count', async () => {
  const pkg = '{"scripts":{"verify":"tsc && vitest run"}}';
  expect(await passes({ [WF]: wf('npm run verify'), 'package.json': pkg })).toBe(true);
  expect(await passes({ [WF]: wf('make ci'), Makefile: 'ci: unit\nunit:\n\tpytest -q\n' })).toBe(true);
  expect(
    await passes({ [WF]: wf('./ci/build.sh'), 'ci/build.sh': 'set -e\nmake all\ngo test ./...\n' }),
  ).toBe(true);
  expect(
    await passes({ [WF]: wf('script/cibuild'), 'script/cibuild': '#!/bin/sh\nbundle exec rspec\n' }),
  ).toBe(true);
});

test('build tools and test actions count', async () => {
  const java = { 'src/test/java/ATest.java': '' };
  expect(await passes({ [WF]: wf('mvn -B clean install'), ...java })).toBe(true);
  expect(await passes({ [WF]: wf('./gradlew build'), ...java })).toBe(true);
  expect(await passes({ [WF]: wf('karma start --single-run') })).toBe(true);
  expect(
    await passes({ [WF]: 'jobs:\n  a:\n    steps:\n      - uses: julia-actions/julia-runtest@v1\n' }),
  ).toBe(true);
});

test('steps that cannot fail on a test do not count', async () => {
  const java = { 'src/test/java/ATest.java': '' };
  expect(await passes({ [WF]: wf('mvn install -DskipTests'), ...java })).toBe(false);
  expect(await passes({ [WF]: wf('mvn -Pquick-build package'), ...java })).toBe(false);
  expect(await passes({ [WF]: wf('mvn install') })).toBe(false);
  expect(await passes({ [WF]: wf('make ci'), Makefile: 'ci:\n\t-pytest\n' })).toBe(false);
  expect(await passes({ [WF]: wf('./b.sh'), 'b.sh': '# pytest\necho "run pytest"\npytest || true\n' })).toBe(
    false,
  );
  expect(await passes({ [WF]: wf('./b.sh || true'), 'b.sh': 'pytest\n' })).toBe(false);
  expect(await passes({ [WF]: wf('npm run build'), 'package.json': '{"scripts":{"build":"tsc"}}' })).toBe(
    false,
  );
});
