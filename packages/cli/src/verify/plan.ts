import type { HarnessArtifact } from '../harness/collectors.js';
import { collectHookConfigs } from '../harness/collectors.js';
import { parseCodexTomlHooks } from '../harness/hooks.js';
import type { ScanContext } from '../types.js';
import { safeJsonParse } from '../util.js';
import { hookScripts, KIRO_EVENTS } from './gate.js';
import { safeText } from './sanitize.js';
import type {
  VerifyCommandItem,
  VerifyCommandRole,
  VerifyHookItem,
  VerifyItem,
  VerifyPlan,
} from './types.js';

const CLAUDE_GATE = new Set(['PreToolUse', 'PermissionRequest']);
/** Gemini CLI: only BeforeTool can block a tool call. */
const GEMINI_GATE = new Set(['BeforeTool']);
/** GitHub Copilot (camelCase events): only preToolUse can deny a tool call. */
const COPILOT_GATE = new Set(['preToolUse']);
/** Kiro: the only trigger with a sample event that can block a tool call. */
const KIRO_GATE = new Set(['PreToolUse']);
const CURSOR_GATE = new Set(['beforeShellExecution', 'beforeMCPExecution', 'preToolUse', 'beforeReadFile']);

const SCRIPT_NAMES: Record<VerifyCommandRole, string[]> = {
  test: ['test'],
  lint: ['lint'],
  typecheck: ['typecheck', 'type-check', 'check-types', 'tsc'],
};

function packageManager(ctx: ScanContext): string {
  if (ctx.has('pnpm-lock.yaml')) return 'pnpm';
  if (ctx.has('bun.lock') || ctx.has('bun.lockb')) return 'bun';
  if (ctx.has('yarn.lock')) return 'yarn';
  return 'npm';
}

function cmd(
  id: string,
  role: VerifyCommandRole,
  program: string,
  args: string[],
  source: string,
  details: string[] = [],
): VerifyCommandItem {
  return { kind: 'command', id, role, display: [program, ...args].join(' '), program, args, source, details };
}

/** Test, lint and type commands the scanner detects from root manifests. Nothing is inferred beyond that. */
function detectCommands(ctx: ScanContext): VerifyCommandItem[] {
  const out: VerifyCommandItem[] = [];
  const raw = ctx.read('package.json');
  const pkg = raw ? safeJsonParse(raw) : null;
  const scripts =
    pkg && typeof pkg === 'object' && (pkg as Record<string, unknown>).scripts
      ? ((pkg as Record<string, unknown>).scripts as Record<string, unknown>)
      : {};
  const pm = packageManager(ctx);
  for (const role of ['test', 'lint', 'typecheck'] as const) {
    const name = SCRIPT_NAMES[role].find((n) => typeof scripts[n] === 'string');
    if (!name) continue;
    if (role === 'test' && String(scripts[name]).includes('no test specified')) continue;
    // npm-style runners also run pre<name> and post<name>, so show those bodies too.
    const details = [`pre${name}`, name, `post${name}`]
      .filter((n) => typeof scripts[n] === 'string')
      .map((n) => `scripts.${n}: ${safeText(scripts[n], 160)}`);
    out.push(cmd(`cmd:${role}`, role, pm, ['run', name], `package.json scripts.${name}`, details));
  }
  const hasPy = ctx.has('pyproject.toml') || ctx.has('pytest.ini') || ctx.has('tox.ini');
  if (ctx.has('go.mod')) out.push(cmd('cmd:test:go', 'test', 'go', ['test', './...'], 'go.mod'));
  if (ctx.has('Cargo.toml')) out.push(cmd('cmd:test:cargo', 'test', 'cargo', ['test'], 'Cargo.toml'));
  if (hasPy && (ctx.has('pytest.ini') || (ctx.read('pyproject.toml') ?? '').includes('[tool.pytest'))) {
    out.push(cmd('cmd:test:pytest', 'test', 'python', ['-m', 'pytest'], 'pytest configuration'));
  }
  if (
    ctx.has('ruff.toml') ||
    ctx.has('.ruff.toml') ||
    (ctx.read('pyproject.toml') ?? '').includes('[tool.ruff')
  ) {
    out.push(cmd('cmd:lint:ruff', 'lint', 'ruff', ['check', '.'], 'ruff configuration'));
  }
  return out;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function claudeShapedHooks(
  artifact: HarnessArtifact,
  hooks: Record<string, unknown>,
  counter: { n: number },
  flavor: 'claude' | 'gemini' = 'claude',
): VerifyHookItem[] {
  const out: VerifyHookItem[] = [];
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      const g = record(group);
      if (!g || !Array.isArray(g.hooks)) continue;
      const matcher = typeof g.matcher === 'string' && g.matcher !== '' ? g.matcher : undefined;
      for (const handler of g.hooks) {
        const h = record(handler);
        if (h?.type !== 'command' || typeof h.command !== 'string' || h.command.trim() === '') continue;
        const args =
          Array.isArray(h.args) && h.args.every((a) => typeof a === 'string')
            ? (h.args as string[])
            : undefined;
        counter.n += 1;
        out.push({
          kind: 'hook',
          id: `hook:${counter.n}`,
          source: artifact.path,
          event,
          ...(matcher && { matcher }),
          command: h.command,
          ...(args && { args }),
          gate: (flavor === 'gemini' ? GEMINI_GATE : CLAUDE_GATE).has(event),
          flavor,
          details: [],
        });
      }
    }
  }
  return out;
}

