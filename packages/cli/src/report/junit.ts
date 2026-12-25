import { checkIsScored } from '../score.js';
import type { Report } from '../types.js';

/**
 * Keep only the XML 1.0 `Char` production: U+0009, U+000A, U+000D, U+0020-U+D7FF,
 * U+E000-U+FFFD and U+10000-U+10FFFF. Everything else (C0 controls, U+FFFE,
 * U+FFFF, lone surrogates) would make parsers reject the whole file.
 */
function stripControl(value: string): string {
  let out = '';
  for (const ch of value) {
    // Iterating by code point: a lone surrogate comes through as its own element.
    const code = ch.codePointAt(0) as number;
    const ok =
      code === 0x9 ||
      code === 0xa ||
      code === 0xd ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      (code >= 0x10000 && code <= 0x10ffff);
    if (ok) out += ch;
  }
  return out;
}

function esc(value: string): string {
  return stripControl(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * JUnit XML for CI test-report tabs (Jenkins, GitLab, Azure, CircleCI,
 * Bitbucket, Buildkite, ...). One suite per dimension, one testcase per check.
 * Failed scored checks are failures; off or not-applicable checks are skipped.
 */
export function junitSuites(report: Report, label = ''): string[] {
  const prefix = label === '' ? 'harness-score' : `harness-score ${label}`;
  return report.dimensions.map((dim) => {
    const cases = report.checks.filter((c) => c.dimension === dim.id);
    const failures = cases.filter((c) => checkIsScored(c) && !c.passed).length;
    const skipped = cases.filter((c) => !checkIsScored(c)).length;
    const body = cases
      .map((c) => {
        const open = `    <testcase classname="${esc(label === '' ? `harness-score.${dim.id}` : `harness-score.${label}.${dim.id}`)}" name="${esc(`${c.id} ${c.title}`)}">`;
        if (!checkIsScored(c)) return `${open}\n      <skipped/>\n    </testcase>`;
        if (c.passed) return `${open}\n      <system-out>${esc(c.evidence)}</system-out>\n    </testcase>`;
        return `${open}\n      <failure message="${esc(c.evidence)}" type="${esc(c.id)}">${esc(`${c.evidence}\nFix: ${c.remediation}\n${c.docsUrl}`)}</failure>\n    </testcase>`;
      })
      .join('\n');
    return `  <testsuite name="${esc(`${prefix} ${dim.title}`)}" tests="${cases.length}" failures="${failures}" errors="0" skipped="${skipped}">\n${body}\n  </testsuite>`;
  });
}

export function renderJunit(report: Report): string {
  const suites = junitSuites(report);
  const all = report.checks;
  const failures = all.filter((c) => checkIsScored(c) && !c.passed).length;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="harness-score" tests="${all.length}" failures="${failures}" errors="0">\n${suites.join('\n')}\n</testsuites>\n`;
}
