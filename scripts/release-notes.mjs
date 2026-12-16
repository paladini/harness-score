#!/usr/bin/env node

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATEGORY_TITLES = new Map([
  ['Major Changes', 'Breaking changes'],
  ['Minor Changes', 'New features'],
  ['Patch Changes', 'Fixes and improvements'],
]);
// A credit sentence ends at a period followed by whitespace or the end, so
// links inside it (for example `in [#46](https://github.com/...)`) are kept.
const CREDIT_PATTERN =
  /Thanks(?:\s+also)?\s+to\s+\[@([^\]]+)\]\((https:\/\/github\.com\/[^)\s]+)\)([^\n]*?)\.(?=\s|$)/gi;
const LINK_PATTERN =
  /\[[^\]]+\]\(https:\/\/github\.com\/[^)\s]+\/(?:issues|pull|discussions)\/\d+[^)\s]*\)|https:\/\/github\.com\/[^\s)]+\/(?:issues|pull|discussions)\/\d+/g;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

export function extractReleaseSection(changelog, version) {
  const lines = changelog.replaceAll('\r\n', '\n').split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${version}`);
  if (start === -1) {
    throw new Error(`CHANGELOG.md has no section for ${version}.`);
  }

  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines
    .slice(start + 1, next === -1 ? undefined : next)
    .join('\n')
    .trim();
}

export function extractContributors(section) {
  const contributors = new Map();
  for (const match of section.matchAll(new RegExp(CREDIT_PATTERN.source, CREDIT_PATTERN.flags))) {
    contributors.set(match[1], match[2]);
  }
  return [...contributors].map(([handle, url]) => ({ handle, url }));
}

/** Split a changelog section into its top-level `- ` entries (with continuation lines). */
function splitEntries(section) {
  const entries = [];
  let current = null;
  for (const line of section.replaceAll('\r\n', '\n').split('\n')) {
    if (line.startsWith('- ')) {
      current = [line.slice(2)];
      entries.push(current);
    } else if (line.startsWith('#')) {
      current = null;
    } else if (current) {
      current.push(line);
    }
  }
  return entries.map((lines) => lines.join('\n'));
}

/**
 * A short, complete label for the change a credit belongs to: the entry's bold
 * lead (`**Title.**`) when it has one, else its whole first sentence. Never cut
 * mid-sentence, so the contributor list reads as finished text.
 */
function summarizeChange(entry) {
  const text = entry
    .replace(new RegExp(CREDIT_PATTERN.source, CREDIT_PATTERN.flags), '')
    .replace(/^[0-9a-f]{7,40}:\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const lead = text.match(/^\*\*(.+?)\*\*/)?.[1];
  if (lead) return /[.!?]$/.test(lead) ? lead : `${lead.replace(/:$/, '')}.`;
  return text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
}

/**
 * Every credit with what it was for: the reason written in the credit
 * sentence, the PR/issue links it names, and a short summary of the change it
 * is attached to. Credits outside a list entry get an empty change summary.
 */
export function extractContributions(section) {
  const contributions = [];
  const entries = splitEntries(section);
  const sources = entries.length ? entries : [section];
  for (const entry of sources) {
    const change = entries.length ? summarizeChange(entry) : '';
    for (const match of entry.matchAll(new RegExp(CREDIT_PATTERN.source, CREDIT_PATTERN.flags))) {
      const reason = match[3].trim().replace(/^for\s+/i, '');
      contributions.push({
        handle: match[1],
        url: match[2],
        reason: reason || 'helping improve Harness Score',
        links: [...reason.matchAll(LINK_PATTERN)].map((link) => link[0]),
        change,
      });
    }
  }
  return contributions;
}

function formatContribution({ reason, change }) {
  // "reporting this in #12: X" reads better as "reporting #12: X" once the change is named.
  const short = change ? reason.replace(/^(\w+) this in (?=\[#)/, '$1 ') : reason;
  return change ? `${short}: ${change}` : short;
}

function formatContributorSection(contributions) {
  const byHandle = new Map();
  for (const contribution of contributions) {
    const list = byHandle.get(contribution.handle) ?? [];
    list.push(contribution);
    byHandle.set(contribution.handle, list);
  }
  const lines = [];
  for (const [handle, list] of byHandle) {
    const person = `[@${handle}](${list[0].url})`;
    if (list.length === 1) {
      lines.push(`- ${person} for ${formatContribution(list[0])}`);
      continue;
    }
    lines.push(`- ${person} for:`);
    for (const contribution of list) lines.push(`  - ${formatContribution(contribution)}`);
  }
  return lines;
}

function formatChanges(section) {
  return section
    .replace(/^(\s*-\s+)[0-9a-f]{7,40}:\s+/gim, '$1')
    .replace(/^### (Major Changes|Minor Changes|Patch Changes)$/gm, (_, category) => {
      return `#### ${CATEGORY_TITLES.get(category)}`;
    })
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countTopLevelChanges(changes) {
  return changes.split('\n').filter((line) => line.startsWith('- ')).length;
}

