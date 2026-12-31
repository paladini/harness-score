import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { score } from '../dist/index.js';
import { buildConflictReport } from '../src/conflicts/detect.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { renderTerminal } from '../src/report/terminal.js';
import { createScanContext } from '../src/scan.js';

const tmpDirs: string[] = [];
afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function repo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-conflicts-'));
  tmpDirs.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

function conflicts(files: Record<string, string>) {
  return buildConflictReport(createScanContext(repo(files)));
}

describe('--conflicts', () => {
  test('is absent unless requested and never changes the score', () => {
    const root = repo({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': 'Use npm.\n' });
    const plain = score(root);
    const withConflicts = score(root, { conflicts: true });
    expect(plain.conflicts).toBeUndefined();
    expect(withConflicts.conflicts?.findings).toHaveLength(1);
    expect(withConflicts.score).toEqual(plain.score);
    expect(withConflicts.level).toEqual(plain.level);
  });

  test('reports different package managers with file and line', () => {
    const report = conflicts({
      'AGENTS.md': '# Guide\n\nInstall: `pnpm install`\n',
      'CLAUDE.md': '# Guide\n\nRun `npm run build` before committing.\n',
    });
    expect(report.findings).toHaveLength(1);
    const [finding] = report.findings;
    expect(finding!.kind).toBe('package-manager');
    expect(finding!.sides.map((s) => [s.file, s.line, s.value])).toEqual([
      ['AGENTS.md', 3, 'pnpm'],
      ['CLAUDE.md', 3, 'npm'],
    ]);
  });

  test('reports an instruction file that disagrees with package.json packageManager', () => {
    const report = conflicts({
      'package.json': '{\n  "packageManager": "pnpm@9.0.0"\n}\n',
      'AGENTS.md': 'Run `npm test`.\n',
    });
    expect(report.findings.map((f) => f.kind)).toEqual(['package-manager']);
    expect(report.findings[0]!.sides[1]).toMatchObject({ file: 'package.json', line: 2 });
  });

  test('ignores negations, examples, global installs and mixed files', () => {
    const report = conflicts({
      'AGENTS.md': 'Use pnpm.\nNever use npm here.\n',
      'CLAUDE.md': 'Use pnpm.\nInstall the CLI with `npm i -g tool`.\ne.g. `yarn add x`\n',
      '.github/copilot-instructions.md': 'Use pnpm for installs and `npm run build` for scripts.\n',
    });
    expect(report.findings).toEqual([]);
  });

  test('a file that names the other package manager is skipped', () => {
    const report = conflicts({
      'AGENTS.md': 'Use bun run dev for the app and pnpm for dependencies.\n',
      'CLAUDE.md': 'Use pnpm.\n',
    });
    expect(report.findings).toEqual([]);
  });

  test('reports indentation conflicts but not language-specific ones', () => {
    const conflicting = conflicts({
      'AGENTS.md': 'Indent with 2 spaces.\n',
      'CLAUDE.md': 'Use tabs for indentation.\n',
    });
    expect(conflicting.findings.map((f) => f.kind)).toEqual(['indentation']);
    const scoped = conflicts({
      'AGENTS.md': 'Python code uses 4 spaces for indentation.\n',
      'CLAUDE.md': 'TypeScript code uses 2 spaces for indentation.\n',
    });
    expect(scoped.findings).toEqual([]);
  });

  test('reports runtime version conflicts', () => {
    const report = conflicts({
      'AGENTS.md': 'Requires Node 18 or newer.\n',
      'CLAUDE.md': 'Requires Node.js 20+.\n',
    });
    expect(report.findings.map((f) => f.kind)).toEqual(['runtime-version']);
    expect(
      conflicts({ 'AGENTS.md': 'Requires Node 20.\n', 'CLAUDE.md': 'Requires Node 18+.\n' }).findings,
    ).toEqual([]);
    expect(
      conflicts({ 'AGENTS.md': 'Requires Node 18.\n', 'CLAUDE.md': 'Requires Node 20+.\n' }).findings,
    ).toHaveLength(1);
  });

  test('reports labelled commands that differ, not ones that only add flags or a directory', () => {
    const report = conflicts({
      'AGENTS.md': '- Test: `pytest`\n- Lint: `ruff check .`\n- Layout: `test/`\n',
      'CLAUDE.md': '- Test: `npm test`\n- Lint: `ruff check . --fix`\n',
    });
    expect(report.findings.map((f) => f.subject)).toEqual(['test command']);
    const pmOnly = conflicts({
      'AGENTS.md': '- Tests: `pnpm test`\n',
      'CLAUDE.md': '- Tests: `npm run test`\n',
    });
    expect(pmOnly.findings.map((f) => f.kind)).toEqual(['package-manager']);
  });

  test('compares sub-directory files on package manager only, and not when they own a project', () => {
    const report = conflicts({
      'AGENTS.md': 'Use pnpm.\nRequires Node 20.\n',
      'docs/AGENTS.md': 'Run `npm install` first.\nRequires Node 18.\n',
      'docs/guide/CLAUDE.md': 'Run `npm install` first.\n',
      'ops/AGENTS.md': 'Run `npm install` first.\nRequires Node 18.\n',
      'web/AGENTS.md': 'Use yarn.\n',
      'web/package.json': '{}\n',
      'fixtures/app/AGENTS.md': 'Use bun.\n',
      '.cursor/rules/api.mdc': '---\nglobs: api/**\n---\nUse yarn.\n',
      '.cursor/rules/always.mdc': '---\nalwaysApply: true\n---\nUse pnpm.\n',
    });
    expect(report.findings.map((f) => [f.kind, f.sides.map((s) => s.file)])).toEqual([
      ['package-manager', ['.cursor/rules/always.mdc', 'ops/AGENTS.md']],
      ['package-manager', ['AGENTS.md', 'ops/AGENTS.md']],
    ]);
    expect(report.documents).toEqual([
      '.cursor/rules/always.mdc',
      'AGENTS.md',
      'ops/AGENTS.md',
      'web/AGENTS.md',
    ]);
  });

  test('reports a package manager that disagrees with the lockfile, unless packageManager decides', () => {
    const report = conflicts({ 'AGENTS.md': 'Run `npm run build`.\n', 'pnpm-lock.yaml': '' });
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]!.sides[1]).toMatchObject({ file: 'pnpm-lock.yaml', value: 'pnpm' });
    expect(conflicts({ 'AGENTS.md': 'Run `pnpm build`.\n', 'pnpm-lock.yaml': '' }).findings).toEqual([]);
    expect(
      conflicts({ 'AGENTS.md': 'Run `npm run build`.\n', 'pnpm-lock.yaml': '', 'yarn.lock': '' }).findings,
    ).toEqual([]);
    const manifest = conflicts({
      'AGENTS.md': 'Run `npm run build`.\n',
      'package.json': '{"packageManager": "pnpm@9.0.0", "scripts": {"build": "x"}}\n',
      'pnpm-lock.yaml': '',
    });
    expect(manifest.findings).toHaveLength(1);
    expect(manifest.findings[0]!.sides[1]!.file).toBe('package.json');
  });

  test('installing a package manager or a dependency is not a package manager statement', () => {
    const report = conflicts({
      'AGENTS.md': 'Use pnpm.\nIf it is missing run `npm install -g pnpm`.\n',
      'CLAUDE.md': 'Use pnpm.\n',
      '.github/copilot-instructions.md': 'After `npm install @acme/sdk` import it.\nUse pnpm.\n',
    });
    expect(report.findings).toEqual([]);
    expect(
      conflicts({
        'AGENTS.md': 'Use pnpm.\nIf it is missing run `npm install -g pnpm`.\n',
        'CLAUDE.md': 'Run `npm test`.\n',
      }).findings,
    ).toHaveLength(1);
  });

  test('compares runtime statements with version files, go.mod and engines', () => {
    const files = (extra: Record<string, string>) => ({ 'AGENTS.md': 'Requires Node.js 22+.\n', ...extra });
    expect(conflicts(files({ '.nvmrc': 'v20.11.0\n' })).findings.map((f) => f.sides[1]!.file)).toEqual([
      '.nvmrc',
    ]);
    expect(conflicts(files({ '.nvmrc': '24\n' })).findings).toEqual([]);
    expect(conflicts(files({ '.nvmrc': 'lts/*\n' })).findings).toEqual([]);
    expect(conflicts(files({ 'package.json': '{"engines": {"node": ">=18"}}\n' })).findings).toEqual([]);
    expect(
      conflicts({ 'AGENTS.md': 'Requires Node 18.\n', '.tool-versions': 'nodejs 20.1.0\n' }).findings,
    ).toHaveLength(1);
    const go = conflicts({ 'AGENTS.md': 'Use Go 1.21.\n', 'go.mod': 'module x\n\ngo 1.22\n' });
    expect(go.findings[0]!.sides[1]).toMatchObject({ file: 'go.mod', line: 3 });
    expect(
      conflicts({
        'AGENTS.md': 'Needs Python 3.9 or newer.\n',
        'pyproject.toml': '[project]\nrequires-python = ">=3.11"\n',
      }).findings,
    ).toEqual([]);
    expect(
      conflicts({ 'AGENTS.md': 'Needs Python 3.12 exactly.\n', '.python-version': '3.11\n' }).findings,
    ).toHaveLength(1);
  });

  test('reads requirement lists but not version ranges', () => {
    expect(
      conflicts({ 'AGENTS.md': '- **Language**: Go 1.23+\n', 'CLAUDE.md': '- Go 1.21+\n' }).findings.map(
        (f) => f.kind,
      ),
    ).toEqual(['runtime-version']);
    expect(
      conflicts({ 'AGENTS.md': 'The project supports Python 3.10-3.13.\n', '.python-version': '3.13\n' })
        .findings,
    ).toEqual([]);
  });

  test('compares indentation with the root .editorconfig', () => {
    const editorconfig = '[*]\nindent_style = space\nindent_size = 2\n\n[*.py]\nindent_size = 4\n';
    const report = conflicts({ 'AGENTS.md': 'Use tabs for indentation.\n', '.editorconfig': editorconfig });
    expect(report.findings[0]!.sides[1]).toMatchObject({ file: '.editorconfig', line: 1, value: '2 spaces' });
    // 4 spaces is what .editorconfig asks for Python, so the instruction is not contradicted.
    expect(
      conflicts({ 'AGENTS.md': 'Indent with four spaces.\n', '.editorconfig': editorconfig }).findings,
    ).toEqual([]);
    expect(
      conflicts({ 'AGENTS.md': 'Indent with two spaces.\n', '.editorconfig': editorconfig }).findings,
    ).toEqual([]);
  });

  test('reads number words and bare "N spaces" in style lines', () => {
    expect(
      conflicts({
        'AGENTS.md': 'Code style: two spaces, single quotes.\n',
        'CLAUDE.md': '- **Indentation**: 4 spaces\n',
      }).findings,
    ).toHaveLength(1);
    expect(
      conflicts({
        'AGENTS.md': 'Leave 2 spaces between the columns.\n',
        'CLAUDE.md': '- **Indentation**: 4 spaces\n',
      }).findings,
    ).toEqual([]);
  });

  test('reports paths and npm scripts cited by instruction files that do not exist', () => {
    const report = conflicts({
      'package.json': '{"scripts": {"build": "tsc"}}\n',
      'AGENTS.md': 'Run `npm run build` and `npm run e2e`. See [guide](docs/guide.md) and `src/`.\n',
      'src/index.ts': '',
      'docs/i18n/pt/AGENTS.md': 'See [guide](docs/gone.md).\n',
      '.claude/skills/x/SKILL.md': '---\nname: x\ndescription: x\n---\nSee [t](templates/gone.md).\n',
    });
    const byKind = (kind: string) => report.findings.filter((f) => f.kind === kind);
    expect(byKind('missing-script').map((f) => f.sides[0]!.value)).toEqual(['e2e']);
    expect(byKind('missing-reference').map((f) => [f.sides[0]!.file, f.sides[0]!.value])).toEqual([
      ['AGENTS.md', 'docs/guide.md'],
    ]);
  });

  test('ignores stale paths in nested files, gitignored paths, imports, scanner-skipped dirs and root-resolvable links', () => {
    const report = conflicts({
      '.gitignore': 'TODO.md\n.local/\n',
      'AGENTS.md':
        'See [a](gone.md), [b](./TODO.md), [c](.local/x.md), [d](.scratch/n.md), @docs/imp.md, [e](dist/x.md), [f](docs/real.md).\n',
      'docs/real.md': '',
      'docs/AGENTS.md': 'See [g](other-gone.md).\n',
      'sub/AGENTS.md': 'See [h](docs/real.md).\n',
    });
    expect(
      report.findings.filter((f) => f.kind === 'missing-reference').map((f) => f.sides[0]!.value),
    ).toEqual(['gone.md']);
  });

  test('reads negations, conditions and @imports as structure', () => {
    const kinds = (files: Record<string, string>) =>
      conflicts(files).findings.map((f) => [f.kind, f.sides.map((x) => x.value).join(' / ')]);
    // A file that forbids what another file tells agents to use.
    expect(
      kinds({ 'AGENTS.md': 'Use pnpm for everything.\n', 'CLAUDE.md': 'Never use pnpm in this repo.\n' }),
    ).toEqual([['package-manager', 'pnpm / not pnpm']]);
    // Forbidding a different manager than the one in use is consistent.
    expect(kinds({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': 'Do not use npm; pnpm only.\n' })).toEqual([]);
    // Forbidding one command is not forbidding the tool.
    expect(
      kinds({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': 'Never run `pnpm install` in a sub-package.\n' }),
    ).toEqual([]);
    // Conditional or directory-scoped statements do not contradict unconditional ones.
    expect(kinds({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': 'On Windows use yarn.\n' })).toEqual([]);
    expect(kinds({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': 'In the web/ package use yarn.\n' })).toEqual([]);
    expect(
      kinds({
        'AGENTS.md': 'Node.js 18 is required.\n',
        'CLAUDE.md': 'If you use Docker, Node.js 22 is required.\n',
      }),
    ).toEqual([]);
    // An import counts as part of the importing file, a copy of it adds nothing.
    expect(kinds({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': '@AGENTS.md\n' })).toEqual([]);
    expect(
      kinds({
        'AGENTS.md': 'Use pnpm.\n',
        'CLAUDE.md': '# Rules\n@docs/rules.md\n',
        'docs/rules.md': 'Use yarn.\n',
      }),
    ).toEqual([['package-manager', 'pnpm / yarn']]);
  });

  test('a shorter or info-string fence inside a code block does not close it', () => {
    // A four-backtick fence showing a nested three-backtick block: the inner
    // fences are example text, so the indentation inside is not an instruction.
    const nested = conflicts({
      'AGENTS.md': '````\n```\nIndent with 3 spaces.\n```\n````\n',
      'CLAUDE.md': 'Indent with 2 spaces.\n',
    });
    expect(nested.findings).toEqual([]);
    // A closing fence carries no info string: ```ts inside a block is content.
    const infoString = conflicts({
      'AGENTS.md': '```\n```ts\nIndent with 3 spaces.\n```\n',
      'CLAUDE.md': 'Indent with 2 spaces.\n',
    });
    expect(infoString.findings).toEqual([]);
    // The nested fence marker itself is metadata, not an instruction: its
    // title must not become a package-manager statement.
    const titled = conflicts({
      'AGENTS.md': 'Use pnpm.\n',
      'CLAUDE.md': '````md\n```sh title="yarn test"\necho hi\n```\n````\n',
    });
    expect(titled.findings).toEqual([]);
  });

  test('an @import that escapes the repository root is not read as an in-repo file', () => {
    const kinds = (files: Record<string, string>) =>
      conflicts(files).findings.map((f) => [f.kind, f.sides.map((x) => x.value).join(' / ')]);
    // From the root, ../docs/rules.md is outside the repository; it must not
    // silently resolve to the in-repo docs/rules.md.
    expect(
      kinds({
        'AGENTS.md': 'Use pnpm.\n',
        'CLAUDE.md': '@../docs/rules.md\n',
        'docs/rules.md': 'Use yarn.\n',
      }),
    ).toEqual([]);
    // The same relative climb from a nested rule file stays inside and counts.
    expect(
      kinds({
        'AGENTS.md': 'Use pnpm.\n',
        '.claude/rules/all.md': '@../../docs/rules.md\n',
        'docs/rules.md': 'Use yarn.\n',
      }),
    ).toEqual([['package-manager', 'yarn / pnpm']]);
    // An absolute import does not name the in-repo file with the same path.
    expect(
      kinds({
        'AGENTS.md': 'Use pnpm.\n',
        'CLAUDE.md': '@/docs/rules.md\n',
        'docs/rules.md': 'Use yarn.\n',
      }),
    ).toEqual([]);
  });

  test('compares the manager an instruction gives for a job with the one CI runs', () => {
    const wf = (run: string) => `name: ci\njobs:\n  t:\n    steps:\n      - run: ${run}\n`;
    const find = (files: Record<string, string>) =>
      conflicts(files).findings.filter((f) => f.kind === 'instruction-vs-ci');
    const hit = find({ 'AGENTS.md': 'Test: `yarn test`\n', '.github/workflows/ci.yml': wf('pnpm test') });
    expect(hit.map((f) => f.sides.map((x) => x.value))).toEqual([['yarn test', 'pnpm']]);
    expect(find({ 'AGENTS.md': 'Test: `pnpm test`\n', '.github/workflows/ci.yml': wf('pnpm test') })).toEqual(
      [],
    );
    // A matrix, a different job and a run of both managers say nothing.
    expect(
      find({
        'AGENTS.md': 'Test: `yarn test`\n',
        '.github/workflows/ci.yml': `${wf('pnpm test')}    strategy:\n      matrix:\n        os: [a]\n`,
      }),
    ).toEqual([]);
    expect(
      find({ 'AGENTS.md': 'Test: `yarn test`\n', '.github/workflows/ci.yml': wf('cd web && pnpm test') }),
    ).toEqual([]);
    expect(
      find({ 'AGENTS.md': 'Test: `yarn test`\n', '.github/workflows/release.yml': wf('pnpm test') }),
    ).toEqual([]);
    expect(find({ 'AGENTS.md': 'Lint: `yarn lint`\n', '.github/workflows/ci.yml': wf('pnpm test') })).toEqual(
      [],
    );
    expect(
      find({
        'AGENTS.md': 'Test: `yarn test`\n',
        '.github/workflows/ci.yml': `${wf('pnpm test')}      - run: yarn test\n`,
      }),
    ).toEqual([]);
  });

  test('reports near copies that differ in content, not in title, tool name or front matter', () => {
    const body = Array.from({ length: 12 }, (_, i) => `Rule number ${i} says to keep functions small.`).join(
      '\n',
    );
    const same = conflicts({
      'AGENTS.md': `# AGENTS.md\n\n${body}\nFor Codex only.\n`,
      'CLAUDE.md': `# CLAUDE.md\n\n${body}\nFor Claude Code only.\n`,
      '.cursor/rules/a.mdc': `---\nalwaysApply: true\ndescription: copy\n---\n# Copy\n${body}\n`,
    });
    expect(same.findings.filter((f) => f.kind === 'diverged-copy')).toEqual([]);
    const drifted = conflicts({
      'AGENTS.md': `# Guide\n\n${body}\nAlways run the linter before committing.\nNever skip the type check.\n`,
      'CLAUDE.md': `# Guide\n\n${body}\n`,
    });
    const [finding] = drifted.findings.filter((f) => f.kind === 'diverged-copy');
    expect(finding!.sides.map((s) => s.file)).toEqual(['AGENTS.md']);
    expect(
      conflicts({
        'AGENTS.md': `<!-- Generated from CLAUDE.md. Do not edit. -->\n${body}\nExtra line here.\n`,
        'CLAUDE.md': `${body}\n`,
      }).findings,
    ).toEqual([]);
  });

  test('is deterministic and ignores front matter and code fences for indentation', () => {
    const files = {
      'AGENTS.md': '---\nnote: indent with 8 spaces\n---\n```\nindent with 3 spaces\n```\nUse pnpm.\n',
      'CLAUDE.md': 'Use npm.\n',
    };
    const a = conflicts(files);
    const b = conflicts(files);
    expect(a).toEqual(b);
    expect(a.findings.map((f) => f.kind)).toEqual(['package-manager']);
  });

  test('recognizes common phrasings', () => {
    const pairs: Array<[string, string, string]> = [
      ['package-manager', 'This project uses pnpm.\n', 'This project uses npm.\n'],
      ['runtime-version', 'Node.js >= 18 is required.\n', 'Node.js \u2265 22 is required.\n'],
      ['runtime-version', 'Requires Go 1.22.\n', 'Requires Go 1.21.\n'],
      ['runtime-version', 'Needs Java 17.\n', 'Needs JDK 21.\n'],
      ['command', 'Test command: `pytest -x`\n', 'Test command: `tox`\n'],
    ];
    for (const [kind, a, b] of pairs) {
      expect(
        conflicts({ 'AGENTS.md': a, 'CLAUDE.md': b }).findings.map((f) => f.kind),
        a,
      ).toEqual([kind]);
    }
  });

  test('treats Claude rules without paths as always-on and ones with paths as scoped', () => {
    const report = conflicts({
      'AGENTS.md': 'Use pnpm.\n',
      '.claude/rules/all.md': 'Use npm.\n',
      '.claude/rules/api.md': '---\npaths:\n  - api/**\n---\nUse yarn.\n',
    });
    expect(report.documents).toEqual(['.claude/rules/all.md', 'AGENTS.md']);
    expect(report.findings.map((f) => f.kind)).toEqual(['package-manager']);
  });

  test('ignores a value split across indentation phrasings on one line and sorts findings', () => {
    const report = conflicts({
      'AGENTS.md': 'Use pnpm.\nIndent with 2 spaces.\nRequires Node 18.\n',
      'CLAUDE.md': 'Use npm.\nIndent with tabs.\nRequires Node 20.\n',
    });
    expect(report.findings.map((f) => f.kind)).toEqual(['indentation', 'package-manager', 'runtime-version']);
    expect(report.summary.byKind).toEqual({ indentation: 1, 'package-manager': 1, 'runtime-version': 1 });
  });

  test('renders terminal and Markdown sections', () => {
    const root = repo({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': 'Use npm.\n' });
    const report = score(root, { conflicts: true });
    expect(renderTerminal(report)).toContain('Instruction conflicts');
    expect(renderTerminal(report)).toContain('CLAUDE.md:1:');
    expect(renderMarkdown(report)).toContain('## Instruction conflicts');
    const clean = score(repo({ 'AGENTS.md': 'Use pnpm.\n' }), { conflicts: true });
    expect(renderTerminal(clean)).toContain('no contradictions found');
    expect(renderMarkdown(clean)).toContain('No contradictions found.');
  });

  test('CLI --conflicts adds the report to JSON and leaves the exit code alone', () => {
    const root = repo({ 'AGENTS.md': 'Use pnpm.\n', 'CLAUDE.md': 'Use npm.\n' });
    const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');
    const withFlag = spawnSync(process.execPath, [cli, root, '--json', '--conflicts'], { encoding: 'utf8' });
    const without = spawnSync(process.execPath, [cli, root, '--json'], { encoding: 'utf8' });
    expect(withFlag.status).toBe(without.status);
    expect(JSON.parse(withFlag.stdout).conflicts.findings).toHaveLength(1);
    expect(JSON.parse(without.stdout).conflicts).toBeUndefined();
  });
});
