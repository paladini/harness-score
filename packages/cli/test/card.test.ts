import { describe, expect, test } from 'vitest';
import { renderBadgeSnippet } from '../src/report/badge.js';
import { renderCard } from '../src/report/card.js';
import type { Report } from '../src/types.js';

function makeReport(levelIndex: number): Report {
  return {
    tool: { name: 'harness-score', version: '0.3.0' },
    root: '/fake',
    truncated: false,
    level: { index: levelIndex, name: 'Guided', nextLevelGaps: [] },
    score: { earned: 54, max: 108, percent: 50 },
    dimensions: [
      { id: 'context', title: 'Context & Guides', earned: 5, max: 10, percent: 50, applicable: true },
      { id: 'hooks', title: 'Hooks & Guardrails', earned: 0, max: 0, percent: 0, applicable: false },
    ],
    checks: [],
  } as unknown as Report;
}

describe('renderCard', () => {
  test('renders level, dimensions and dark-mode styles, is deterministic', () => {
    const svg = renderCard(makeReport(2), { name: 'my-repo' });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="0 0 1200 630"');
    expect(svg).toContain('>L2<');
    expect(svg).toContain('Context &amp; Guides');
    expect(svg).toContain('>n/a<');
    expect(svg).toContain('prefers-color-scheme: dark');
    expect(svg).not.toMatch(/<script|href=|https?:\/\/(?!www\.w3\.org)/);
    expect(renderCard(makeReport(2), { name: 'my-repo' })).toBe(svg);
  });

  test('escapes the repository name', () => {
    expect(renderCard(makeReport(1), { name: '<b>"x"&' })).not.toContain('<b>');
  });

  test('long and non-Latin names stay inside the left column', () => {
    for (const name of [
      'an-extremely-long-organization/an-extremely-long-repository-name',
      '日本語のとても長いリポジトリ名前です',
      'WWWWWWWWWWWWWWWWWWWWWWWW',
    ]) {
      const svg = renderCard(makeReport(2), { name: name });
      const m = /class="t ink" style="font-size:(\d+)px">([^<]*)</.exec(svg);
      expect(m).not.toBeNull();
      const chars = [...(m?.[2] ?? '')];
      const em = chars.reduce(
        (w, c) =>
          w + ((c.codePointAt(0) ?? 0) >= 0x1100 || /[WMmw@]/.test(c) ? 1 : /[A-Z]/.test(c) ? 0.82 : 0.66),
        0,
      );
      expect(em * Number(m?.[1])).toBeLessThanOrEqual(335 + 1);
    }
  });

  test('strips control characters from the name', () => {
    // biome-ignore lint/suspicious/noControlCharactersInRegex: asserting they are removed
    expect(renderCard(makeReport(1), { name: 'a\u0001b' })).not.toMatch(/[\u0000-\u0008]/);
  });

  test('shows incomplete scans without a level', () => {
    const r = makeReport(4);
    r.verdicts = {
      maturity: { status: 'incomplete', reasons: [{ code: 'depth-limit' }] },
      effective: { status: 'incomplete', reasons: [{ code: 'depth-limit' }] },
    } as Report['verdicts'];
    const svg = renderCard(r);
    expect(svg).toContain('>?<');
    expect(svg).toContain('incomplete');
  });
});

describe('renderBadgeSnippet', () => {
  test('uses the detected slug', () => {
    const out = renderBadgeSnippet('acme/widget');
    expect(out).toContain('raw.githubusercontent.com/acme/widget/badges/harness-badge.svg');
    expect(out).toContain('badge: harness-badge.svg');
  });
  test('falls back to placeholders', () => {
    expect(renderBadgeSnippet(null)).toContain('<owner>/<repo>');
  });
});
