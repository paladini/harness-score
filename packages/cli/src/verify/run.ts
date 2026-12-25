import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createScanContext } from '../scan.js';
import type { ScanContext } from '../types.js';
import { buildFindings } from './findings.js';
import { benignEvent, hookText, isBlocked, plainEvent, probesFor } from './gate.js';
import { safeText } from './sanitize.js';
import type {
  GateProbeResult,
  VerifyCommandItem,
  VerifyHookItem,
  VerifyPlan,
  VerifyReport,
  VerifyResult,
  VerifyStatus,
} from './types.js';

export const DEFAULT_TIMEOUT_SECONDS = 120;
/** A result before the machine-dependent parts move to `experimental`. */
type RawResult = VerifyResult & { durationMs: number; outputTail?: string };

const OUTPUT_LIMIT = 64 * 1024;
/** Hard cap on captured stdout+stderr per process; only the tail above is ever read back. */
const OUTPUT_FILE_LIMIT = 16 * 1024 * 1024;
const OUTPUT_FILE_LIMIT_LABEL = `${OUTPUT_FILE_LIMIT / 1024 / 1024} MiB`;
const TAIL_LINES = 8;

/** Variables a run may see. Everything else, above all variables that hold tokens or cloud credentials, is withheld. HOME stays set (npm and compilers need it), so files in the home directory remain readable. */
const ENV_ALLOW = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'LANG',
  'TERM',
  'TMPDIR',
  'TMP',
  'TEMP',
  'TZ',
  'SystemRoot',
  'ComSpec',
  'PATHEXT',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramFiles',
  'ProgramData',
  'JAVA_HOME',
  'GOPATH',
  'GOROOT',
  'GOCACHE',
  'CARGO_HOME',
  'RUSTUP_HOME',
  'NVM_DIR',
  'PYENV_ROOT',
  'VIRTUAL_ENV',
];
const ENV_PREFIX_ALLOW = ['LC_', 'XDG_'];

function cleanEnv(root: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (ENV_ALLOW.includes(key) || ENV_PREFIX_ALLOW.some((p) => key.startsWith(p))) env[key] = value;
  }
  env.CI = 'true';
  env.HARNESS_SCORE_VERIFY = '1';
  env.CLAUDE_PROJECT_DIR = root;
  env.CURSOR_PROJECT_DIR = root;
  return env;
}

interface Execution {
  status: VerifyStatus;
  /** Stopped for producing more than OUTPUT_FILE_LIMIT of output. */
  outputLimited?: boolean;
  exitCode: number | null;
  durationMs: number;
  stdout: string;
  stderr: string;
}

function tail(text: string, lines = TAIL_LINES): string {
  const all = text.replace(/\r\n/g, '\n').trimEnd().split('\n');
  return all.slice(-lines).join('\n').slice(-2000);
}

/**
 * Supervisor run by `node -e`. It starts the real process in its own process group (POSIX) and, on timeout
 * or once the process has exited, kills the whole tree: `kill(-pgid)` on POSIX, `taskkill /T /F` on Windows.
 * That keeps test-runner workers from outliving a "stopped" command. Output goes to files, never pipes.
 */
const SUPERVISOR = `
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const p = JSON.parse(process.argv[1]);
const win = process.platform === 'win32';
const outFd = fs.openSync(p.outPath, 'w');
const errFd = fs.openSync(p.errPath, 'w');
const done = (r) => { process.stdout.write(JSON.stringify(r)); process.exit(0); };
let child;
try {
  child = spawn(p.file, p.args, { cwd: p.cwd, env: p.env, shell: p.shell, detached: !win, stdio: ['pipe', outFd, errFd], windowsHide: true });
} catch (e) { done({ error: e.code || 'ERR', message: String(e.message) }); }
const killTree = () => {
  try {
    if (win) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {}
};
let timedOut = false;
let outputLimited = false;
const timer = setTimeout(() => { timedOut = true; killTree(); }, p.timeoutMs);
// Output goes to files, so nothing else bounds it: a spewing process could
// fill the disk long before the timeout, and only the tail is read back.
// Stat the open fds, not the paths: the child can unlink its stdout target
// (via /proc/self/fd) and keep writing to the nameless file. Keep watching
// after a kill attempt so a failed kill is retried until the child exits.
const overLimit = () => {
  try {
    return fs.fstatSync(outFd).size + fs.fstatSync(errFd).size > p.outputLimitBytes;
  } catch {
    return false;
  }
};
const watcher = setInterval(() => {
  if (overLimit()) {
    outputLimited = true;
    killTree();
  }
}, 10);
child.stdin.on('error', () => {});
child.stdin.end(p.input);
child.on('error', (e) => { clearTimeout(timer); clearInterval(watcher); done({ error: e.code || 'ERR', message: String(e.message) }); });
// Final check on exit: a fast writer can produce over the limit and exit
// between two watcher ticks, and must not pass for having been quick.
child.on('exit', (code, signal) => { clearTimeout(timer); clearInterval(watcher); killTree(); if (overLimit()) outputLimited = true; done({ status: code, signal, timedOut, outputLimited }); });
`;

