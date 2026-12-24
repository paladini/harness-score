#!/usr/bin/env node
/**
 * Builds packages/cli/src/explain/catalog.generated.json from the English check table in
 * docs/guide/metrics-and-codes.md, so `harness-score explain` says what the documentation says.
 *
 *   node scripts/generate-check-catalog.mjs          write the file
 *   node scripts/generate-check-catalog.mjs --check  exit 1 when the file is out of date
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = path.join(ROOT, 'docs', 'guide', 'metrics-and-codes.md');
export const TARGET = path.join(ROOT, 'packages', 'cli', 'src', 'explain', 'catalog.generated.json');

/** Map each check id to the "Analyzes exactly" cell of its row, with the Markdown link column dropped. */
export function extractAnalyzes(markdown) {
  const out = {};
  for (const line of markdown.split(/\r?\n/)) {
    if (!/^\|\s*[A-Z]+-\d+\s*\|/.test(line)) continue;
    const cells = line.split(/(?<!\\)\|/).map((cell) => cell.trim());
    // cells: ['', id, points, analyzes, remediation link, '']
    out[cells[1]] = cells[3];
  }
  return out;
}

export function render(markdown) {
  return `${JSON.stringify(extractAnalyzes(markdown), null, 2)}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const next = render(fs.readFileSync(SOURCE, 'utf8'));
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : '';
    if (current !== next) {
      console.error('catalog.generated.json is out of date. Run: npm run docs:catalog');
      process.exit(1);
    }
  } else {
    fs.writeFileSync(TARGET, next, 'utf8');
    console.log(`wrote ${path.relative(ROOT, TARGET)}`);
  }
}