function copilotHooks(
  artifact: HarnessArtifact,
  hooks: Record<string, unknown>,
  counter: { n: number },
  skipped: VerifyPlan['skipped'],
): VerifyHookItem[] {
  const out: VerifyHookItem[] = [];
  const windows = process.platform === 'win32';
  for (const [event, handlers] of Object.entries(hooks)) {
    if (!Array.isArray(handlers)) continue;
    // PascalCase event names select Copilot's VS Code-compatible payload, which is not sent here.
    if (/^[A-Z]/.test(event)) {
      skipped.push({
        source: artifact.path,
        reason: `${event}: PascalCase (VS Code format) hook events are not verified yet`,
      });
      continue;
    }
    for (const handler of handlers) {
      const h = record(handler);
      if (!h || (h.type !== undefined && h.type !== 'command')) continue;
      const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
      const exec = str(h.exec);
      const args =
        exec && Array.isArray(h.args) && h.args.every((a) => typeof a === 'string')
          ? (h.args as string[])
          : exec
            ? []
            : undefined;
      const command = exec ?? (windows ? str(h.powershell) : str(h.bash)) ?? str(h.command);
      if (!command) continue;
      counter.n += 1;
      out.push({
        kind: 'hook',
        id: `hook:${counter.n}`,
        source: artifact.path,
        event,
        ...(str(h.matcher) && { matcher: str(h.matcher) }),
        command,
        ...(args && { args }),
        gate: COPILOT_GATE.has(event),
        flavor: 'copilot',
        details: [],
      });
    }
  }
  return out;
}

function cursorHooks(
  artifact: HarnessArtifact,
  hooks: Record<string, unknown>,
  counter: { n: number },
): VerifyHookItem[] {
  const out: VerifyHookItem[] = [];
  for (const [event, handlers] of Object.entries(hooks)) {
    if (!Array.isArray(handlers)) continue;
    for (const handler of handlers) {
      const h = record(handler);
      if (!h || typeof h.command !== 'string' || h.command.trim() === '') continue;
      const args =
        Array.isArray(h.args) && h.args.every((a) => typeof a === 'string')
          ? (h.args as string[])
          : undefined;
      counter.n += 1;
      out.push({
        kind: 'hook',
        id: `hook:${counter.n}`,
        source: artifact.path,
        event,
        ...(typeof h.matcher === 'string' && h.matcher !== '' && { matcher: h.matcher }),
        command: h.command,
        ...(args && { args }),
        gate: CURSOR_GATE.has(event),
        flavor: 'cursor',
        details: [],
      });
    }
  }
  return out;
}