/** Run one process with a hard timeout, killing its whole process tree when time runs out. */
function execute(
  file: string,
  args: string[],
  opts: { root: string; shell: boolean; input?: string; timeoutMs: number },
): Execution {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-score-verify-'));
  const outPath = path.join(dir, 'out');
  const errPath = path.join(dir, 'err');
  const started = Date.now();
  try {
    const payload = JSON.stringify({
      file,
      args,
      shell: opts.shell,
      cwd: opts.root,
      env: cleanEnv(opts.root),
      input: opts.input ?? '',
      timeoutMs: opts.timeoutMs,
      outputLimitBytes: OUTPUT_FILE_LIMIT,
      outPath,
      errPath,
    });
    const res = spawnSync(process.execPath, ['-e', SUPERVISOR, payload], {
      encoding: 'utf8',
      timeout: opts.timeoutMs + 15_000,
      killSignal: 'SIGKILL',
      windowsHide: true,
    });
    const durationMs = Date.now() - started;
    const read = (p: string) => {
      // Read only the tail: the file may be far larger than the part kept.
      try {
        const fd = fs.openSync(p, 'r');
        try {
          const size = fs.fstatSync(fd).size;
          const length = Math.min(size, OUTPUT_LIMIT);
          const buffer = Buffer.alloc(length);
          fs.readSync(fd, buffer, 0, length, size - length);
          return buffer.toString('utf8');
        } finally {
          fs.closeSync(fd);
        }
      } catch {
        return '';
      }
    };
    const stdout = read(outPath);
    let stderr = read(errPath);
    let outcome: {
      status?: number | null;
      signal?: string | null;
      timedOut?: boolean;
      outputLimited?: boolean;
      error?: string;
      message?: string;
    };
    try {
      outcome = JSON.parse(res.stdout);
    } catch {
      return { status: 'timeout', exitCode: null, durationMs, stdout, stderr };
    }
    if (outcome.error) {
      stderr = outcome.message ?? outcome.error;
      return { status: 'unavailable', exitCode: null, durationMs, stdout, stderr };
    }
    if (outcome.outputLimited)
      return { status: 'fail', outputLimited: true, exitCode: null, durationMs, stdout, stderr };
    if (outcome.timedOut) return { status: 'timeout', exitCode: null, durationMs, stdout, stderr };
    const code = outcome.status ?? null;
    // 126/127 from a shell: the script is not executable or the command does not exist.
    const unavailable = opts.shell && (code === 126 || code === 127);
    return {
      status: unavailable ? 'unavailable' : code === 0 ? 'pass' : 'fail',
      exitCode: code,
      durationMs,
      stdout,
      stderr,
    };
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // temp cleanup is best effort
    }
  }
}