export function generateReleaseNotes({ version, section, summary }) {
  if (!SEMVER_PATTERN.test(version)) {
    throw new Error(`Expected a stable X.Y.Z version, received "${version}".`);
  }

  const changes = formatChanges(section);
  const contributions = extractContributions(section);
  const changeCount = countTopLevelChanges(changes);
  const introduction =
    summary?.trim() ||
    `Harness Score v${version} includes ${changeCount} ${
      changeCount === 1 ? 'user-facing improvement' : 'user-facing improvements'
    }.`;
  const major = version.split('.')[0];
  const contributorSection = contributions.length
    ? [
        '',
        '### Contributors',
        '',
        'Thank you to everyone who helped with this release:',
        '',
        ...formatContributorSection(contributions),
      ]
    : [];

  return [
    `## Harness Score v${version}`,
    '',
    introduction,
    '',
    '### What changed',
    '',
    changes,
    '',
    '### Install or upgrade',
    '',
    '```bash',
    'npx --yes harness-score',
    '```',
    '',
    'For GitHub Actions:',
    '',
    '```yaml',
    `- uses: paladini/harness-score@v${major}`,
    '```',
    '',
    '### Published artifacts',
    '',
    `- [npm: \`harness-score@${version}\`](https://www.npmjs.com/package/harness-score/v/${version})`,
    `- [JSR: \`@paladini/harness-score@${version}\`](https://jsr.io/@paladini/harness-score@${version})`,
    `- [GitHub Action: \`paladini/harness-score@v${major}\`](https://github.com/marketplace/actions/harness-score)`,
    `- [GitHub Packages: \`@paladini/harness-score@${version}\`](https://github.com/paladini/harness-score/packages)`,
    ...contributorSection,
    '',
  ].join('\n');
}

function parseArgs(argv) {
  const options = { output: undefined, summary: undefined, version: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help') {
      options.help = true;
      continue;
    }
    if (argument === '--stdout') {
      options.stdout = true;
      continue;
    }
    if (['--output', '--summary', '--version'].includes(argument)) {
      const value = argv[index + 1];
      if (!value) throw new Error(`${argument} requires a value.`);
      options[argument.slice(2)] = value;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }
  return options;
}

function printHelp() {
  console.log(`Usage: node scripts/release-notes.mjs [options]

Options:
  --version X.Y.Z    Version to render (defaults to packages/cli/package.json)
  --summary TEXT     One-sentence release introduction
  --output PATH      Output path (defaults to .release/release-notes-vX.Y.Z.md)
  --stdout           Print the notes instead of writing a file
  --help             Show this help`);
}

export function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    printHelp();
    return;
  }

  const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'cli', 'package.json'), 'utf8'));
  const version = options.version ?? packageJson.version;
  const changelog = fs.readFileSync(path.join(ROOT, 'packages', 'cli', 'CHANGELOG.md'), 'utf8');
  const section = extractReleaseSection(changelog, version);
  const notes = generateReleaseNotes({ version, section, summary: options.summary });

  if (options.stdout) {
    process.stdout.write(notes);
    return;
  }

  const output = path.resolve(ROOT, options.output ?? path.join('.release', `release-notes-v${version}.md`));
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, notes);
  console.log(`Wrote release notes to ${path.relative(ROOT, output)}.`);
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
