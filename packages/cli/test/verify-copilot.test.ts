import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { createScanContext } from '../src/scan.js';
import { benignEvent, isBlocked, plainEvent, probesFor } from '../src/verify/gate.js';
import { buildVerifyPlan } from '../src/verify/plan.js';
import { runVerify } from '../src/verify/run.js';
import type { VerifyHookItem } from '../src/verify/types.js';

const tmpDirs: string[] = [];
afterAll(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

function makeRepo(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-copilot-'));
  tmpDirs.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

// Reads the documented camelCase payload: toolName plus toolArgs as a JSON STRING. Denies like the docs' example.
const GATE = `
let d = '';
process.stdin.on('data', (c) => (d += c));
process.stdin.on('end', () => {
  const i = JSON.parse(d);
  const args = JSON.parse(i.toolArgs);
  const text = (args.command ?? '') + (args.path ?? '');
  if (/rm -rf|\\.env/.test(text)) {
    process.stdout.write(JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: 'no' }));
  }
});
`;

const hooksFile = (hooks: unknown) => JSON.stringify({ version: 1, hooks });

describe('verify: GitHub Copilot hooks', () => {
  test('reads .github/hooks/*.json, picks the shell command and skips PascalCase events', () => {
    const ctx = createScanContext(
      makeRepo({
        '.github/hooks/g.json': hooksFile({
          preToolUse: [{ type: 'command', bash: 'node gate.js', powershell: 'node gate.js' }],
          postToolUse: [{ command: 'node after.js' }],
          sessionStart: [
            { type: 'http', url: 'https://example.invalid' },
            { exec: 'node', args: ['s.js'] },
          ],
          PreToolUse: [{ command: 'node vscode.js' }],
        }),
      }),
    );
    const plan = buildVerifyPlan(ctx);
    const hooks = plan.items.filter((i): i is VerifyHookItem => i.kind === 'hook');
    expect(hooks.map((h) => `${h.flavor}:${h.event}:${h.gate}`)).toEqual([
      'copilot:preToolUse:true',
      'copilot:postToolUse:false',
      'copilot:sessionStart:false',
    ]);
    expect(hooks[2]).toMatchObject({ command: 'node', args: ['s.js'] });
    expect(plan.skipped.map((s) => s.reason).join('\n')).toContain('PascalCase');
  });

  test('sample events use toolName and a JSON-string toolArgs', () => {
    const hook: VerifyHookItem = {
      kind: 'hook',
      id: 'hook:1',
      source: '.github/hooks/g.json',
      event: 'preToolUse',
      command: 'x',
      gate: true,
      flavor: 'copilot',
      details: [],
    };
    const e = JSON.parse(benignEvent(hook, '/r').stdin);
    expect(e).toMatchObject({ toolName: 'bash', cwd: '/r', sessionId: expect.any(String) });
    expect(JSON.parse(e.toolArgs)).toEqual({ command: 'echo harness-score-verify' });
    const probes = probesFor(hook, 'rm -rf and .env', '/r').map((p) => p.probe.name);
    expect(probes).toEqual(['rm -rf', '.env / secrets']);
    expect(JSON.parse(plainEvent(hook, '/r')).toolName).toBe('bash');
    // An edit-only matcher gets file events, never a shell probe.
    const edit = { ...hook, matcher: 'edit|create' };
    expect(JSON.parse(benignEvent(edit, '/r').stdin).toolName).toBe('edit');
  });

  test('deny detection: permissionDecision deny, or any non-zero exit', () => {
    expect(isBlocked(0, '{"permissionDecision":"deny"}', 'copilot')).toBe(true);
    expect(isBlocked(0, '{"permissionDecision":"allow"}', 'copilot')).toBe(false);
    expect(isBlocked(1, '', 'copilot')).toBe(true);
    expect(isBlocked(1, '', 'claude')).toBe(false);
  });

  test('a gate that denies what it mentions passes; one that ignores it is flagged', () => {
    const good = makeRepo({
      'gate.cjs': `${GATE}// rm -rf .env`,
      '.github/hooks/g.json': hooksFile({
        preToolUse: [{ bash: 'node gate.cjs', powershell: 'node gate.cjs' }],
      }),
    });
    const ctx = createScanContext(good);
    const report = runVerify(ctx, buildVerifyPlan(ctx), { timeoutSeconds: 30 });
    expect(report.results.map((r) => r.status)).toEqual(['pass']);
    expect(report.results[0]?.summary).toContain('blocks 2/2');

    const bad = makeRepo({
      'gate.cjs': '// rm -rf\nprocess.stdin.resume();',
      '.github/hooks/g.json': hooksFile({
        preToolUse: [{ bash: 'node gate.cjs', powershell: 'node gate.cjs' }],
      }),
    });
    const ctx2 = createScanContext(bad);
    const report2 = runVerify(ctx2, buildVerifyPlan(ctx2), { timeoutSeconds: 30 });
    expect(report2.results[0]?.status).toBe('fail');
    expect(report2.findings.map((f) => f.id)).toContain('verify-gate-misses-risky-call');
  });
});
