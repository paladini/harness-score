#!/usr/bin/env node
/** Copies the JSON Schemas shipped in the package into the docs site, so the $id URLs resolve. */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FROM = path.join(ROOT, 'packages', 'cli', 'schemas');
const TO = path.join(ROOT, 'docs', 'public', 'schemas');

fs.rmSync(TO, { recursive: true, force: true });
fs.cpSync(FROM, TO, { recursive: true });
console.log(`copied schemas to ${path.relative(ROOT, TO)}`);
