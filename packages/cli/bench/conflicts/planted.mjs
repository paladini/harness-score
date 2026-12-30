#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
// Planted-change recall for `--conflicts`: copy real repositories, plant one known mistake, and check that the
// run reports a NEW finding of the expected kind. Usage: node planted.mjs <dir-with-repos> [max-repos] [seed]
// Needs a built CLI (npm run build). Deterministic for a given directory and seed.
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '../../dist/cli.js');
const [dir, max = '100', seed = '1'] = process.argv.slice(2);
let s = Number(seed);
const rand = () => {
  s = (s * 1664525 + 1013904223) % 4294967296;
  return s / 4294967296;
};
const run = (root) => {
  try {
    const out = execFileSync('node', [cli, root, '--conflicts', '--json'], {
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return JSON.parse(out).conflicts.findings;
  } catch (e) {
    return JSON.parse(e.stdout?.toString() || '{"conflicts":{"findings":[]}}').conflicts.findings;
  }
};
const sig = (f) => `${f.kind}|${f.message}`;
const mutations = {
  'missing-reference': {
    needs: (r) => r.agents,
    apply: (r) =>
      appendFileSync(join(r.root, r.agents), '\nSee [the plan](docs/zz-planted-plan.md) before you start.\n'),
  },
  'missing-script': {
    needs: (r) => r.agents && r.scripts,
    apply: (r) =>
      appendFileSync(join(r.root, r.agents), '\nRun `npm run zz-planted-script` before committing.\n'),
  },
  'package-manager': {
    needs: (r) => r.agents && r.claude === null,
    apply: (r) => {
      appendFileSync(join(r.root, r.agents), '\nThis project uses pnpm.\n');
      writeFileSync(join(r.root, 'CLAUDE.md'), 'This project uses yarn for every install.\n');
    },
  },
  'runtime-version': {
    needs: (r) => r.agents && r.claude === null,
    apply: (r) => {
      appendFileSync(join(r.root, r.agents), '\nRequires Node.js 14.\n');
      writeFileSync(join(r.root, 'CLAUDE.md'), 'Requires Node.js 22.\n');
    },
  },
  'diverged-copy': {
    needs: (r) =>
      r.agents &&
      r.claude === null &&
      readFileSync(join(r.root, r.agents), 'utf8')
        .split('\n')
        .filter((l) => l.trim() && !l.startsWith('#')).length >= 12,
    apply: (r) => {
      const lines = readFileSync(join(r.root, r.agents), 'utf8').split('\n');
      const idx = lines
        .map((l, i) => (l.trim() && !l.startsWith('#') && !l.startsWith('```') ? i : -1))
        .filter((i) => i >= 0);
      lines[idx[1]] = 'Always rebase before you merge, never squash.';
      lines[idx[3]] = 'Keep every change under two hundred lines.';
      writeFileSync(join(r.root, 'CLAUDE.md'), lines.join('\n'));
    },
  },
};
const names = readdirSync(dir)
  .sort()
  .filter(() => rand() < 0.9)
  .slice(0, Number(max) * 4);
const tally = Object.fromEntries(Object.keys(mutations).map((k) => [k, { tried: 0, caught: 0, missed: [] }]));
for (const n of names) {
  const src = join(dir, n);
  const agents = ['AGENTS.md', 'CLAUDE.md'].find((f) => existsSync(join(src, f)));
  if (!agents) continue;
  for (const [kind, m] of Object.entries(mutations)) {
    if (tally[kind].tried >= Number(max)) continue;
    const root = mkdtempSync(join(tmpdir(), 'plant-'));
    try {
      cpSync(src, root, { recursive: true, filter: (p) => !p.includes('/.git/') && !p.endsWith('/.git') });
      const r = {
        root,
        agents,
        claude: agents === 'AGENTS.md' && !existsSync(join(root, 'CLAUDE.md')) ? null : 'x',
        scripts:
          existsSync(join(root, 'package.json')) &&
          /"scripts"/.test(readFileSync(join(root, 'package.json'), 'utf8')),
      };
      if (agents === 'CLAUDE.md') r.claude = 'x';
      if (!m.needs(r)) continue;
      const before = new Set(run(root).map(sig));
      m.apply(r);
      const after = run(root);
      tally[kind].tried++;
      if (after.some((f) => f.kind === kind && !before.has(sig(f)))) tally[kind].caught++;
      else tally[kind].missed.push(n);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
}
for (const [k, v] of Object.entries(tally))
  console.log(
    `${k}: ${v.caught}/${v.tried}${v.tried ? ` (${Math.round((100 * v.caught) / v.tried)}%)` : ''}${v.missed.length ? ` missed: ${v.missed.slice(0, 5).join(', ')}` : ''}`,
  );
