export { ALL_CHECKS } from './checks/index.js';
export type * from './config.js';
export {
  CONFIG_FILENAME,
  DEFAULT_CONFIG,
  discoverConfig,
  loadConfigFile,
  PRESET_REGISTRY,
  parseConfigObject,
  parseScopeFlagList,
  resolveScanConfig,
  resolveSeverities,
} from './config.js';
export type * from './diff.js';
export { computeDiff } from './diff.js';
export type { ToolId } from './harness/registry.js';
export { TOOL_DISPLAY_NAMES, toolDisplayName } from './harness/registry.js';
export type * from './policy.js';
export {
  describePolicy,
  evaluatePolicy,
  loadPolicyFile,
  parsePolicyObject,
  parseWaivers,
} from './policy.js';
export type { SourcePosition } from './references/markdown.js';
export type {
  ReferenceForm,
  ReferenceReason,
  ReferenceRule,
  ReferenceState,
  ReferenceSyntax,
  ResolvedReference,
  SourceArtifactKind,
} from './references/types.js';
export { RULES } from './references/types.js';
export { renderBadge, renderBadgeSnippet } from './report/badge.js';
export { renderCard } from './report/card.js';
export { renderMarkdown } from './report/markdown.js';
export { renderTeamMarkdown, renderTeamTerminal } from './report/team.js';
export { renderTerminal } from './report/terminal.js';
export type { CreateScanOptions, ScanOverlay } from './scan.js';
export { createScanContext } from './scan.js';
export type { ReportOptions } from './score.js';
export {
  buildReport,
  buildReportFromContext,
  buildReportFromScanContext,
  DOCS_BASE_URL,
  LEVEL_NAMES,
  LEVEL_REQUIREMENTS,
  TOOL_VERSION,
} from './score.js';
export type { TeamCheckSummary, TeamPackageSummary, TeamReport, TeamRepoSummary } from './team.js';
export { buildTeamReport, discoverRepositories } from './team.js';
export type * from './types.js';
export type { VerdictScope } from './verdict.js';
export { formatIncompleteReason, reportScopeIsComplete, reportVerdict } from './verdict.js';

import { type CliConfigOverrides, resolveScanConfig } from './config.js';
import { buildReport } from './score.js';
import type { Report } from './types.js';

/** Options for resolving configuration before scanning a repository. */
export interface ScoreOptions extends CliConfigOverrides {
  /** Also check the references in operational documents (informational, never scored). */
  references?: boolean;
  /** Also compare the always-on instruction files for contradictions (informational, never scored). */
  conflicts?: boolean;
  /** Also score each workspace package (additional to the repository score, never part of it). */
  packages?: boolean;
}

/** One-call API: scan a directory and get the full report. */
export function score(root: string, options: ScoreOptions = {}): Report {
  const rootAbs = root;
  const config = resolveScanConfig(rootAbs, options);
  return buildReport(rootAbs, config, {
    references: options.references,
    conflicts: options.conflicts,
    packages: options.packages,
  });
}
export type { CheckExplanation } from './explain/index.js';
export { explainAll, findCheck } from './explain/index.js';
export type { InitDocument, ReportDiffDocument, TeamDiffDocument } from './json-documents.js';
export { renderHtml } from './report/html.js';
export type { TrendPoint } from './report/team-html.js';
export { renderTeamHtml } from './report/team-html.js';
export { SCHEMA_BASE_URL, SCHEMA_VERSION } from './schema-version.js';
export type { TeamCheckReachDelta, TeamDiff, TeamRepoChange, TeamRepoDelta } from './team-diff.js';
export { computeTeamDiff, looksLikeTeamReport } from './team-diff.js';
export type { TeamGroupSummary } from './team-groups.js';
export { groupTeamReport, readTeamsFile } from './team-groups.js';
export type { TeamSnapshot } from './team-history.js';
export { latestBefore, loadSnapshots, saveSnapshot } from './team-history.js';
