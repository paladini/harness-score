import { expect, test } from 'vitest';
import { check, fakeContext } from './helpers.js';

const passes = async (files: Record<string, string>) =>
  (await check('SNS-01')).run(fakeContext(files)).passed;

const DEPS = "dependencies {\n    testImplementation 'junit:junit:4.13.2'\n}\n";

test('Gradle Groovy scripts count when the repository has test sources', async () => {
  expect(await passes({ 'build.gradle': DEPS, 'src/test/java/a/ATest.java': '' })).toBe(true);
  expect(await passes({ 'app/build.gradle': DEPS, 'app/src/test/kotlin/a/ATest.kt': '' })).toBe(true);
  // one root script that configures every module
  expect(
    await passes({
      'build.gradle': 'project(":core") {\n  test {\n    useJUnitPlatform()\n  }\n}\n',
      'core/src/test/java/a/ATests.java': '',
    }),
  ).toBe(true);
});

test('the Android project template, comments and other modules do not count', async () => {
  expect(
    await passes({ 'app/build.gradle': DEPS, 'app/src/test/java/com/example/ExampleUnitTest.java': '' }),
  ).toBe(false);
  expect(await passes({ 'build.gradle': DEPS })).toBe(false);
  expect(
    await passes({
      'build.gradle': "/* testImplementation 'x' */\n// useJUnit()\n",
      'src/test/java/ATest.java': '',
    }),
  ).toBe(false);
  expect(await passes({ 'app/build.gradle': DEPS, 'lib/src/test/java/ATest.java': '' })).toBe(false);
  expect(await passes({ 'samples/a/build.gradle': DEPS, 'samples/a/src/test/java/ATest.java': '' })).toBe(
    false,
  );
});

test('a glob inside a string is not the start of a comment', async () => {
  expect(
    await passes({ 'build.gradle': `exclude '**/*.class'\n${DEPS}`, 'src/test/java/a/ATest.java': '' }),
  ).toBe(true);
});