/** Kiro `.kiro/hooks/*.json`: a flat `hooks` array whose entries hold one `trigger` and one `action`. */
function kiroHooks(
  artifact: HarnessArtifact,
  hooks: unknown[],
  counter: { n: number },
  skipped: VerifyPlan['skipped'],
): VerifyHookItem[] {
  const out: VerifyHookItem[] = [];
  const reasons = new Set<string>();
  for (const entry of hooks) {
    const h = record(entry);
    const action = record(h?.action);
    // Kiro never runs a disabled hook, and an `agent` action is a prompt, not a command.
    if (!h || typeof h.trigger !== 'string' || h.enabled === false || action?.type !== 'command') continue;
    if (typeof action.command !== 'string' || action.command.trim() === '') continue;
    if (!KIRO_EVENTS.has(h.trigger)) {
      reasons.add(`${h.trigger}: this Kiro trigger is not verified yet`);
      continue;
    }
    if (h.confirm !== undefined) {
      reasons.add(`${h.trigger}: Kiro asks before it runs this hook (confirm)`);
      continue;
    }
    if (h.matcher !== undefined && typeof h.matcher !== 'string') {
      reasons.add(`${h.trigger}: matcher is not a string`);
      continue;
    }
    counter.n += 1;
    out.push({
      kind: 'hook',
      id: `hook:${counter.n}`,
      source: artifact.path,
      event: h.trigger,
      ...(h.matcher && { matcher: h.matcher }),
      command: action.command,
      gate: KIRO_GATE.has(h.trigger),
      flavor: 'kiro',
      details: [],
    });
  }
  for (const reason of reasons) skipped.push({ source: artifact.path, reason });
  return out;
}

/**
 * List what `--verify` would execute, without executing anything. Hook formats other than
 * Claude Code, Codex (`hooks.json` and `config.toml`), Cursor, Gemini CLI, GitHub Copilot and Kiro are listed as skipped.
 */
export function buildVerifyPlan(ctx: ScanContext): VerifyPlan {
  const items: VerifyItem[] = detectCommands(ctx);
  const skipped: VerifyPlan['skipped'] = [];
  const counter = { n: 0 };
  for (const artifact of collectHookConfigs(ctx)) {
    const supported =
      (artifact.toolId === 'claude-code' ||
        artifact.toolId === 'cursor' ||
        artifact.toolId === 'codex' ||
        artifact.toolId === 'gemini-cli' ||
        artifact.toolId === 'copilot' ||
        artifact.toolId === 'kiro') &&
      (artifact.path.endsWith('.json') || (artifact.toolId === 'codex' && artifact.path.endsWith('.toml')));
    if (!supported) {
      skipped.push({ source: artifact.path, reason: `${artifact.toolId} hook format is not verified yet` });
      continue;
    }
    // Hooks in a nested directory belong to another project root (fixtures, examples, packages).
    if (!artifact.path.startsWith('.')) {
      skipped.push({
        source: artifact.path,
        reason: 'nested configuration (only the repository root is verified)',
      });
      continue;
    }
    const raw = ctx.read(artifact.path) ?? '';
    if (artifact.toolId === 'kiro') {
      const entries = record(safeJsonParse(raw))?.hooks;
      if (Array.isArray(entries)) items.push(...kiroHooks(artifact, entries, counter, skipped));
      else skipped.push({ source: artifact.path, reason: 'no hooks array to read' });
      continue;
    }
    // Codex also accepts the same hooks inline in config.toml as [[hooks.Event]] tables.
    const hooks = artifact.path.endsWith('.toml')
      ? record(parseCodexTomlHooks(raw))
      : record(record(safeJsonParse(raw))?.hooks);
    if (!hooks) {
      skipped.push({ source: artifact.path, reason: 'no hooks object to read' });
      continue;
    }
    items.push(
      ...(artifact.toolId === 'cursor'
        ? cursorHooks(artifact, hooks, counter)
        : artifact.toolId === 'copilot'
          ? copilotHooks(artifact, hooks, counter, skipped)
          : claudeShapedHooks(
              artifact,
              hooks,
              counter,
              artifact.toolId === 'gemini-cli' ? 'gemini' : 'claude',
            )),
    );
  }
  for (const item of items) {
    if (item.kind === 'hook') item.details = hookScripts(item, ctx);
  }
  return { items, skipped };
}
