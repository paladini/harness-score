import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
// @ts-expect-error The root Node script is tested through its exported pure helpers.
import * as matrix from '../../../scripts/tool-matrix.mjs';
import { detectHarnesses } from '../src/harness/collectors.js';
import {
  CONTEXT_ROOT_FILES,
  matchPathSpec,
  PATH_SPECS,
  TOOL_DETECTION_PATHS,
  TOOL_DISPLAY_NAMES,
  type ToolId,
} from '../src/harness/registry.js';
import { fakeContext } from './helpers.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

interface DetectedEntry {
  toolId: ToolId;
  kind: string;
  example: string;
}

describe('registry path-spec docs', () => {
  test.each(PATH_SPECS.map((spec) => [`${spec.toolId} ${spec.kind} ${spec.doc.label}`, spec] as const))(
    '%s has complete docs metadata',
    (_name, spec) => {
      expect(spec.doc.label).toMatch(/`/);
      expect(spec.doc.label).not.toContain('|');
      expect(spec.doc.source).toMatch(/^https:\/\//);
      expect(spec.doc.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    },
  );

  // One in-memory fixture per path spec: a regex regression fails here.
  test.each(PATH_SPECS.map((spec) => [`${spec.toolId} ${spec.kind} ${spec.doc.example}`, spec] as const))(
    '%s is matched by its path spec',
    (_name, spec) => {
      const ctx = fakeContext({ [spec.doc.example]: '' });
      expect(matchPathSpec(ctx, spec).map((m) => m.path)).toEqual([spec.doc.example]);
    },
  );

  // One in-memory fixture per tool: every documented example together.
  test.each(Object.keys(TOOL_DISPLAY_NAMES) as ToolId[])(
    '%s is detected from its documented examples',
    (toolId) => {
      const files = Object.fromEntries(
        PATH_SPECS.filter((spec) => spec.toolId === toolId).map((spec) => [spec.doc.example, '']),
      );
      expect(detectHarnesses(fakeContext(files))).toContain(toolId);
    },
  );
});

describe('detection-only paths in the matrix', () => {
  const detected = matrix.DETECTED as DetectedEntry[];

  test('every detected-only example is a registry detection path for that tool', () => {
    for (const entry of detected) {
      const patterns = TOOL_DETECTION_PATHS[entry.toolId] ?? [];
      expect(
        patterns.some((re) => re.test(entry.example)),
        `${entry.toolId}: ${entry.example}`,
      ).toBe(true);
    }
  });

  test('every registry detection path is shown in the matrix', () => {
    const rootGuides = new Set<string>(CONTEXT_ROOT_FILES);
    for (const [toolId, patterns] of Object.entries(TOOL_DETECTION_PATHS)) {
      for (const re of patterns ?? []) {
        if ([...rootGuides].some((file) => re.test(file))) continue; // root context guides, CTX-01
        const scored = PATH_SPECS.some((spec) => spec.toolId === toolId && re.test(spec.doc.example));
        if (scored) continue; // already shown through the tool's own path spec
        const unlisted = (matrix.UNLISTED_DETECTION as { toolId: string; example: string }[]).some(
          (e) => e.toolId === toolId && re.test(e.example),
        );
        if (unlisted) continue; // identifies the tool but has no matrix column
        expect(
          detected.some((e) => e.toolId === toolId && re.test(e.example)),
          `${toolId}: ${re}`,
        ).toBe(true);
      }
    }
  });
});

describe('pending matrix entries', () => {
  test('every PENDING path is still not scanned', () => {
    type PendingEntry = { toolId: string; kind: string; example: string; issue: number };
    for (const entry of matrix.PENDING as PendingEntry[]) {
      expect(typeof entry.example, `${entry.toolId} #${entry.issue} needs an example`).toBe('string');
      const scanned = PATH_SPECS.some(
        (spec) =>
          spec.toolId === entry.toolId && spec.kind === entry.kind && spec.pathRegex.test(entry.example),
      );
      expect(scanned, `${entry.example} is scanned now: remove it from PENDING`).toBe(false);
    }
  });
});

describe('docs/guide/multi-harness.md support matrix', () => {
  test.each(matrix.LOCALES as string[])(
    '%s table matches the registry (run `npm run docs:matrix`)',
    (locale) => {
      const page = fs.readFileSync(matrix.pagePath(REPO, locale), 'utf8');
      const table = matrix.renderToolMatrix({ specs: PATH_SPECS, displayNames: TOOL_DISPLAY_NAMES, locale });
      expect(page).toBe(matrix.replaceBlock(page, table));
    },
  );

  test('replaceBlock keeps CRLF line endings', () => {
    const page = ['# t', matrix.START, 'old', matrix.END, ''].join('\r\n');
    expect(matrix.replaceBlock(page, 'a\nb')).toBe(
      ['# t', matrix.START, 'a', 'b', matrix.END, ''].join('\r\n'),
    );
  });

  test('replaceBlock refuses a page without markers', () => {
    expect(() => matrix.replaceBlock('# no table', 'x')).toThrow(/markers/);
  });
});
