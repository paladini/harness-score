import type { Check, CheckOutcome, ScanContext } from '../types.js';
import { safeJsonParse } from '../util.js';

/** Scoring model 2: Environment dimension. File facts only; nothing is built, installed or run. */

/** Strip line and block comments and trailing commas so devcontainer.json (JSONC) parses. */
export function parseJsonc(content: string): unknown | undefined {
  let out = '';
  let inString = false;
  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i]!;
    const next = content[i + 1];
    if (inString) {
      out += ch;
      if (ch === '\\') out += content[++i] ?? '';
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === '/' && next === '/') {
      while (i < content.length && content[i] !== '\n') i += 1;
      out += '\n';
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < content.length && !(content[i] === '*' && content[i + 1] === '/')) i += 1;
      i += 1;
    } else out += ch;
  }
  return safeJsonParse(out.replace(/^﻿/, '').replace(/,(\s*[}\]])/g, '$1'));
}

const DEVCONTAINER_RE = /^(\.devcontainer\/([^/]+\/)?devcontainer\.json|\.devcontainer\.json)$/;
const NIX_FILES = ['flake.nix', 'shell.nix', 'devbox.json'];

function jsonObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** Ecosystems recognised from root manifests; ENV-02 and ENV-04 do not apply without one. */
const MANIFESTS = [
  'package.json',
  'pyproject.toml',
  'requirements.txt',
  'setup.py',
  'go.mod',
  'Cargo.toml',
  'Gemfile',
  'composer.json',
  'mix.exs',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'global.json',
  'pubspec.yaml',
];

function hasEcosystem(ctx: ScanContext): boolean {
  return MANIFESTS.some((f) => ctx.has(f)) || ctx.matching(/^[^/]+\.(csproj|sln)$/).length > 0;
}

