import { checkIsScored } from '../score.js';
import type { Report } from '../types.js';

/** XML 1.0 forbids C0 control characters other than tab, LF and CR. */
function stripControl(value: string): string {
  return Array.from(value)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
    })
    .join('');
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
export function renderJunit(report: Report): string {
  const suites = report.dimensions.map((dim) => {
    const cases = report.checks.filter((c) => c.dimension === dim.id);
    const failures = cases.filter((c) => checkIsScored(c) && !c.passed).length;
    const skipped = cases.filter((c) => !checkIsScored(c)).length;
    const body = cases
      .map((c) => {
        const open = `    <testcase classname="${esc(`harness-score.${dim.id}`)}" name="${esc(`${c.id} ${c.title}`)}">`;
        if (!checkIsScored(c)) return `${open}\n      <skipped/>\n    </testcase>`;
        if (c.passed) return `${open}\n      <system-out>${esc(c.evidence)}</system-out>\n    </testcase>`;
        return `${open}\n      <failure message="${esc(c.evidence)}" type="${esc(c.id)}">${esc(`${c.evidence}\nFix: ${c.remediation}\n${c.docsUrl}`)}</failure>\n    </testcase>`;
      })
      .join('\n');
    return `  <testsuite name="${esc(`harness-score ${dim.title}`)}" tests="${cases.length}" failures="${failures}" errors="0" skipped="${skipped}">\n${body}\n  </testsuite>`;
  });
  const all = report.checks;
  const failures = all.filter((c) => checkIsScored(c) && !c.passed).length;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="harness-score" tests="${all.length}" failures="${failures}" errors="0">\n${suites.join('\n')}\n</testsuites>\n`;
}
