import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    cli: 'src/cli.ts',
    'harness/registry': 'src/harness/registry.ts',
  },
  format: ['esm'],
  target: 'es2022',
  platform: 'node',
  dts: {
    // tsup 8 injects baseUrl into its declaration build, which still uses TypeScript 6.
    compilerOptions: { ignoreDeprecations: '6.0' },
  },
  clean: true,
  sourcemap: false,
  splitting: true,
  minify: true,
  shims: false,
  skipNodeModulesBundle: true,
});
