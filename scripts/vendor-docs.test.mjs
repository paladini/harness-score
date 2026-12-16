import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');

test('the monthly vendor docs checklist covers every tool id in the registry', () => {
  const registry = read('packages/cli/src/harness/registry.ts');
  const union = registry.match(/export type ToolId =([^;]+);/);
  assert.ok(union, 'ToolId union not found in registry.ts');
  const ids = [...union[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(ids.length > 0, 'ToolId union is empty');

  const checklist = read('.github/vendor-docs-review.md');
  const missing = ids.filter((id) => !checklist.includes(`\`${id}\``));
  assert.deepEqual(
    missing,
    [],
    `Add these tool ids, with links to their official docs, to .github/vendor-docs-review.md: ${missing.join(', ')}`,
  );
});
