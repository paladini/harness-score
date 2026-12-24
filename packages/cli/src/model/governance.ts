import type { Check, ScanContext } from '../types.js';

/** Scoring model 2: Governance dimension, narrowed to what an agent reads and follows. */

const CI_FILE_RES = [
  /(^|\/)\.(github|forgejo|gitea)\/workflows\/[^/]+\.(yml|yaml)$/,
  /(^|\/)\.gitlab-ci\.yml$/,
  /(^|\/)azure-pipelines\.yml$/,
  /(^|\/)\.circleci\/config\.yml$/,
  /(^|\/)Jenkinsfile$/,
  /(^|\/)bitbucket-pipelines\.yml$/,
  /(^|\/)cloudbuild\.(yml|yaml)$/,
  /(^|\/)\.travis\.yml$/,
  /(^|\/)\.woodpecker\/[^/]+\.(yml|yaml)$/,
  /(^|\/)\.drone\.yml$/,
  /(^|\/)\.?buildkite\/pipeline\.(yml|yaml)$/,
  /(^|\/)\.pre-commit-config\.yaml$/,
  /(^|\/)\.?lefthook\.(yml|yaml|toml|json)$/,
  /(^|\/)\.husky\/[^/]+$/,
];

const SECURITY_TOOL_RE = new RegExp(
  [
    'github/codeql-action',
    'gitleaks',
    'trufflehog',
    '\\btrivy\\b',
    'aquasecurity/trivy',
    '\\bsemgrep\\b',
    'osv-scanner',
    '\\b(?:npm|pnpm|yarn|bun)\\s+audit\\b',
    '\\bpip-audit\\b',
    '\\bbandit\\b',
    '\\bcargo[\\s-]+(?:audit|deny)\\b',
    '\\bgovulncheck\\b',
    '\\bgosec\\b',
    '\\bsnyk\\b',
    '\\bgrype\\b',
    'dependency-review-action',
    'detect-secrets',
    'sonarcloud|sonar-scanner|sonarqube',
    '\\bcheckov\\b',
    '\\btfsec\\b',
    '\\bbrakeman\\b',
    'bundler-audit|bundle\\s+audit',
    'ossf/scorecard-action',
    'Security/(?:SAST|Secret-Detection|Dependency-Scanning)',
    '\\bsafety\\s+check\\b',
    'devskim|codacy|veracode|checkmarx|fossa',
  ].join('|'),
  'i',
);

function ciContents(ctx: ScanContext): Array<{ file: string; text: string }> {
  const files = [...new Set(CI_FILE_RES.flatMap((re) => ctx.matching(re)))];
  return files.map((file) => ({ file, text: ctx.read(file) ?? '' }));
}

export const governanceChecks: Check[] = [
  {
    id: 'GOV-01',
    dimension: 'governance',
    title: 'Security scan wired into CI or pre-commit',
    points: 4,
    remediation:
      'Run a security scanner (CodeQL, gitleaks, trivy, semgrep, osv-scanner, npm audit or similar) in CI or pre-commit so an agent sees its findings before review.',
    run(ctx) {
      for (const { file, text } of ciContents(ctx)) {
        const m = SECURITY_TOOL_RE.exec(text);
        if (m) return { passed: true, evidence: `${file} runs ${m[0].trim()}.` };
      }
      const dedicated = ctx.matching(
        /(^|\/)(\.gitleaks\.toml|gitleaks\.toml|\.github\/workflows\/codeql[^/]*\.ya?ml|\.snyk|\.trivyignore|osv-scanner\.toml)$/,
      );
      if (dedicated.length > 0)
        return { passed: true, evidence: `${dedicated[0]} configures a security scanner.` };
      return { passed: false, evidence: 'No security scanner found in CI, pre-commit or git hooks.' };
    },
  },
  {
    id: 'GOV-02',
    dimension: 'governance',
    title: 'Pull request template present',
    points: 2,
    remediation:
      'Add .github/pull_request_template.md so agents that open pull requests follow the checklist your reviewers expect.',
    run(ctx) {
      const found = ctx
        .matching(
          /^(\.github\/|docs\/|\.gitlab\/merge_request_templates\/)?(pull_request_template(\.md|\.txt)?|PULL_REQUEST_TEMPLATE(\.md|\.txt)?|PULL_REQUEST_TEMPLATE\/[^/]+\.md|[^/]+\.md)$/i,
        )
        .filter((f) => /pull_request_template|merge_request_templates/i.test(f));
      return found.length > 0
        ? { passed: true, evidence: `${found[0]} guides pull requests.` }
        : { passed: false, evidence: 'No pull request template found.' };
    },
  },
];
