import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { collectRules, collectSubagents, detectHarnesses } from '../src/harness/index.js';
import { score } from '../src/index.js';
import { parseTomlTopLevelStrings } from '../src/util.js';
import { check, fakeContext } from './helpers.js';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures');
const CODEX = path.join(FIXTURES, 'codex');

describe('codex fixture', () => {
  test('counts .codex/agents/*.toml as subagents with name and description', () => {
    const report = score(CODEX);
    expect(report.detectedHarnesses).toContain('codex');
    for (const id of ['AGT-01', 'AGT-02']) {
      const result = report.checks.find((entry) => entry.id === id);
      expect(result?.passed, `${id}: ${result?.evidence}`).toBe(true);
    }
    expect(report.checks.find((entry) => entry.id === 'AGT-01')?.evidence).toContain('(codex)');
  });
});

describe('Codex subagents and rules', () => {
  test('AGT-02 rejects a TOML agent without a description', async () => {
    const ctx = fakeContext({
      '.codex/agents/reviewer.toml': 'name = "reviewer"\ndeveloper_instructions = "Review."\n',
    });
    expect((await check('AGT-01')).run(ctx).passed).toBe(true);
    expect((await check('AGT-02')).run(ctx).passed).toBe(false);
  });

  test('AGT-02 ignores name and description that live inside a table', async () => {
    const ctx = fakeContext({
      '.codex/agents/reviewer.toml': '[features]\nname = "reviewer"\ndescription = "Reviews diffs."\n',
    });
    expect((await check('AGT-02')).run(ctx).passed).toBe(false);
  });

  test('only TOML files directly in .codex/agents count', () => {
    const ctx = fakeContext({
      '.codex/agents/reviewer.md': '---\nname: r\ndescription: d\n---\n',
      '.codex/agents/nested/reviewer.toml': 'name = "r"\ndescription = "d"\n',
    });
    expect(collectSubagents(ctx)).toEqual([]);
  });

  test('.codex/rules/*.rules identifies Codex without counting as prose rules', () => {
    const ctx = fakeContext({ '.codex/rules/default.rules': 'prefix_rule(pattern = ["ls"])\n' });
    expect(detectHarnesses(ctx)).toEqual(['codex']);
    expect(collectRules(ctx)).toEqual([]);
    expect(detectHarnesses(fakeContext({ '.codex/rules/notes.md': '# Notes' }))).toEqual([]);
  });

  test('user-scope ~/.codex/rules identifies Codex and the .codex root works as scan root', () => {
    const overlay = fakeContext({ '.codex/rules/default.rules': 'prefix_rule(pattern = ["ls"])\n' });
    expect(detectHarnesses({ ...overlay, overlayFiles: new Set(overlay.files) })).toEqual(['codex']);

    const nativeRoot = fakeContext(
      { 'agents/reviewer.toml': 'name = "r"\ndescription = "d"\n', 'rules/default.rules': '' },
      '/repo/.codex',
    );
    expect(collectSubagents(nativeRoot).map((a) => a.canonicalPath)).toEqual(['.codex/agents/reviewer.toml']);
    expect(detectHarnesses(nativeRoot)).toEqual(['codex']);
  });
});

describe('parseTomlTopLevelStrings', () => {
  test('reads basic, literal and multi-line strings before the first table', () => {
    const parsed = parseTomlTopLevelStrings(
      [
        '# comment',
        'name = "rev\\"iewer" # trailing',
        "description = 'Use for reviews.'",
        'developer_instructions = """',
        'Line one.',
        'Line two."""',
        'model_reasoning_effort = "high"',
        'enabled = true',
        '[features]',
        'shell_tool = "no"',
      ].join('\n'),
    );
    expect(parsed).toEqual({
      name: 'rev"iewer',
      description: 'Use for reviews.',
      developer_instructions: 'Line one.\nLine two.',
      model_reasoning_effort: 'high',
    });
  });

  test('treats empty strings as missing for AGT-02', async () => {
    const ctx = fakeContext({ '.codex/agents/r.toml': 'name = "r"\ndescription = ""\n' });
    expect(parseTomlTopLevelStrings('description = ""').description).toBe('');
    expect((await check('AGT-02')).run(ctx).passed).toBe(false);
  });
});
