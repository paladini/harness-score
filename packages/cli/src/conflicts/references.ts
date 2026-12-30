/**
 * What the repository itself declares, as a second opinion for the instruction files: lockfiles,
 * runtime version files, `engines`, `go.mod`, `requires-python` and the root `.editorconfig`.
 * Every reader returns nothing when the declaration is missing or ambiguous.
 */

import type { ScanContext } from '../types.js';

export interface ConfigStatement {
  file: string;
  line: number;
  text: string;
}

export interface RuntimeReference extends ConfigStatement {
  runtime: string;
  version: number[];
  /** True when the file declares a minimum ("go 1.22", ">=18"), false for a pinned version. */
  min: boolean;
  label: string;
}

const LOCKFILES: Array<[string, string]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
  ['bun.lockb', 'bun'],
  ['bun.lock', 'bun'],
];

export const LOCKFILE_NAMES = LOCKFILES.map(([file]) => file);

/** The package manager implied by the root lockfile, when exactly one manager has one. */
export function lockfilePackageManager(ctx: ScanContext): (ConfigStatement & { value: string }) | null {
  const present = LOCKFILES.filter(([file]) => ctx.has(file));
  const managers = new Set(present.map(([, pm]) => pm));
  if (managers.size !== 1) return null;
  const [file, value] = present[0]!;
  return { file, line: 1, text: file, value };
}

function firstLine(text: string): { line: number; text: string } | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const i = lines.findIndex((l) => l.trim() !== '' && !l.trim().startsWith('#'));
  return i < 0 ? null : { line: i + 1, text: lines[i]!.trim() };
}

const numbers = (v: string) => v.split('.').map(Number);

export function runtimeReferences(ctx: ScanContext): RuntimeReference[] {
  const out: RuntimeReference[] = [];
  const pinned = (file: string, runtime: string, name: string, re: RegExp) => {
    const text = ctx.read(file);
    const first = text === null ? null : firstLine(text);
    const m = first ? re.exec(first.text) : null;
    if (first && m) {
      out.push({
        file,
        line: first.line,
        text: first.text,
        runtime,
        version: numbers(m[1]!),
        min: false,
        label: `${name} ${m[1]}`,
      });
    }
  };
  pinned('.nvmrc', 'node', 'Node.js', /^v?(\d{1,2}(?:\.\d+){0,2})$/);
  pinned('.node-version', 'node', 'Node.js', /^v?(\d{1,2}(?:\.\d+){0,2})$/);
  pinned('.python-version', 'python', 'Python', /^(3\.\d{1,2}(?:\.\d+)?)$/);
  pinned('.ruby-version', 'ruby', 'Ruby', /^(?:ruby-)?(\d\.\d{1,2}(?:\.\d+)?)$/);

  const tools = ctx.read('.tool-versions');
  if (tools !== null) {
    const ids: Record<string, [string, string, RegExp]> = {
      nodejs: ['node', 'Node.js', /^v?(\d{1,2}(?:\.\d+){0,2})$/],
      python: ['python', 'Python', /^(3\.\d{1,2}(?:\.\d+)?)$/],
      golang: ['go', 'Go', /^(1\.\d{1,2}(?:\.\d+)?)$/],
      ruby: ['ruby', 'Ruby', /^(\d\.\d{1,2}(?:\.\d+)?)$/],
    };
    tools.split(/\r\n|\r|\n/).forEach((raw, i) => {
      const [tool, version, ...rest] = raw.trim().split(/\s+/);
      const spec = tool ? ids[tool] : undefined;
      const m = spec && version && rest.length === 0 ? spec[2].exec(version) : null;
      if (spec && m) {
        out.push({
          file: '.tool-versions',
          line: i + 1,
          text: raw.trim(),
          runtime: spec[0],
          version: numbers(m[1]!),
          min: false,
          label: `${spec[1]} ${m[1]}`,
        });
      }
    });
  }

  const goMod = ctx.read('go.mod');
  if (goMod !== null) {
    const m = /^go\s+(1\.\d{1,2})(?:\.\d+)?\s*$/m.exec(goMod);
    if (m) {
      out.push({
        file: 'go.mod',
        line: goMod.slice(0, m.index).split('\n').length,
        text: m[0].trim(),
        runtime: 'go',
        version: numbers(m[1]!),
        min: true,
        label: `Go ${m[1]}+`,
      });
    }
  }

  const pkg = ctx.read('package.json');
  if (pkg !== null) {
    const m = /"engines"\s*:\s*\{[^}]*?"node"\s*:\s*">=\s*v?(\d{1,2})(?:\.\d+)*\s*"/.exec(pkg);
    if (m) {
      const at = pkg.indexOf('"node"', m.index);
      out.push({
        file: 'package.json',
        line: pkg.slice(0, at).split('\n').length,
        text: /"node"\s*:\s*"[^"]*"/.exec(pkg.slice(at))![0],
        runtime: 'node',
        version: [Number(m[1])],
        min: true,
        label: `Node.js ${m[1]}+`,
      });
    }
  }

  const pyproject = ctx.read('pyproject.toml');
  if (pyproject !== null) {
    const m = /^requires-python\s*=\s*["']>=\s*(3\.\d{1,2})(?:\.\d+)?\s*["']/m.exec(pyproject);
    if (m) {
      out.push({
        file: 'pyproject.toml',
        line: pyproject.slice(0, m.index).split('\n').length,
        text: m[0].trim(),
        runtime: 'python',
        version: numbers(m[1]!),
        min: true,
        label: `Python ${m[1]}+`,
      });
    }
  }
  return out;
}

export interface EditorconfigIndent extends ConfigStatement {
  value: string;
  label: string;
  /** Indentation values set by any other section: an instruction matching one of them is not in conflict. */
  others: Set<string>;
}

function indentOf(style: string | undefined, size: string | undefined): string | null {
  if (style === 'tab') return 'tabs';
  if (style === 'space' && size && /^\d$/.test(size)) return `${size} spaces`;
  return null;
}

/** The indentation the root `.editorconfig` asks for every file (`[*]`), if it sets one. */
export function editorconfigIndent(ctx: ScanContext): EditorconfigIndent | null {
  const text = ctx.read('.editorconfig');
  if (text === null) return null;
  type Section = { name: string; style?: string; size?: string; line: number };
  const sections: Section[] = [];
  let current: Section | null = null;
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim();
    const header = /^\[(.+)\]$/.exec(line);
    if (header) {
      current = { name: header[1]!, line: i + 1 };
      sections.push(current);
      return;
    }
    const kv = /^([\w]+)\s*[=:]\s*(\S+)/.exec(line);
    if (!kv || !current) return;
    const key = kv[1]!.toLowerCase();
    if (key === 'indent_style') current.style = kv[2]!.toLowerCase();
    else if (key === 'indent_size') current.size = kv[2]!.toLowerCase();
  });
  const star = sections.filter((s) => s.name === '*');
  if (star.length !== 1) return null;
  const root = star[0]!;
  const value = indentOf(root.style, root.size);
  if (!value) return null;
  const others = new Set<string>();
  for (const s of sections) {
    if (s === root) continue;
    const v = indentOf(s.style ?? root.style, s.size ?? root.size);
    if (v) others.add(v);
  }
  return { file: '.editorconfig', line: root.line, text: `[*] ${value}`, value, label: value, others };
}
