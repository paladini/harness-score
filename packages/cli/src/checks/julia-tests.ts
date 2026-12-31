import type { ScanContext } from '../types.js';
import { own } from './stacks.js';

/** `Pkg.test()` runs `test/runtests.jl` next to `Project.toml`, with no configuration. */
export function juliaTestEvidence(ctx: ScanContext): string | null {
  const entry = own(ctx.matching(/(^|\/)test\/runtests\.jl$/)).find((path) => {
    const root = path.slice(0, -'test/runtests.jl'.length);
    return (ctx.has(`${root}Project.toml`) || ctx.has(`${root}REQUIRE`)) && Boolean(ctx.read(path)?.trim());
  });
  return entry ? `Julia package tests in ${entry} (Pkg.test built-in)` : null;
}
