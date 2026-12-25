import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
// Windows checkouts may use CRLF; the parsing below relies on LF.
const lf = (text: string) => text.replace(/\r\n/g, '\n');
const action = lf(fs.readFileSync(path.join(repoRoot, 'action.yml'), 'utf8'));

/** The inline github-script body of the `comment` step, dedented. */
function commentScript(): string {
  const start = action.indexOf('    - id: comment');
  const marker = action.indexOf('        script: |\n', start);
  const lines = action.slice(marker + '        script: |\n'.length).split('\n');
  const body: string[] = [];
  for (const line of lines) {
    if (line.trim() !== '' && !line.startsWith('          ')) break;
    body.push(line.slice(10));
  }
  return body.join('\n');
}

const check = (id: string, title: string, passed: boolean) => ({
  id,
  title,
  passed,
  points: 3,
  remediation: `Fix ${id}\nnow`,
});

async function runComment(opts: {
  scanOutcome?: string;
  diff?: object;
  existing?: boolean;
  remediation?: string;
}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-action-'));
  const file = path.join(dir, 'diff.json');
  const payload = {
    current: {
      checks: [
        {
          ...check('SNS-05', 'Tests exist', false),
          ...(opts.remediation ? { remediation: opts.remediation } : {}),
        },
        check('HKS-01', 'Hooks', true),
      ],
    },
    diff: {
      level: { before: 3, beforeName: 'Guided', after: 2, afterName: 'Basic', delta: -1 },
      score: {
        before: { earned: 60, max: 100, percent: 60 },
        after: { earned: 50, max: 100, percent: 50 },
        deltaPercent: -10,
      },
      dimensions: [{ title: 'Sensors', before: 60, after: 40, delta: -20 }],
      checksChanged: [
        { id: 'SNS-05', title: 'Tests exist', points: 3, change: 'newly-failing' },
        { id: 'CTX-01', title: 'Context', points: 2, change: 'newly-passing' },
      ],
      maturityModelChanged: false,
      presetChanged: false,
      ...opts.diff,
    },
  };
  fs.writeFileSync(file, JSON.stringify(payload));
  const script = commentScript().replace("'/tmp/harness-score-diff.json'", JSON.stringify(file)); // JSON quoting keeps Windows backslashes intact;
  const calls: Array<{ kind: string; body: string }> = [];
  const github = {
    paginate: async () => (opts.existing ? [{ id: 9, body: '<!-- harness-score-report --> old' }] : []),
    rest: {
      issues: {
        listComments: () => undefined,
        updateComment: async (a: { body: string }) => calls.push({ kind: 'update', body: a.body }),
        createComment: async (a: { body: string }) => calls.push({ kind: 'create', body: a.body }),
      },
    },
  };
  const context = { repo: { owner: 'o', repo: 'r' }, issue: { number: 1 } };
  const env = { HS_ENFORCED: 'true', HS_SCAN_OUTCOME: opts.scanOutcome ?? 'success' };
  const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor;
  await new AsyncFunction('require', 'github', 'context', 'process', script)(require, github, context, {
    env,
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return calls;
}

describe('Action PR comment', () => {
  test('shows level, score and dimension deltas, and how to fix each newly failing check', async () => {
    const [call] = await runComment({});
    expect(call!.kind).toBe('create');
    expect(call!.body).toContain('L3 · Guided → L2 · Basic');
    expect(call!.body).toContain('(-10pp)');
    expect(call!.body).toContain('| Sensors | 60% | 40% | -20pp |');
    expect(call!.body).toContain('**Newly failing:** SNS-05');
    expect(call!.body).toContain('- **SNS-05** Tests exist (3 pts): Fix SNS-05 now');
    expect(call!.body).toContain('<details>');
    expect(call!.body).not.toContain('The harness-score step failed');
  });

  test('updates the existing sticky comment instead of posting a new one', async () => {
    const [call] = await runComment({ existing: true });
    expect(call!.kind).toBe('update');
  });

  test('says so when the run failed the gate', async () => {
    const [call] = await runComment({ scanOutcome: 'failure' });
    expect(call!.body).toContain('The harness-score step failed; see the job log.');
  });

  test('defuses @mentions and markup in remediation text', async () => {
    const [call] = await runComment({ remediation: 'ask @octocat <img src=x> now' });
    expect(call!.body).not.toContain('@octocat');
    expect(call!.body).not.toContain('<img');
    expect(call!.body).toContain('@\u200boctocat &lt;img src=x> now');
  });

  test('omits the fix list when nothing newly fails', async () => {
    const [call] = await runComment({
      diff: { checksChanged: [{ id: 'CTX-01', title: 'Context', points: 2, change: 'newly-passing' }] },
    });
    expect(call!.body).not.toContain('<details>');
    expect(call!.body).toContain('**Newly passing:** CTX-01');
  });
});

describe('Action PR comment steps', () => {
  const step = (id: string) => {
    const start = action.indexOf(`    - id: ${id}\n`);
    return action.slice(
      start,
      action.indexOf('\n    - ', start + 1) === -1 ? undefined : action.indexOf('\n    - ', start + 1),
    );
  };

  test('run after a failed gate and never fail the job themselves', () => {
    for (const id of ['baseline', 'diff', 'comment']) expect(step(id)).toContain('!cancelled()');
    expect(step('baseline')).toContain('continue-on-error: true');
    expect(step('diff')).toContain('continue-on-error: true');
    expect(step('diff')).toContain("steps.baseline.outcome == 'success'");
    expect(step('comment')).toContain("steps.diff.outcome == 'success'");
  });

  test('says so when the base cannot be compared and when the comment cannot be posted', () => {
    expect(step('no-comparison')).toContain(
      "steps.baseline.outcome == 'failure' || steps.diff.outcome == 'failure'",
    );
    expect(step('no-comparison')).toContain(
      '::warning::harness-score: no comparison with the base branch, comment skipped',
    );
    expect(step('no-comparison')).toContain('GITHUB_STEP_SUMMARY');
    expect(step('comment')).toContain('continue-on-error: true');
    expect(step('comment-failed')).toContain("steps.comment.outcome == 'failure'");
    expect(step('comment-failed')).toContain(
      '::warning::harness-score: the pull-request comment could not be posted',
    );
    expect(step('comment-failed')).toContain('GITHUB_STEP_SUMMARY');
  });

  test('the legacy entrypoint stays identical', () => {
    expect(lf(fs.readFileSync(path.join(repoRoot, 'action/action.yml'), 'utf8'))).toBe(action);
  });
});