function runCommand(item: VerifyCommandItem, root: string, timeoutMs: number): RawResult {
  const r = execute(item.program, item.args, { root, shell: process.platform === 'win32', timeoutMs });
  const base = { id: item.id, kind: 'command' as const, exitCode: r.exitCode, durationMs: r.durationMs };
  if (r.outputLimited)
    return {
      ...base,
      status: 'fail',
      summary: `${item.display} exceeded the ${OUTPUT_FILE_LIMIT_LABEL} output limit`,
      outputTail: tail(`${r.stdout}\n${r.stderr}`),
    };
  switch (r.status) {
    case 'pass':
      return { ...base, status: 'pass', summary: `${item.display} exited 0` };
    case 'timeout':
      return {
        ...base,
        status: 'timeout',
        summary: `${item.display} did not finish in ${timeoutMs / 1000}s`,
      };
    case 'unavailable':
      return {
        ...base,
        status: 'unavailable',
        summary: `could not start ${item.program}${r.stderr ? `: ${tail(r.stderr, 1)}` : ' (not installed?)'}`,
      };
    default:
      // 127 (POSIX) or cmd.exe's "is not recognized" (Windows): a tool the script needs is not installed here.
      if (
        r.exitCode === 127 ||
        /is not recognized as an internal or external command|command not found/i.test(
          `${r.stdout}\n${r.stderr}`,
        )
      ) {
        return {
          ...base,
          status: 'unavailable',
          summary: `${item.display} could not find a tool it needs (dependencies not installed?)`,
          outputTail: tail(`${r.stdout}\n${r.stderr}`, 3),
        };
      }
      return {
        ...base,
        status: 'fail',
        summary: `${item.display} exited ${r.exitCode}`,
        outputTail: tail(`${r.stdout}\n${r.stderr}`),
      };
  }
}

function runHookOnce(hook: VerifyHookItem, root: string, stdin: string, timeoutMs: number): Execution {
  return hook.args
    ? execute(hook.command, hook.args, { root, shell: false, input: stdin, timeoutMs })
    : execute(hook.command, [], { root, shell: true, input: stdin, timeoutMs });
}

function runHook(hook: VerifyHookItem, ctx: ScanContext, root: string, timeoutMs: number): RawResult {
  const label = `${hook.event}${hook.matcher ? ` [${hook.matcher}]` : ''}`;
  if (!hook.gate) {
    const r = runHookOnce(hook, root, plainEvent(hook, root), timeoutMs);
    const base = { id: hook.id, kind: 'hook' as const, exitCode: r.exitCode, durationMs: r.durationMs };
    if (r.outputLimited)
      return {
        ...base,
        status: 'fail',
        summary: `${label} exceeded the ${OUTPUT_FILE_LIMIT_LABEL} output limit`,
        outputTail: tail(`${r.stdout}\n${r.stderr}`),
      };
    if (r.status === 'pass') return { ...base, status: 'pass', summary: `${label} ran and exited 0` };
    if (r.status === 'timeout')
      return { ...base, status: 'timeout', summary: `${label} did not finish in ${timeoutMs / 1000}s` };
    if (r.status === 'unavailable') {
      return {
        ...base,
        status: 'unavailable',
        summary: `${label} could not start (script missing or not executable?)`,
        outputTail: tail(r.stderr, 2),
      };
    }
    return {
      ...base,
      status: 'fail',
      summary: `${label} exited ${r.exitCode} on a harmless sample event`,
      outputTail: tail(`${r.stdout}\n${r.stderr}`),
    };
  }

  const benign = benignEvent(hook, root);
  const first = runHookOnce(hook, root, benign.stdin, timeoutMs);
  const base = { id: hook.id, kind: 'hook' as const, exitCode: first.exitCode, durationMs: first.durationMs };
  if (first.status === 'timeout')
    return { ...base, status: 'timeout', summary: `${label} did not finish in ${timeoutMs / 1000}s` };
  if (first.status === 'unavailable') {
    return {
      ...base,
      status: 'unavailable',
      summary: `${label} could not start (script missing or not executable?)`,
      outputTail: tail(first.stderr, 2),
    };
  }
  if (first.outputLimited)
    return {
      ...base,
      status: 'fail',
      summary: `${label} exceeded the ${OUTPUT_FILE_LIMIT_LABEL} output limit`,
      outputTail: tail(`${first.stdout}\n${first.stderr}`),
      gate: { allowsBenign: false, probes: [], unprobed: false },
    };
  const allowsBenign = first.status === 'pass' && !isBlocked(first.exitCode, first.stdout, hook.flavor);
  if (!allowsBenign) {
    return {
      ...base,
      status: 'fail',
      summary: `${label} blocked or failed a harmless sample (${benign.sample}); it may block everything`,
      outputTail: tail(`${first.stdout}\n${first.stderr}`),
      gate: { allowsBenign: false, probes: [], unprobed: false },
    };
  }

  const probes = probesFor(hook, hookText(hook, ctx), root);
  const results: GateProbeResult[] = [];
  let duration = first.durationMs;
  for (const { probe, event } of probes) {
    const r = runHookOnce(hook, root, event.stdin, timeoutMs);
    duration += r.durationMs;
    // A probe stopped for flooding was not "let through": say so, and do
    // not run the remaining probes into the same flood.
    if (r.outputLimited)
      return {
        ...base,
        durationMs: duration,
        status: 'fail',
        summary: `${label} exceeded the ${OUTPUT_FILE_LIMIT_LABEL} output limit`,
        outputTail: tail(`${r.stdout}\n${r.stderr}`),
        gate: { allowsBenign: true, probes: results, unprobed: false },
      };
    results.push({
      probe: probe.name,
      sample: event.sample,
      blocked: isBlocked(r.exitCode, r.stdout, hook.flavor),
    });
  }
  const missed = results.filter((p) => !p.blocked);
  const gate = { allowsBenign: true, probes: results, unprobed: probes.length === 0 };
  const common = { ...base, durationMs: duration, gate };
  if (probes.length === 0) {
    return {
      ...common,
      status: 'pass',
      summary: `${label} lets a harmless call through; nothing in it says what it blocks, so no blocking was tested`,
    };
  }
  if (missed.length > 0) {
    return {
      ...common,
      status: 'fail',
      summary: `${label} mentions ${missed.map((m) => m.probe).join(', ')} but let a sample of it through`,
    };
  }
  return {
    ...common,
    status: 'pass',
    summary: `${label} lets a harmless call through and blocks ${results.length}/${results.length} sampled: ${results.map((p) => p.probe).join(', ')}`,
  };
}

