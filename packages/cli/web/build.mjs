// Bundles the scanner for the browser: node built-ins are replaced by an in-memory filesystem.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = process.argv[2] ?? here('../../../docs/public/try/harness-score-web.js');

const shims = {
  'node:fs': here('./vfs.ts'),
  fs: here('./vfs.ts'),
  'node:path': here('./path.ts'),
  path: here('./path.ts'),
  'node:os': here('./vfs.ts'),
  os: here('./vfs.ts'),
};

await build({
  entryPoints: [here('./github.ts')],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  inject: [here('./process-shim.ts')],
  plugins: [
    {
      name: 'node-shims',
      setup(b) {
        b.onResolve({ filter: /^(node:)?(fs|path|os)$/ }, (a) => ({ path: shims[a.path] }));
        b.onResolve({ filter: /git-index(\.js)?$/ }, () => ({ path: here('./git-index.ts') }));
      },
    },
  ],
});
console.log(`built ${out}`);
