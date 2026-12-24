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

  test('does not compare nested or path-scoped files', () => {
    const report = conflicts({
      'AGENTS.md': 'Use pnpm.\n',
      'packages/api/AGENTS.md': 'Use npm.\n',
      '.cursor/rules/api.mdc': '---\nglobs: api/**\n---\nUse yarn.\n',
      '.cursor/rules/always.mdc': '---\nalwaysApply: true\n---\nUse pnpm.\n',
    });
    expect(report.findings).toEqual([]);
    expect(report.documents).toEqual(['.cursor/rules/always.mdc', 'AGENTS.md']);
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
