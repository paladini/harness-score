import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  extractContributions,
  extractContributors,
  extractReleaseSection,
  generateReleaseNotes,
} from './release-notes.mjs';
import { validateRepositoryRelease } from './validate-release.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('extracts one changelog release without leaking the previous release', () => {
  const changelog = '# package\n\n## 2.0.0\n\n### Major Changes\n\n- New API.\n\n## 1.0.0\n\n- Old API.\n';
  const section = extractReleaseSection(changelog, '2.0.0');

  assert.match(section, /New API/);
  assert.doesNotMatch(section, /Old API/);
});

test('renders polished notes and promotes contributor credit', () => {
  const section = `### Patch Changes

- abc1234: Fix generated files.

  Thanks to [@contributor](https://github.com/contributor) for contributing this fix.`;
  const notes = generateReleaseNotes({
    version: '1.2.3',
    section,
    summary: 'Generated project state no longer disrupts scans.',
  });

  assert.match(notes, /^## Harness Score v1\.2\.3/m);
  assert.match(notes, /#### Fixes and improvements/);
  assert.match(notes, /- Fix generated files\./);
  assert.doesNotMatch(notes, /abc1234:/);
  assert.match(notes, /### Contributors/);
  // Credit stays under its change and the contributor list says what it was for.
  assert.match(notes, /- Fix generated files\.\n\n {2}Thanks to \[@contributor\]/);
  assert.match(
    notes,
    /- \[@contributor\]\(https:\/\/github\.com\/contributor\) for contributing this fix: Fix generated files\./,
  );
  assert.doesNotMatch(notes, /for helping improve Harness Score/);
  assert.match(notes, /paladini\/harness-score@v1/);
});

test('names each credited change in full, by its bold lead when it has one', () => {
  const section = `### Minor Changes

- abc1234: **A very long feature title that would not fit in ninety characters of summary text.** Details follow here.

  Thanks to [@a](https://github.com/a) for reporting this in [#1](https://github.com/o/r/issues/1).
- def5678: A plain first sentence that is also quite long and runs past ninety characters on purpose. More.

  Thanks to [@a](https://github.com/a) for reporting this in [#2](https://github.com/o/r/issues/2).`;
  const notes = generateReleaseNotes({ version: '1.2.3', section, summary: 'x' });
  const contributors = notes.slice(notes.indexOf('### Contributors'));
  assert.doesNotMatch(contributors, /…/);
  assert.match(
    contributors,
    /\[#1\]\(https:\/\/github\.com\/o\/r\/issues\/1\): A very long feature title that would not fit in ninety characters of summary text\.\n/,
  );
  assert.match(
    contributors,
    /\[#2\]\(https:\/\/github\.com\/o\/r\/issues\/2\): A plain first sentence that is also quite long and runs past ninety characters on purpose\.\n/,
  );
});

test('deduplicates contributor handles', () => {
  const contributors = extractContributors(`Thanks to [@person](https://github.com/person) for one fix.

Thanks also to [@person](https://github.com/person) for another fix.`);

  assert.deepEqual(contributors, [{ handle: 'person', url: 'https://github.com/person' }]);
});

test('keeps PR and issue links and groups several contributions per person', () => {
  const section = `### Patch Changes

- Detect PHP projects. Also more text here.

  Thanks to [@ana](https://github.com/ana) for reporting this in [#46](https://github.com/paladini/harness-score/issues/46).
  Thanks to [@bo](https://github.com/bo) for contributing this change in https://github.com/paladini/harness-score/pull/50.
- Detect Buildkite pipelines.

  Thanks to [@ana](https://github.com/ana) for reporting a Buildkite gap.`;
  const contributions = extractContributions(section);
  assert.deepEqual(
    contributions.map(({ handle, links, change }) => ({ handle, links, change })),
    [
      {
        handle: 'ana',
        links: ['[#46](https://github.com/paladini/harness-score/issues/46)'],
        change: 'Detect PHP projects.',
      },
      {
        handle: 'bo',
        links: ['https://github.com/paladini/harness-score/pull/50'],
        change: 'Detect PHP projects.',
      },
      { handle: 'ana', links: [], change: 'Detect Buildkite pipelines.' },
    ],
  );
  const notes = generateReleaseNotes({ version: '1.2.3', section, summary: 'x' });
  assert.match(
    notes,
    /- \[@ana\]\(https:\/\/github\.com\/ana\) for:\n {2}- reporting \[#46\]\(https:\/\/github\.com\/paladini\/harness-score\/issues\/46\): Detect PHP projects\.\n {2}- reporting a Buildkite gap: Detect Buildkite pipelines\./,
  );
  assert.deepEqual(
    extractContributors(section).map(({ handle }) => handle),
    ['ana', 'bo'],
  );
});

test('validates the repository release surfaces and contributor notes', () => {
  const packageJson = JSON.parse(readFileSync(path.join(ROOT, 'packages', 'cli', 'package.json'), 'utf8'));
  const section = extractReleaseSection(
    readFileSync(path.join(ROOT, 'packages', 'cli', 'CHANGELOG.md'), 'utf8'),
    packageJson.version,
  );
  const body = generateReleaseNotes({
    version: packageJson.version,
    section,
    summary: 'A tested release.',
  });
  const result = validateRepositoryRelease({
    expectedVersion: packageJson.version,
    releaseBody: body,
    root: ROOT,
  });
  const expectedHandles = extractContributors(section).map(({ handle }) => handle);

  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.contributors.map(({ handle }) => handle),
    expectedHandles,
  );
});

test('rejects release notes that omit required contributor credit', () => {
  const packageJson = JSON.parse(readFileSync(path.join(ROOT, 'packages', 'cli', 'package.json'), 'utf8'));
  const fixture = mkdtempSync(path.join(tmpdir(), 'harness-score-release-'));
  try {
    for (const entry of ['packages', 'action', 'action.yml', 'package-lock.json']) {
      cpSync(path.join(ROOT, entry), path.join(fixture, entry), {
        recursive: true,
        filter: (source) => !source.split(path.sep).includes('node_modules'),
      });
    }
    const section =
      '### Patch Changes\n\n- Fix a bug. Thanks to [@contributor](https://github.com/contributor).';
    writeFileSync(
      path.join(fixture, 'packages', 'cli', 'CHANGELOG.md'),
      `# harness-score\n\n## ${packageJson.version}\n\n${section}\n`,
    );
    const body = generateReleaseNotes({
      version: packageJson.version,
      section,
      summary: 'A tested release.',
    });
    const withCredit = validateRepositoryRelease({
      expectedVersion: packageJson.version,
      releaseBody: body,
      root: fixture,
    });
    assert.deepEqual(withCredit.errors, []);
    assert.equal(withCredit.warnings.length, 1);
    assert.match(withCredit.warnings[0], /@contributor.*links no pull request or issue/);
    const withoutCredit = validateRepositoryRelease({
      expectedVersion: packageJson.version,
      releaseBody: body.replaceAll('@contributor', '@someone-else'),
      root: fixture,
    });
    assert.ok(withoutCredit.errors.some((error) => error.includes('@contributor')));
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('publishes only after a release event and moves the stable tag after registries', () => {
  const workflow = readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');

  assert.match(workflow, /types: \[published\]/);
  // The only manual entry point is a backfill of an already published release.
  assert.match(workflow, /workflow_dispatch:\r?\n {4}inputs:\r?\n {6}tag:/);
  assert.match(workflow, /needs: \[validate, npm, github-packages, jsr\]/);
  assert.match(workflow, /Verify Marketplace publication/);
  assert.match(workflow, /git push origin "refs\/tags\/\$MAJOR_TAG" --force/);
});

test('publishing several releases at once cannot move latest, the stable tag or Marketplace backwards', () => {
  const workflow = readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');

  // Only the highest stable tag gets npm `latest`; older ones use another dist-tag.
  assert.match(workflow, /DIST_TAG=latest; else DIST_TAG=older/);
  assert.match(workflow, /npm publish -w harness-score --provenance --access public --tag "\$DIST_TAG"/);
  assert.match(workflow, /npm publish -w packages\/cli --tag "\$DIST_TAG"/);
  // The stable Action tag only moves for the highest release of its major.
  assert.match(workflow, /leaving \$MAJOR_TAG where it is/);
  // The Marketplace check only binds the highest stable tag.
  assert.match(workflow, /skipping the Marketplace check/);

  // The shared "highest stable tag" pipeline picks by version, not by name or date.
  const pipeline = `sed 's#.*refs/tags/##' | grep -E '^v[0-9]+\\.[0-9]+\\.[0-9]+$' | sort -V | tail -1`;
  assert.ok(workflow.includes(pipeline), 'workflow keeps the highest-tag pipeline');
  const out = execFileSync('bash', ['-c', pipeline], {
    input: [
      'refs/tags/v1.9.0',
      'refs/tags/v1.22.0',
      'refs/tags/v1.3.0',
      'refs/tags/v1',
      'refs/tags/v1.22.0-rc.1',
      '',
    ].join('\n'),
    encoding: 'utf8',
  }).trim();
  assert.equal(out, 'v1.22.0');
});

test('prepares a reviewed draft instead of publishing directly', () => {
  const workflow = readFileSync(path.join(ROOT, '.github', 'workflows', 'prepare-release.yml'), 'utf8');

  assert.match(workflow, /workflow_dispatch/);
  assert.match(workflow, /node scripts\/validate-release\.mjs/);
  assert.match(workflow, /node scripts\/release-notes\.mjs/);
  assert.match(workflow, /gh release create "\$TAG"/);
  assert.match(workflow, /--draft/);
  assert.doesNotMatch(workflow, /npm publish/);
});

test('formats versioned JSON through the repository-local Biome CLI without a shell', () => {
  const syncScript = readFileSync(path.join(ROOT, 'scripts', 'sync-version.mjs'), 'utf8');

  assert.match(
    syncScript,
    /spawnSync\(process\.execPath, \[biomeCliPath, 'format', '--write', jsrPath, lockPath\]/,
  );
  assert.match(syncScript, /path\.join\(ROOT, 'node_modules', '@biomejs', 'biome', 'bin', 'biome'\)/);
  assert.doesNotMatch(syncScript, /shell:\s*process\.platform\s*===\s*'win32'/);
});

test('pre-commit hooks pin the released CLI version', () => {
  const version = JSON.parse(
    readFileSync(path.join(ROOT, 'packages', 'cli', 'package.json'), 'utf8'),
  ).version;
  const hooks = readFileSync(path.join(ROOT, '.pre-commit-hooks.yaml'), 'utf8').replaceAll('\r\n', '\n');
  assert.match(hooks, /- id: harness-score\n/);
  assert.match(hooks, /- id: harness-score-gate\n/);
  assert.match(hooks, new RegExp(`rev: v${version.replaceAll('.', '\\.')}`));
  const pins = [...hooks.matchAll(/harness-score@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
  assert.equal(pins.length, 2);
  for (const pin of pins) assert.equal(pin, version);
});

test('CI recipes pin one scanner version in every locale', () => {
  const files = [
    'docs/guide',
    'docs/es/guide',
    'docs/hi-IN/guide',
    'docs/pt-BR/guide',
    'docs/zh-CN/guide',
  ].map((dir) => readFileSync(path.join(ROOT, dir, 'ci-recipes.md'), 'utf8'));
  const pins = new Set(
    files.flatMap((text) => [...text.matchAll(/harness-score@(\d+\.\d+\.\d+)/g)].map((m) => m[1])),
  );
  const revs = new Set(
    files.flatMap((text) => [...text.matchAll(/rev: v(\d+\.\d+\.\d+)/g)].map((m) => m[1])),
  );
  assert.equal(pins.size, 1, `recipes pin different versions: ${[...pins].join(', ')}`);
  assert.deepEqual([...revs], [...pins]);
  // sync-version rewrites these at release time; the pin may run ahead of the
  // package version (next minor) but never behind it.
  const version = JSON.parse(
    readFileSync(path.join(ROOT, 'packages', 'cli', 'package.json'), 'utf8'),
  ).version;
  const num = (v) => v.split('.').reduce((n, part) => n * 1000 + Number(part), 0);
  assert.ok(num([...pins][0]) >= num(version), `recipes pin ${[...pins][0]} is behind ${version}`);
});