export const environmentChecks: Check[] = [
  {
    id: 'ENV-01',
    dimension: 'env',
    title: 'Reproducible environment declared',
    points: 4,
    remediation:
      'Add .devcontainer/devcontainer.json (or a Nix flake / devbox.json) so an agent, CI and a new teammate start from the same toolchain.',
    run(ctx) {
      const dev = ctx.matching(DEVCONTAINER_RE);
      for (const file of dev) {
        const parsed = jsonObject(parseJsonc(ctx.read(file) ?? ''));
        if (
          parsed &&
          ('image' in parsed || 'build' in parsed || 'dockerComposeFile' in parsed || 'features' in parsed)
        ) {
          return { passed: true, evidence: `${file} declares the environment.` };
        }
      }
      const nix = NIX_FILES.filter((f) => ctx.has(f));
      if (nix.length > 0) return { passed: true, evidence: `${nix[0]} declares the environment.` };
      return {
        passed: false,
        evidence:
          dev.length > 0
            ? `${dev[0]} is not valid JSON or sets no image, build or compose file.`
            : 'No devcontainer.json, flake.nix, shell.nix or devbox.json found.',
      };
    },
  },
  {
    id: 'ENV-02',
    dimension: 'env',
    title: 'Runtime version pinned',
    points: 3,
    remediation:
      'Pin the language runtime in a file tools read: .nvmrc, .tool-versions, .python-version, rust-toolchain.toml, engines in package.json or requires-python.',
    run(ctx): CheckOutcome {
      if (!hasEcosystem(ctx))
        return { passed: true, applicable: false, evidence: 'No language manifest found.' };
      const files = [
        '.nvmrc',
        '.node-version',
        '.tool-versions',
        'mise.toml',
        '.mise.toml',
        '.python-version',
        'rust-toolchain',
        'rust-toolchain.toml',
        '.ruby-version',
        '.java-version',
        '.sdkmanrc',
        '.go-version',
        'global.json',
      ];
      const found = files.find((f) => ctx.has(f));
      if (found) return { passed: true, evidence: `${found} pins the runtime.` };
      const pkg = jsonObject(safeJsonParse(ctx.read('package.json') ?? ''));
      const engines = jsonObject(pkg?.engines);
      const volta = jsonObject(pkg?.volta);
      if (typeof engines?.node === 'string' || volta?.node) {
        return { passed: true, evidence: 'package.json pins Node.js (engines.node or volta).' };
      }
      const py = `${ctx.read('pyproject.toml') ?? ''}\n${ctx.read('setup.cfg') ?? ''}`;
      if (/^\s*requires-python\s*=|^\s*python_requires\s*=|^\s*python\s*=\s*"/m.test(py)) {
        return {
          passed: true,
          evidence: 'Python version constraint declared in pyproject.toml or setup.cfg.',
        };
      }
      if (/^go\s+\d/m.test(ctx.read('go.mod') ?? ''))
        return { passed: true, evidence: 'go.mod declares the Go version.' };
      if (/^\s*rust-version\s*=/m.test(ctx.read('Cargo.toml') ?? '')) {
        return { passed: true, evidence: 'Cargo.toml declares rust-version.' };
      }
      if (/^\s*ruby\s+["']/m.test(ctx.read('Gemfile') ?? '')) {
        return { passed: true, evidence: 'Gemfile declares the Ruby version.' };
      }
      const composer = jsonObject(jsonObject(safeJsonParse(ctx.read('composer.json') ?? ''))?.require);
      if (typeof composer?.php === 'string')
        return { passed: true, evidence: 'composer.json requires a PHP version.' };
      return { passed: false, evidence: 'No runtime version pin found at the repository root.' };
    },
  },
  {
    id: 'ENV-03',
    dimension: 'env',
    title: 'Environment variables have an example file',
    points: 2,
    remediation: 'Commit a .env.example listing every variable the project reads, with placeholder values.',
    run(ctx): CheckOutcome {
      const gitignore = ctx.read('.gitignore') ?? '';
      const usesEnv =
        /^\/?\.env(\.|\*|\s*$)/m.test(gitignore) ||
        ctx.has('.env') ||
        /"dotenv"/.test(ctx.read('package.json') ?? '') ||
        /^\s*env_file\s*:/m.test(ctx.read('docker-compose.yml') ?? ctx.read('compose.yaml') ?? '');
      if (!usesEnv) return { passed: true, applicable: false, evidence: 'No .env usage detected.' };
      const example = ctx.matching(
        /(^|\/)(\.env\.(example|sample|template|dist|defaults)|(example|sample)\.env|env\.example)$/,
      );
      return example.length > 0
        ? { passed: true, evidence: `${example[0]} documents the variables.` }
        : {
            passed: false,
            evidence: '.env files are used but no .env.example (or .sample/.template) is committed.',
          };
    },
  },
  {
    id: 'ENV-04',
    dimension: 'env',
    title: 'Setup command documented and resolvable',
    points: 3,
    remediation:
      'Write the install/setup command in AGENTS.md or README.md, and make sure the script, make target or file it names exists.',
    run(ctx): CheckOutcome {
      if (!hasEcosystem(ctx))
        return { passed: true, applicable: false, evidence: 'No language manifest found.' };
      const docs = [
        'AGENTS.md',
        'CLAUDE.md',
        'README.md',
        'CONTRIBUTING.md',
        '.github/copilot-instructions.md',
      ];
      const scripts = jsonObject(jsonObject(safeJsonParse(ctx.read('package.json') ?? ''))?.scripts) ?? {};
      const makefile = ctx.read('Makefile') ?? ctx.read('makefile') ?? '';
      const justfile = ctx.read('justfile') ?? ctx.read('Justfile') ?? '';
      const generic =
        /\b(?:npm|pnpm|yarn|bun)\s+(?:install|ci|i)\b|\bpip3?\s+install\b|\buv\s+(?:sync|pip\s+install)\b|\bpoetry\s+install\b|\bbundle\s+install\b|\bcomposer\s+install\b|\bgo\s+mod\s+download\b|\bcargo\s+(?:fetch|build)\b|\bmix\s+deps\.get\b|\bdotnet\s+restore\b|\bdocker\s+compose\s+up\b|\bmake\s+(?:setup|install|bootstrap|deps)\b/;
      const unresolved: string[] = [];
      let foundIn: string | null = null;
      for (const doc of docs) {
        const content = ctx.read(doc);
        if (!content) continue;
        for (const line of content.split(/\r?\n/)) {
          if (generic.test(line) && foundIn === null) foundIn = doc;
          for (const m of line.matchAll(/\b(?:npm|pnpm|yarn|bun)\s+run\s+([\w:.-]+)/g)) {
            if (/(setup|bootstrap|install|init|dev)/.test(m[1]!) && !(m[1]! in scripts))
              unresolved.push(`${doc}: ${m[0]}`);
            else if (/(setup|bootstrap|install|init)/.test(m[1]!)) foundIn ??= doc;
          }
          for (const m of line.matchAll(/\bmake\s+([\w.-]+)/g)) {
            if (/(setup|bootstrap|install|deps|init)/.test(m[1]!)) {
              foundIn ??= doc;
              if (makefile && !new RegExp(`^${m[1]!.replace(/\./g, '\\.')}\\s*:`, 'm').test(makefile))
                unresolved.push(`${doc}: ${m[0]}`);
            }
          }
          for (const m of line.matchAll(/\bjust\s+(setup|bootstrap|install)\b/g)) {
            foundIn ??= doc;
            if (justfile && !new RegExp(`^${m[1]!}\\b`, 'm').test(justfile))
              unresolved.push(`${doc}: ${m[0]}`);
          }
          for (const m of line.matchAll(
            /(?:^|[\s`$])\.\/((?:scripts|bin|script)\/[\w./-]*(?:setup|bootstrap|install)[\w.-]*)/g,
          )) {
            foundIn ??= doc;
            if (!ctx.has(m[1]!)) unresolved.push(`${doc}: ./${m[1]}`);
          }
        }
      }
      if (foundIn === null)
        return {
          passed: false,
          evidence:
            'No install or setup command found in AGENTS.md, CLAUDE.md, README.md or CONTRIBUTING.md.',
        };
      if (unresolved.length > 0)
        return { passed: false, evidence: `Setup command does not resolve: ${unresolved[0]}.` };
      return { passed: true, evidence: `Setup command documented in ${foundIn}.` };
    },
  },
];
