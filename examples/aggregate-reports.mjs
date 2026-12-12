#!/usr/bin/env node
// Example: summarize complete, comparable repository-only JSON reports locally.
import { readFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Usage: node examples/aggregate-reports.mjs <report.json> [report.json ...]');
  process.exit(2);
}

// Stable object keys prevent equivalent rule maps from splitting cohorts.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }
  return value;
}

const groups = new Map();
let skipped = 0;
for (const file of files) {
  let report;
  try {
    report = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    console.error(`Skipped ${file}: unreadable or invalid JSON`);
    skipped++;
    continue;
  }
  if (
    report?.tool?.name !== 'harness-score' ||
    report?.verdicts?.maturity?.status !== 'complete' ||
    report?.verdicts?.effective?.status !== 'complete' ||
    report?.truncated !== false
  ) {
    console.error(`Skipped ${file}: scan is incomplete or lacks explicit completeness verdicts`);
    skipped++;
    continue;
  }
  if (
    typeof report.tool?.version !== 'string' ||
    !report.preset ||
    !Array.isArray(report.preset.extends) ||
    typeof report.preset.rules !== 'object' ||
    report.preset.rules === null ||
    !Array.isArray(report.preset.resolved) ||
    !Array.isArray(report.checks) ||
    report.checks.length === 0 ||
    report.checks.some(
      (c) =>
        typeof c?.id !== 'string' ||
        !Number.isFinite(c.points) ||
        typeof c.passed !== 'boolean' ||
        typeof c.applicable !== 'boolean' ||
        !['error', 'warn', 'off'].includes(c.severity),
    ) ||
    new Set(report.checks.map((check) => check.id)).size !== report.checks.length
  ) {
    console.error(`Skipped ${file}: report lacks comparable model or check metadata`);
    skipped++;
    continue;
  }
  const model = {
    version: report.tool.version,
    preset: report.preset,
    catalog: report.checks
      .map(({ id, points, severity }) => ({ id, points, severity }))
      .sort((a, b) => a.id.localeCompare(b.id, 'en')),
  };
  const key = JSON.stringify(canonical(model));
  if (!groups.has(key)) groups.set(key, { model, files: [], failures: new Map() });
  const group = groups.get(key);
  group.files.push(file);
  for (const check of report.checks) {
    if (!check.passed && check.applicable && check.severity !== 'off') {
      group.failures.set(check.id, (group.failures.get(check.id) ?? 0) + 1);
    }
  }
}

let index = 0;
for (const { model, files: groupFiles, failures } of groups.values()) {
  console.log(`\nGroup ${++index}: harness-score ${model.version}; ${groupFiles.length} report(s)`);
  console.log(`Preset: ${JSON.stringify(model.preset)}`);
  for (const file of groupFiles) console.log(`  ${file}`);
  for (const [id, count] of [...failures].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
    console.log(`  ${id}: ${count}/${groupFiles.length} failed`);
  }
}
if (skipped) console.error(`Skipped ${skipped} report(s); inspect them before drawing conclusions.`);
if (groups.size === 0) process.exitCode = 1;
