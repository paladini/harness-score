import type { Check, ScanContext } from '../types.js';
import { safeJsonParse } from '../util.js';

/** Scoring model 2: SNS-06. A configured minimum coverage is read from files; coverage is never run. */

const TEST_FILE_RE =
  /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$|_test\.(go|py|rb|exs?)$|(^|\/)test_[^/]+\.py$|Tests?\.(cs|java|kt|swift)$/;
const CONFIG_RE =
  /(^|\/)(vitest|jest|vite)\.config\.[cm]?[jt]s$|(^|\/)(\.nycrc(\.json|\.ya?ml)?|nyc\.config\.[cm]?js|\.c8rc(\.json)?|c8\.config\.json|\.coveragerc|pytest\.ini|tox\.ini|setup\.cfg|pyproject\.toml|\.simplecov|codecov\.ya?ml|\.codecov\.ya?ml|tarpaulin\.toml|\.testcoverage\.ya?ml|Directory\.Build\.props|[^/]+\.csproj|pom\.xml|build\.gradle(\.kts)?)$/;
const THRESHOLD_RES: Array<[RegExp, string]> = [
  [/\bcoverageThreshold\b/, 'coverageThreshold'],
  [/\bthresholds\s*:\s*\{/, 'coverage thresholds'],
  [/--cov-fail-under|\bfail_under\b|cov-fail-under/, 'fail-under'],
  [/--check-coverage|["']?check-coverage["']?\s*[:=]\s*true/, 'check-coverage'],
  [/\bminimum_coverage\b/, 'minimum_coverage'],
  [/<Threshold>\s*\d+/, 'coverlet Threshold'],
  [/<minimum>\s*0?\.\d+/, 'jacoco minimum'],
  [/--fail-under/, 'fail-under'],
  [/^\s*target\s*:\s*\d+/m, 'codecov target'],
  [/threshold\s*:\s*\d+/, 'coverage threshold'],
];

function files(ctx: ScanContext): string[] {
  const ci = ctx.matching(
    /(^|\/)\.(github|forgejo|gitea)\/workflows\/[^/]+\.(yml|yaml)$|(^|\/)\.gitlab-ci\.yml$|(^|\/)Makefile$/,
  );
  return [...new Set([...ctx.matching(CONFIG_RE), ...ci, 'package.json'])];
}

export const coverageChecks: Check[] = [
  {
    id: 'SNS-06',
    dimension: 'sensors',
    title: 'Coverage threshold configured',
    points: 3,
    remediation:
      'Set a minimum coverage the test run enforces (jest/vitest thresholds, pytest --cov-fail-under, nyc check-coverage, codecov target) so an agent cannot delete tests unnoticed.',
    run(ctx) {
      if (!ctx.files.some((f) => TEST_FILE_RE.test(f))) {
        return { passed: true, applicable: false, evidence: 'No test files found.' };
      }
      for (const file of files(ctx)) {
        const text = ctx.read(file);
        if (!text) continue;
        if (file === 'package.json') {
          const pkg = safeJsonParse(text);
          const blob = JSON.stringify(pkg ?? {});
          if (
            /"coverageThreshold"|"check-coverage"\s*:\s*true|--check-coverage|--coverage\.thresholds|--cov-fail-under/.test(
              blob,
            )
          ) {
            return { passed: true, evidence: 'package.json configures a coverage threshold.' };
          }
          continue;
        }
        if (
          /(^|\/)pyproject\.toml$|(^|\/)setup\.cfg$|(^|\/)tox\.ini$/.test(file) &&
          !/fail_under|cov-fail-under/.test(text)
        )
          continue;
        if (/\.csproj$|Directory\.Build\.props$/.test(file) && !/coverlet/i.test(text)) continue;
        if (/pom\.xml$|build\.gradle/.test(file) && !/jacoco/i.test(text)) continue;
        if (/(^|\/)codecov\.ya?ml$|(^|\/)\.codecov\.ya?ml$/.test(file) && !/^\s*target\s*:\s*\d+/m.test(text))
          continue;
        if (
          /\.github\/workflows|\.gitlab-ci|Makefile/.test(file) &&
          !/--cov-fail-under|--fail-under|check-coverage|go-test-coverage|coverageThreshold/.test(text)
        )
          continue;
        for (const [re, label] of THRESHOLD_RES) {
          if (re.test(text))
            return { passed: true, evidence: `${file} sets a coverage threshold (${label}).` };
        }
      }
      return { passed: false, evidence: 'Tests exist but no minimum coverage is configured.' };
    },
  },
];