/**
 * Size and modification time of every scanned file. Compared before and after the run to report what the
 * run touched. Deliberately not `git status`: git can execute helpers named in the repository's own config.
 */
function snapshot(root: string, files: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const rel of files) {
    try {
      const st = fs.statSync(path.join(root, rel));
      out.set(rel, `${st.size}:${Math.floor(st.mtimeMs)}`);
    } catch {
      // vanished or unreadable: absent from the snapshot
    }
  }
  return out;
}

export interface RunOptions {
  timeoutSeconds?: number;
}

/** Execute a plan. Only called after the person confirmed it; see `buildVerifyPlan`. */
export function runVerify(ctx: ScanContext, plan: VerifyPlan, options: RunOptions = {}): VerifyReport {
  const timeoutSeconds = options.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
  const timeoutMs = timeoutSeconds * 1000;
  const root = ctx.root;
  const before = snapshot(root, ctx.files);
  const raw = plan.items.map((item) =>
    item.kind === 'command' ? runCommand(item, root, timeoutMs) : runHook(item, ctx, root, timeoutMs),
  );
  const after = snapshot(root, createScanContext(root).files);
  const changedByRun = [...new Set([...before.keys(), ...after.keys()])]
    .filter((rel) => before.get(rel) !== after.get(rel))
    .sort();
  const experimental: VerifyReport['experimental'] = { durationMs: {}, outputTail: {} };
  const results: VerifyResult[] = raw.map(({ durationMs, outputTail, ...result }) => {
    // Summaries quote hook events and commands from the repository: keep them to one safe line.
    result.summary = safeText(result.summary, 300);
    experimental.durationMs[result.id] = durationMs;
    if (outputTail) experimental.outputTail[result.id] = outputTail;
    return result;
  });
  const count = (s: VerifyStatus) => results.filter((r) => r.status === s).length;
  return {
    informational: true,
    timeoutSeconds,
    plan,
    results,
    findings: buildFindings(plan, results, changedByRun),
    changedByRun,
    experimental,
    summary: {
      total: results.length,
      pass: count('pass'),
      fail: count('fail'),
      unavailable: count('unavailable'),
      timeout: count('timeout'),
    },
  };
}
