import * as path from 'node:path';
import type { ScanContext } from '../types.js';
import { compareLexically } from '../util.js';
import { pluginLayoutAtScanRoot, pluginLayoutToolId, pluginPhysicalToCanonical } from './plugins.js';

/** Stable tool identifiers surfaced in scan reports. */
export type ToolId =
  | 'cursor'
  | 'windsurf'
  | 'cline'
  | 'continue'
  | 'copilot'
  | 'claude-code'
  | 'devin'
  | 'codex'
  | 'opencode'
  | 'antigravity'
  | 'gemini-cli'
  | 'zed'
  | 'kiro'
  | 'grok-build'
  | 'junie'
  | 'kilo'
  | 'commandcode';

export type HarnessKind = 'rules' | 'skills' | 'commands' | 'subagents' | 'hooks' | 'mcp';

/** Human-readable tool names for report renderers. */
export const TOOL_DISPLAY_NAMES: Record<ToolId, string> = {
  cursor: 'Cursor / Grok Build',
  windsurf: 'Windsurf (legacy)',
  cline: 'Cline',
  continue: 'Continue',
  copilot: 'GitHub Copilot',
  'claude-code': 'Claude Code',
  devin: 'Devin Local',
  codex: 'Codex',
  opencode: 'OpenCode',
  antigravity: 'Antigravity',
  'gemini-cli': 'Gemini CLI',
  zed: 'Zed',
  kiro: 'Kiro',
  'grok-build': 'Grok Build (.grok/)',
  junie: 'JetBrains Junie',
  kilo: 'Kilo Code',
  commandcode: 'Command Code',
};

/** Display name for a detected tool id; unknown ids pass through as-is. */
export function toolDisplayName(id: string): string {
  return TOOL_DISPLAY_NAMES[id as ToolId] ?? id;
}

/**
 * Documentation for one path spec. `npm run docs:matrix` renders these into
 * the support matrix in docs/guide/multi-harness.md (all locales), and the
 * tests check that `pathRegex` matches `example`.
 */
export interface PathSpecDoc {
  /** Markdown shown in the matrix cell, e.g. "`.cursor/rules/*.mdc`". No `|`. */
  label: string;
  /** A concrete repository path the regex must match. */
  example: string;
  /** Official vendor page the path was checked against. */
  source: string;
  /** ISO date (YYYY-MM-DD) of the last check against `source`. */
  verifiedOn: string;
  /** Qualifier rendered next to the label in each locale. */
  note?: 'nested' | 'legacy' | 'undocumented';
}

export interface PathSpec {
  toolId: ToolId;
  kind: HarnessKind;
  /** Regex tested against ScanContext file paths (POSIX). */
  pathRegex: RegExp;
  /** Tool-native directory that may itself be used as the scan root. */
  nativeRoot?: string;
  doc: PathSpecDoc;
}

export interface PathSpecMatch {
  /** Physical path relative to ScanContext.root. */
  path: string;
  /** Canonical repository-relative shape used by PATH_SPECS. */
  canonicalPath: string;
  /** Number of path segments before the native tool directory. */
  nativeDepth: number;
}

function nativeDepth(canonicalPath: string, nativeRoot?: string): number {
  if (!nativeRoot) return 0;
  const segments = canonicalPath.split('/');
  const index = segments.indexOf(nativeRoot);
  return index === -1 ? 0 : index;
}

/** Match a path spec without changing the public root-relative ScanContext contract. */
export function matchPathSpec(ctx: ScanContext, spec: PathSpec): PathSpecMatch[] {
  const matches = new Map<string, PathSpecMatch>();
  for (const file of ctx.matching(spec.pathRegex)) {
    matches.set(file, {
      path: file,
      canonicalPath: file,
      nativeDepth: nativeDepth(file, spec.nativeRoot),
    });
  }

  if (spec.nativeRoot && path.basename(ctx.root) === spec.nativeRoot) {
    for (const file of ctx.files) {
      const canonicalPath = `${spec.nativeRoot}/${file}`;
      if (!spec.pathRegex.test(canonicalPath)) continue;
      matches.set(file, { path: file, canonicalPath, nativeDepth: 0 });
    }
  }

  const pluginLayout = pluginLayoutAtScanRoot(ctx);
  if (pluginLayout && spec.toolId === pluginLayoutToolId(pluginLayout)) {
    const hasSkillsDir = ctx.files.some((file) => file === 'skills' || file.startsWith('skills/'));
    for (const file of ctx.files) {
      const canonicalPath = pluginPhysicalToCanonical(file, pluginLayout, hasSkillsDir);
      if (!canonicalPath || !spec.pathRegex.test(canonicalPath)) continue;
      matches.set(file, { path: file, canonicalPath, nativeDepth: 0 });
    }
  }

  return [...matches.values()].sort((a, b) => compareLexically(a.path, b.path));
}

/** Project guide paths checked by CTX-01/02. Order is preference for evidence only. */
export const CONTEXT_ROOT_FILES = [
  'AGENTS.md',
  'AGENT.md',
  'AGENTS.local.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.claude/CLAUDE.md',
  '.claude/AGENTS.md',
  // JetBrains Junie's legacy .junie/guidelines.md. Its main .junie/AGENTS.md is not
  // a guide here: it counts as a nested AGENTS.md rule, as before Junie was a tool,
  // so making it a guide too would score the same file twice.
  '.junie/guidelines.md',
  // Command Code's documented alternative to a root AGENTS.md.
  '.commandcode/AGENTS.md',
] as const;

/**
 * Project guides kept inside a tool folder (Claude Code session-start
 * instructions) — context guides for CTX-01/02, never CTX-03..06 rule
 * artifacts. JetBrains Junie's `.junie/AGENTS.md` is deliberately not a guide:
 * it counted as a nested AGENTS.md rule before Junie was a tool, and dropping
 * it from the rules would lower existing scores.
 */
export const CLAUDE_PROJECT_GUIDE_PATHS = new Set<string>([
  '.claude/CLAUDE.md',
  '.claude/AGENTS.md',
  '.commandcode/AGENTS.md',
]);

/** Date of the last vendor-docs audit (see the tool-support audit, Dec 2026). */
const VERIFIED = '2026-12-16';

/** Official vendor documentation per topic, shared by the path specs below. */
const DOCS = {
  agentsMd: 'https://agents.md',
  antigravityHooks: 'https://antigravity.google/docs/hooks',
  antigravityMcp: 'https://antigravity.google/docs/mcp',
  antigravityRules: 'https://antigravity.google/docs/rules',
  claudeDirectory: 'https://code.claude.com/docs/en/claude-directory',
  commandCode: 'https://commandcode.ai/docs',
  claudeSettings: 'https://code.claude.com/docs/en/settings',
  clineOverview: 'https://docs.cline.bot/customization/overview',
  clineRules: 'https://docs.cline.bot/customization/cline-rules',
  codexConfig: 'https://learn.chatgpt.com/docs/config-file/config-advanced',
  codexRules: 'https://learn.chatgpt.com/docs/agent-configuration/rules',
  codexSubagents: 'https://learn.chatgpt.com/docs/agent-configuration/subagents',
  codexHooks: 'https://learn.chatgpt.com/docs/hooks',
  codexSkills: 'https://learn.chatgpt.com/docs/build-skills',
  geminiCommands: 'https://geminicli.com/docs/cli/custom-commands/',
  geminiContext: 'https://geminicli.com/docs/cli/gemini-md',
  geminiHooks: 'https://geminicli.com/docs/hooks/reference',
  geminiMcp: 'https://geminicli.com/docs/tools/mcp-server',
  geminiSkills: 'https://geminicli.com/docs/cli/skills/',
  geminiSubagents: 'https://geminicli.com/docs/core/subagents',
  continueReference: 'https://docs.continue.dev/reference',
  continueRules: 'https://docs.continue.dev/customize/rules',
  copilot: 'https://docs.github.com/en/copilot/reference/customization-cheat-sheet',
  cursorCustomize: 'https://cursor.com/docs/customize-cursor',
  cursorHooks: 'https://cursor.com/docs/agent/hooks',
  cursorMcp: 'https://cursor.com/docs/cli/mcp',
  cursorRules: 'https://cursor.com/docs/rules',
  cursorSkills: 'https://cursor.com/docs/skills',
  cursorSubagents: 'https://cursor.com/docs/subagents',
  devin: 'https://docs.devin.ai/desktop/devin-local/customizations',
  grokRules: 'https://docs.grok.com/build/features/project-rules',
  grokSettings: 'https://docs.grok.com/build/settings/reference',
  grokSkills: 'https://docs.grok.com/build/features/skills-plugins-marketplaces',
  kiroAgents: 'https://kiro.dev/docs/custom-agents/',
  kiroConfig: 'https://kiro.dev/docs/configuration/',
  kiroHooks: 'https://kiro.dev/docs/hooks/',
  kiroSkills: 'https://kiro.dev/docs/skills/',
  kiroSteering: 'https://kiro.dev/docs/steering/',
  kiroWorkflows: 'https://kiro.dev/docs/workflows/',
  kiloAgents: 'https://kilo.ai/docs/customize/custom-subagents',
  kiloCommands: 'https://kilo.ai/docs/customize/workflows',
  kiloMcp: 'https://kilo.ai/docs/automate/mcp/using-in-kilo-code',
  kiloRules: 'https://kilo.ai/docs/customize/custom-rules',
  kiloSkills: 'https://kilo.ai/docs/customize/skills',
  junieCommands: 'https://junie.jetbrains.com/docs/custom-slash-commands.html',
  junieGuidelines: 'https://junie.jetbrains.com/docs/guidelines-and-memory.html',
  junieMcp: 'https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html',
  junieSkills: 'https://junie.jetbrains.com/docs/agent-skills.html',
  junieSubagents: 'https://junie.jetbrains.com/docs/junie-cli-subagents.html',
  opencodeAgents: 'https://opencode.ai/docs/agents/',
  opencodeCommands: 'https://opencode.ai/docs/commands',
  opencodeMcp: 'https://opencode.ai/docs/mcp-servers',
  windsurfRules: 'https://docs.windsurf.com/windsurf/cascade/memories',
  windsurfWorkflows: 'https://docs.windsurf.com/windsurf/cascade/workflows',
  zed: 'https://zed.dev/docs/ai/instructions',
} as const;
/** Cline hook events documented at docs.cline.bot (hooks) on 2026-12-16. */
export const CLINE_HOOK_EVENTS = [
  'TaskStart',
  'TaskResume',
  'TaskCancel',
  'TaskComplete',
  'PreToolUse',
  'PostToolUse',
  'UserPromptSubmit',
  'PreCompact',
] as const;

function clineHookFile(root: RegExp): RegExp {
  return new RegExp(`(^|/)${root.source}/hooks/(?:${CLINE_HOOK_EVENTS.join('|')})(?:\\.ps1)?$`);
}

export const PATH_SPECS: PathSpec[] = [
  // Rules
  {
    toolId: 'cursor',
    kind: 'rules',
    pathRegex: /(^|\/)\.cursor\/rules\/.+\.mdc$/,
    nativeRoot: '.cursor',
    doc: {
      label: '`.cursor/rules/**/*.mdc`',
      example: '.cursor/rules/style.mdc',
      source: DOCS.cursorRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'windsurf',
    kind: 'rules',
    pathRegex: /(^|\/)\.windsurf\/rules\/[^/]+\.md$/,
    nativeRoot: '.windsurf',
    doc: {
      label: '`.windsurf/rules/*.md`',
      example: '.windsurf/rules/style.md',
      source: DOCS.windsurfRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'cline',
    kind: 'rules',
    pathRegex: /(^|\/)\.clinerules\/[^/]+\.md$/,
    nativeRoot: '.clinerules',
    doc: {
      label: '`.clinerules/*.md`',
      example: '.clinerules/style.md',
      source: DOCS.clineRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'cline',
    kind: 'rules',
    pathRegex: /(^|\/)\.clinerules$/,
    doc: {
      label: '`.clinerules`',
      example: '.clinerules',
      source: DOCS.clineRules,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'cline',
    kind: 'rules',
    pathRegex: /(^|\/)\.cline\/rules\/[^/]+\.md$/,
    nativeRoot: '.cline',
    doc: {
      label: '`.cline/rules/*.md`',
      example: '.cline/rules/style.md',
      source: DOCS.clineRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'continue',
    kind: 'rules',
    pathRegex: /(^|\/)\.continue\/rules\/[^/]+\.md$/,
    nativeRoot: '.continue',
    doc: {
      label: '`.continue/rules/*.md`',
      example: '.continue/rules/style.md',
      source: DOCS.continueRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'copilot',
    kind: 'rules',
    pathRegex: /(^|\/)\.github\/instructions\/[^/]+\.instructions\.md$/,
    nativeRoot: '.github',
    doc: {
      label: '`.github/instructions/*.instructions.md`',
      example: '.github/instructions/api.instructions.md',
      source: DOCS.copilot,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'copilot',
    kind: 'rules',
    pathRegex: /(^|\/)\.github\/copilot-instructions\.md$/,
    nativeRoot: '.github',
    doc: {
      label: '`.github/copilot-instructions.md`',
      example: '.github/copilot-instructions.md',
      source: DOCS.copilot,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'zed',
    kind: 'rules',
    pathRegex: /(^|\/)\.rules$/,
    doc: { label: '`.rules`', example: '.rules', source: DOCS.zed, verifiedOn: VERIFIED, note: 'legacy' },
  },
  {
    toolId: 'windsurf',
    kind: 'rules',
    pathRegex: /(^|\/)(?:\.windsurfrules|\.windsurf\/global_rules\.md)$/,
    doc: {
      label: '`.windsurfrules`, `.windsurf/global_rules.md`',
      example: '.windsurfrules',
      source: DOCS.windsurfRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'devin',
    kind: 'rules',
    pathRegex: /(^|\/)\.devin\/(?:rules\/[^/]+\.md|global_rules\.md)$/,
    nativeRoot: '.devin',
    doc: {
      label: '`.devin/rules/*.md`, `.devin/global_rules.md`',
      example: '.devin/rules/style.md',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'antigravity',
    kind: 'rules',
    pathRegex: /(^|\/)\.agents\/rules\/[^/]+$/,
    nativeRoot: '.agents',
    doc: {
      label: '`.agents/rules/*`',
      example: '.agents/rules/style.md',
      source: DOCS.antigravityRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'antigravity',
    kind: 'rules',
    pathRegex: /(^|\/)\.agent\/rules\/[^/]+$/,
    nativeRoot: '.agent',
    doc: {
      label: '`.agent/rules/*`',
      example: '.agent/rules/style.md',
      source: DOCS.antigravityRules,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'antigravity',
    kind: 'rules',
    pathRegex: /(^|\/)\.gemini\/rules\/[^/]+$/,
    nativeRoot: '.gemini',
    doc: {
      label: '`.gemini/rules/*`',
      example: '.gemini/rules/style.md',
      source: DOCS.antigravityRules,
      verifiedOn: VERIFIED,
      note: 'undocumented',
    },
  },
  {
    toolId: 'claude-code',
    kind: 'rules',
    pathRegex: /(^|\/)\.claude\/rules\/.+\.md$/,
    nativeRoot: '.claude',
    doc: {
      label: '`.claude/rules/**/*.md`',
      example: '.claude/rules/api/style.md',
      source: DOCS.claudeDirectory,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kiro',
    kind: 'rules',
    pathRegex: /(^|\/)\.kiro\/steering\/[^/]+\.md$/,
    nativeRoot: '.kiro',
    doc: {
      label: '`.kiro/steering/*.md`',
      example: '.kiro/steering/style.md',
      source: DOCS.kiroSteering,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'grok-build',
    kind: 'rules',
    pathRegex: /(^|\/)\.grok\/rules\/[^/]+\.md$/,
    nativeRoot: '.grok',
    doc: {
      label: '`.grok/rules/*.md`',
      example: '.grok/rules/style.md',
      source: DOCS.grokRules,
      verifiedOn: VERIFIED,
    },
  },
  // Nested context files (root ones are CTX-01's job) — directory-scoped
  // guidance loaded automatically by Codex/Cursor (AGENTS.md), Claude Code
  // (CLAUDE.md), and Gemini CLI (GEMINI.md).
  {
    toolId: 'commandcode',
    kind: 'rules',
    pathRegex: /(^|\/)\.commandcode\/AGENTS\.md$/,
    doc: {
      label: '`.commandcode/AGENTS.md`',
      example: '.commandcode/AGENTS.md',
      source: DOCS.commandCode,
      verifiedOn: VERIFIED,
      note: 'nested',
    },
  },
  {
    toolId: 'codex',
    kind: 'rules',
    pathRegex: /^(?!.*(?:^|\/)\.commandcode\/AGENTS\.md$).+\/AGENTS\.md$/,
    doc: {
      label: '`AGENTS.md`',
      example: 'src/AGENTS.md',
      source: DOCS.agentsMd,
      verifiedOn: VERIFIED,
      note: 'nested',
    },
  },
  {
    toolId: 'devin',
    kind: 'rules',
    pathRegex: /^(?!.*(?:^|\/)\.commandcode\/AGENTS\.md$).+\/(?:AGENT|AGENTS|AGENTS\.local)\.md$/,
    doc: {
      label: '`AGENT.md`, `AGENTS.md`, `AGENTS.local.md`',
      example: 'src/AGENT.md',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
      note: 'nested',
    },
  },
  {
    toolId: 'claude-code',
    kind: 'rules',
    pathRegex: /.\/CLAUDE\.md$/,
    doc: {
      label: '`CLAUDE.md`',
      example: 'src/CLAUDE.md',
      source: DOCS.claudeDirectory,
      verifiedOn: VERIFIED,
      note: 'nested',
    },
  },
  {
    toolId: 'gemini-cli',
    kind: 'rules',
    pathRegex: /.\/GEMINI\.md$/,
    doc: {
      label: '`GEMINI.md`',
      example: 'src/GEMINI.md',
      source: DOCS.geminiContext,
      verifiedOn: VERIFIED,
      note: 'nested',
    },
  },

  // Skills
  {
    toolId: 'cursor',
    kind: 'skills',
    pathRegex: /(^|\/)\.cursor\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.cursor',
    doc: {
      label: '`.cursor/skills/*/SKILL.md`',
      example: '.cursor/skills/deploy/SKILL.md',
      source: DOCS.cursorSkills,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'claude-code',
    kind: 'skills',
    pathRegex: /(^|\/)\.claude\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.claude',
    doc: {
      label: '`.claude/skills/*/SKILL.md`',
      example: '.claude/skills/deploy/SKILL.md',
      source: DOCS.claudeDirectory,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'commandcode',
    kind: 'skills',
    pathRegex: /(^|\/)\.commandcode\/skills\/.+\/SKILL\.md$/,
    nativeRoot: '.commandcode',
    doc: {
      label: '`.commandcode/skills/**/SKILL.md`',
      example: '.commandcode/skills/deploy/SKILL.md',
      source: DOCS.commandCode,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'devin',
    kind: 'skills',
    pathRegex: /(^|\/)\.devin\/skills\/.+\/SKILL\.md$/,
    nativeRoot: '.devin',
    doc: {
      label: '`.devin/skills/**/SKILL.md`',
      example: '.devin/skills/deploy/SKILL.md',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'codex',
    kind: 'skills',
    pathRegex: /(^|\/)\.agents\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.agents',
    doc: {
      label: '`.agents/skills/*/SKILL.md`',
      example: '.agents/skills/deploy/SKILL.md',
      source: DOCS.codexSkills,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'antigravity',
    kind: 'skills',
    pathRegex: /(^|\/)\.agents\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.agents',
    doc: {
      label: '`.agents/skills/*/SKILL.md`',
      example: '.agents/skills/deploy/SKILL.md',
      source: DOCS.antigravityRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    // Devin Local still reads the legacy Windsurf skills location.
    toolId: 'devin',
    kind: 'skills',
    pathRegex: /(^|\/)\.windsurf\/skills\/.+\/SKILL\.md$/,
    nativeRoot: '.windsurf',
    doc: {
      label: '`.windsurf/skills/**/SKILL.md`',
      example: '.windsurf/skills/deploy/SKILL.md',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'copilot',
    kind: 'skills',
    pathRegex: /(^|\/)\.github\/skills\/.+\/SKILL\.md$/,
    nativeRoot: '.github',
    doc: {
      label: '`.github/skills/**/SKILL.md`',
      example: '.github/skills/deploy/SKILL.md',
      source: DOCS.copilot,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'copilot',
    kind: 'skills',
    pathRegex: /(^|\/)\.agents\/skills\/.+\/SKILL\.md$/,
    nativeRoot: '.agents',
    doc: {
      label: '`.agents/skills/**/SKILL.md`',
      example: '.agents/skills/deploy/SKILL.md',
      source: DOCS.copilot,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'cline',
    kind: 'skills',
    pathRegex: /(^|\/)\.cline\/skills\/.+\/SKILL\.md$/,
    nativeRoot: '.cline',
    doc: {
      label: '`.cline/skills/**/SKILL.md`',
      example: '.cline/skills/deploy/SKILL.md',
      source: DOCS.clineOverview,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'cline',
    kind: 'skills',
    pathRegex: /(^|\/)\.clinerules\/skills\/.+\/SKILL\.md$/,
    nativeRoot: '.clinerules',
    doc: {
      label: '`.clinerules/skills/**/SKILL.md`',
      example: '.clinerules/skills/deploy/SKILL.md',
      source: DOCS.clineOverview,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kiro',
    kind: 'skills',
    pathRegex: /(^|\/)\.kiro\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.kiro',
    doc: {
      label: '`.kiro/skills/*/SKILL.md`',
      example: '.kiro/skills/deploy/SKILL.md',
      source: DOCS.kiroSkills,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'grok-build',
    kind: 'skills',
    pathRegex: /(^|\/)\.grok\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.grok',
    doc: {
      label: '`.grok/skills/*/SKILL.md`',
      example: '.grok/skills/deploy/SKILL.md',
      source: DOCS.grokSkills,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'opencode',
    kind: 'skills',
    pathRegex: /(^|\/)\.opencode\/skills\/(?:[^/]+\.md|.+\/SKILL\.md)$/,
    nativeRoot: '.opencode',
    doc: {
      label: '`.opencode/skills/*.md`, `.opencode/skills/**/SKILL.md`',
      example: '.opencode/skills/deploy/SKILL.md',
      source: DOCS.opencodeCommands,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'gemini-cli',
    kind: 'skills',
    pathRegex: /(^|\/)\.gemini\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.gemini',
    doc: {
      label: '`.gemini/skills/*/SKILL.md`',
      example: '.gemini/skills/deploy/SKILL.md',
      source: DOCS.geminiSkills,
      verifiedOn: VERIFIED,
    },
  },

  // Commands / workflows
  {
    toolId: 'cursor',
    kind: 'commands',
    pathRegex: /(^|\/)\.cursor\/commands\/[^/]+\.md$/,
    nativeRoot: '.cursor',
    doc: {
      label: '`.cursor/commands/*.md`',
      example: '.cursor/commands/review.md',
      source: DOCS.cursorCustomize,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'claude-code',
    kind: 'commands',
    pathRegex: /(^|\/)\.claude\/commands\/[^/]+\.md$/,
    nativeRoot: '.claude',
    doc: {
      label: '`.claude/commands/*.md`',
      example: '.claude/commands/review.md',
      source: DOCS.claudeDirectory,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'commandcode',
    kind: 'commands',
    pathRegex: /(^|\/)\.commandcode\/commands\/.+\.md$/,
    nativeRoot: '.commandcode',
    doc: {
      label: '`.commandcode/commands/**/*.md`',
      example: '.commandcode/commands/review.md',
      source: DOCS.commandCode,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'windsurf',
    kind: 'commands',
    pathRegex: /(^|\/)\.windsurf\/workflows\/[^/]+\.md$/,
    nativeRoot: '.windsurf',
    doc: {
      label: '`.windsurf/workflows/*.md`',
      example: '.windsurf/workflows/review.md',
      source: DOCS.windsurfWorkflows,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'continue',
    kind: 'commands',
    pathRegex: /(^|\/)\.continue\/prompts\/[^/]+$/,
    nativeRoot: '.continue',
    doc: {
      label: '`.continue/prompts/*`',
      example: '.continue/prompts/review.prompt',
      source: DOCS.continueReference,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'copilot',
    kind: 'commands',
    pathRegex: /(^|\/)\.github\/prompts\/[^/]+\.prompt\.md$/,
    nativeRoot: '.github',
    doc: {
      label: '`.github/prompts/*.prompt.md`',
      example: '.github/prompts/review.prompt.md',
      source: DOCS.copilot,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'opencode',
    kind: 'commands',
    pathRegex: /(^|\/)\.opencode\/commands\/.+\.md$/,
    nativeRoot: '.opencode',
    doc: {
      label: '`.opencode/commands/**/*.md`',
      example: '.opencode/commands/review.md',
      source: DOCS.opencodeCommands,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'devin',
    kind: 'commands',
    pathRegex: /(^|\/)\.devin\/workflows\/[^/]+\.md$/,
    nativeRoot: '.devin',
    doc: {
      label: '`.devin/workflows/*.md`',
      example: '.devin/workflows/review.md',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'cline',
    kind: 'commands',
    pathRegex: /(^|\/)\.cline\/workflows\/[^/]+\.md$/,
    nativeRoot: '.cline',
    doc: {
      label: '`.cline/workflows/*.md`',
      example: '.cline/workflows/release.md',
      source: DOCS.clineOverview,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'cline',
    kind: 'commands',
    pathRegex: /(^|\/)\.clinerules\/workflows\/[^/]+\.md$/,
    nativeRoot: '.clinerules',
    doc: {
      label: '`.clinerules/workflows/*.md`',
      example: '.clinerules/workflows/release.md',
      source: DOCS.clineOverview,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'zed',
    kind: 'commands',
    pathRegex: /(^|\/)\.zed\/commands\/[^/]+\.md$/,
    nativeRoot: '.zed',
    doc: {
      label: '`.zed/commands/*.md`',
      example: '.zed/commands/review.md',
      source: DOCS.zed,
      verifiedOn: VERIFIED,
      note: 'undocumented',
    },
  },
  {
    toolId: 'antigravity',
    kind: 'commands',
    pathRegex: /(^|\/)\.agents\/workflows\/[^/]+$/,
    nativeRoot: '.agents',
    doc: {
      label: '`.agents/workflows/*`',
      example: '.agents/workflows/review.md',
      source: DOCS.antigravityRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'antigravity',
    kind: 'commands',
    pathRegex: /(^|\/)\.agent\/workflows\/[^/]+$/,
    nativeRoot: '.agent',
    doc: {
      label: '`.agent/workflows/*`',
      example: '.agent/workflows/review.md',
      source: DOCS.antigravityRules,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'gemini-cli',
    kind: 'commands',
    pathRegex: /(^|\/)\.gemini\/commands\/.+\.toml$/,
    nativeRoot: '.gemini',
    doc: {
      label: '`.gemini/commands/**/*.toml`',
      example: '.gemini/commands/git/commit.toml',
      source: DOCS.geminiCommands,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kiro',
    kind: 'commands',
    pathRegex: /(^|\/)\.kiro\/workflows\/[^/]+\.(?:json|ya?ml)$/,
    nativeRoot: '.kiro',
    doc: {
      label: '`.kiro/workflows/*.{json,yaml}`',
      example: '.kiro/workflows/release.json',
      source: DOCS.kiroWorkflows,
      verifiedOn: VERIFIED,
    },
  },

  // Subagents
  {
    toolId: 'cursor',
    kind: 'subagents',
    pathRegex: /(^|\/)\.cursor\/agents\/[^/]+\.md$/,
    nativeRoot: '.cursor',
    doc: {
      label: '`.cursor/agents/*.md`',
      example: '.cursor/agents/reviewer.md',
      source: DOCS.cursorSubagents,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'claude-code',
    kind: 'subagents',
    pathRegex: /(^|\/)\.claude\/agents\/[^/]+\.md$/,
    nativeRoot: '.claude',
    doc: {
      label: '`.claude/agents/*.md`',
      example: '.claude/agents/reviewer.md',
      source: DOCS.claudeDirectory,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'commandcode',
    kind: 'subagents',
    pathRegex: /(^|\/)\.commandcode\/agents\/[^/]+\.md$/,
    nativeRoot: '.commandcode',
    doc: {
      label: '`.commandcode/agents/*.md`',
      example: '.commandcode/agents/reviewer.md',
      source: DOCS.commandCode,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'opencode',
    kind: 'subagents',
    pathRegex: /(^|\/)\.opencode\/agents\/.+\.md$/,
    nativeRoot: '.opencode',
    doc: {
      label: '`.opencode/agents/**/*.md`',
      example: '.opencode/agents/reviewer.md',
      source: DOCS.opencodeAgents,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'devin',
    kind: 'subagents',
    pathRegex: /(^|\/)\.devin\/agents\/(?:[^/]+\.md|[^/]+\/AGENT\.md)$/,
    nativeRoot: '.devin',
    doc: {
      label: '`.devin/agents/*.md`, `.devin/agents/*/AGENT.md`',
      example: '.devin/agents/reviewer.md',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
    },
  },
  {
    // Standalone TOML custom agents (name, description, developer_instructions).
    toolId: 'codex',
    kind: 'subagents',
    pathRegex: /(^|\/)\.codex\/agents\/[^/]+\.toml$/,
    nativeRoot: '.codex',
    doc: {
      label: '`.codex/agents/*.toml`',
      example: '.codex/agents/reviewer.toml',
      source: DOCS.codexSubagents,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'gemini-cli',
    kind: 'subagents',
    pathRegex: /(^|\/)\.gemini\/agents\/[^/]+\.md$/,
    nativeRoot: '.gemini',
    doc: {
      label: '`.gemini/agents/*.md`',
      example: '.gemini/agents/reviewer.md',
      source: DOCS.geminiSubagents,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kiro',
    kind: 'subagents',
    pathRegex: /(^|\/)\.kiro\/agents\/.+\.(?:md|json)$/,
    nativeRoot: '.kiro',
    doc: {
      label: '`.kiro/agents/**/*.{md,json}`',
      example: '.kiro/agents/reviewer.md',
      source: DOCS.kiroAgents,
      verifiedOn: VERIFIED,
    },
  },

  // JetBrains Junie (.junie/guidelines.md is a context guide, see CONTEXT_ROOT_FILES; .junie/AGENTS.md is a nested AGENTS.md rule)
  {
    toolId: 'junie',
    kind: 'rules',
    pathRegex: /(^|\/)\.junie\/rules\/[^/]+\.md$/,
    nativeRoot: '.junie',
    doc: {
      label: '`.junie/rules/*.md`',
      example: '.junie/rules/style.md',
      source: DOCS.junieGuidelines,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'junie',
    kind: 'rules',
    pathRegex: /(^|\/)\.junie\/guidelines\/.+\.md$/,
    nativeRoot: '.junie',
    doc: {
      label: '`.junie/guidelines/**/*.md`',
      example: '.junie/guidelines/style.md',
      source: DOCS.junieGuidelines,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'junie',
    kind: 'skills',
    pathRegex: /(^|\/)\.junie\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.junie',
    doc: {
      label: '`.junie/skills/*/SKILL.md`',
      example: '.junie/skills/deploy/SKILL.md',
      source: DOCS.junieSkills,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'junie',
    kind: 'commands',
    pathRegex: /(^|\/)\.junie\/commands\/(?:[^/]+\/)?[^/]+\.md$/,
    nativeRoot: '.junie',
    doc: {
      label: '`.junie/commands/*.md`',
      example: '.junie/commands/review.md',
      source: DOCS.junieCommands,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'junie',
    kind: 'subagents',
    pathRegex: /(^|\/)\.junie\/agents\/(?!skills\/)(?:[^/]+\/)?[^/]+\.md$/,
    nativeRoot: '.junie',
    doc: {
      label: '`.junie/agents/*.md`',
      example: '.junie/agents/reviewer.md',
      source: DOCS.junieSubagents,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'junie',
    kind: 'mcp',
    pathRegex: /(^|\/)\.junie\/mcp\/mcp\.json$/,
    nativeRoot: '.junie',
    doc: {
      label: '`.junie/mcp/mcp.json`',
      example: '.junie/mcp/mcp.json',
      source: DOCS.junieMcp,
      verifiedOn: VERIFIED,
    },
  },

  // Kilo Code (supported in place of the discontinued Roo Code; .kilocode/ is its legacy layout)
  {
    toolId: 'kilo',
    kind: 'rules',
    pathRegex: /(^|\/)\.kilo\/rules\/[^/]+\.md$/,
    nativeRoot: '.kilo',
    doc: {
      label: '`.kilo/rules/*.md`',
      example: '.kilo/rules/style.md',
      source: DOCS.kiloRules,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kilo',
    kind: 'rules',
    pathRegex: /(^|\/)\.kilocode\/rules\/[^/]+\.md$/,
    nativeRoot: '.kilocode',
    doc: {
      label: '`.kilocode/rules/*.md`',
      example: '.kilocode/rules/style.md',
      source: DOCS.kiloRules,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'kilo',
    kind: 'skills',
    pathRegex: /(^|\/)\.kilo\/skills\/[^/]+\/SKILL\.md$/,
    nativeRoot: '.kilo',
    doc: {
      label: '`.kilo/skills/*/SKILL.md`',
      example: '.kilo/skills/deploy/SKILL.md',
      source: DOCS.kiloSkills,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kilo',
    kind: 'commands',
    pathRegex: /(^|\/)\.kilo\/commands\/[^/]+\.md$/,
    nativeRoot: '.kilo',
    doc: {
      label: '`.kilo/commands/*.md`',
      example: '.kilo/commands/review.md',
      source: DOCS.kiloCommands,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kilo',
    kind: 'commands',
    pathRegex: /(^|\/)\.kilocode\/workflows\/[^/]+\.md$/,
    nativeRoot: '.kilocode',
    doc: {
      label: '`.kilocode/workflows/*.md`',
      example: '.kilocode/workflows/review.md',
      source: DOCS.kiloCommands,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'kilo',
    kind: 'subagents',
    pathRegex: /(^|\/)\.kilo\/agents\/[^/]+\.md$/,
    nativeRoot: '.kilo',
    doc: {
      label: '`.kilo/agents/*.md`',
      example: '.kilo/agents/reviewer.md',
      source: DOCS.kiloAgents,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kilo',
    kind: 'mcp',
    pathRegex: /(^|\/)(?:\.kilo\/)?kilo\.jsonc?$/,
    doc: {
      label: '`kilo.json[c]`, `.kilo/kilo.json[c]` (`mcp`)',
      example: 'kilo.jsonc',
      source: DOCS.kiloMcp,
      verifiedOn: VERIFIED,
    },
  },

  // Hooks (config file paths — payload parsed separately)
  {
    toolId: 'cursor',
    kind: 'hooks',
    pathRegex: /(^|\/)\.cursor\/hooks\.json$/,
    nativeRoot: '.cursor',
    doc: {
      label: '`.cursor/hooks.json`',
      example: '.cursor/hooks.json',
      source: DOCS.cursorHooks,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'claude-code',
    kind: 'hooks',
    pathRegex: /(^|\/)\.claude\/settings\.json$/,
    nativeRoot: '.claude',
    doc: {
      label: '`.claude/settings.json` (`hooks`)',
      example: '.claude/settings.json',
      source: DOCS.claudeSettings,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'commandcode',
    kind: 'hooks',
    pathRegex: /(^|\/)\.commandcode\/settings\.json$/,
    nativeRoot: '.commandcode',
    doc: {
      label: '`.commandcode/settings.json` (`hooks`)',
      example: '.commandcode/settings.json',
      source: DOCS.commandCode,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'devin',
    kind: 'hooks',
    pathRegex: /(^|\/)\.devin\/hooks\.v1\.json$/,
    nativeRoot: '.devin',
    doc: {
      label: '`.devin/hooks.v1.json`',
      example: '.devin/hooks.v1.json',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'copilot',
    kind: 'hooks',
    pathRegex: /(^|\/)\.github\/hooks\/[^/]+\.json$/,
    nativeRoot: '.github',
    doc: {
      label: '`.github/hooks/*.json`',
      example: '.github/hooks/gate.json',
      source: DOCS.copilot,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'codex',
    kind: 'hooks',
    pathRegex: /(^|\/)\.codex\/hooks\.json$/,
    nativeRoot: '.codex',
    doc: {
      label: '`.codex/hooks.json`',
      example: '.codex/hooks.json',
      source: DOCS.codexHooks,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'codex',
    kind: 'hooks',
    pathRegex: /(^|\/)\.codex\/config\.toml$/,
    nativeRoot: '.codex',
    doc: {
      label: '`.codex/config.toml` (`[[hooks.*]]`)',
      example: '.codex/config.toml',
      source: DOCS.codexHooks,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'devin',
    kind: 'hooks',
    pathRegex: /(^|\/)\.devin\/config\.json$/,
    nativeRoot: '.devin',
    doc: {
      label: '`.devin/config.json`',
      example: '.devin/config.json',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'antigravity',
    kind: 'hooks',
    pathRegex: /(^|\/)\.agents\/hooks\.json$/,
    nativeRoot: '.agents',
    doc: {
      label: '`.agents/hooks.json`',
      example: '.agents/hooks.json',
      source: DOCS.antigravityHooks,
      verifiedOn: VERIFIED,
    },
  },
  // Cline hooks are one executable file per event, named after the event
  // (extensionless on macOS/Linux, `.ps1` on Windows). Only documented event
  // names match, so helper scripts in the same folder are not hooks.
  {
    toolId: 'cline',
    kind: 'hooks',
    pathRegex: clineHookFile(/\.cline/),
    nativeRoot: '.cline',
    doc: {
      label: '`.cline/hooks/<Event>`',
      example: '.cline/hooks/PreToolUse',
      source: DOCS.clineOverview,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'cline',
    kind: 'hooks',
    pathRegex: clineHookFile(/\.clinerules/),
    nativeRoot: '.clinerules',
    doc: {
      label: '`.clinerules/hooks/<Event>`',
      example: '.clinerules/hooks/PreToolUse',
      source: DOCS.clineOverview,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'gemini-cli',
    kind: 'hooks',
    pathRegex: /(^|\/)\.gemini\/settings\.json$/,
    nativeRoot: '.gemini',
    doc: {
      label: '`.gemini/settings.json` (`hooks`)',
      example: '.gemini/settings.json',
      source: DOCS.geminiHooks,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kiro',
    kind: 'hooks',
    pathRegex: /(^|\/)\.kiro\/hooks\/[^/]+\.json$/,
    nativeRoot: '.kiro',
    doc: {
      label: '`.kiro/hooks/*.json`',
      example: '.kiro/hooks/guard.json',
      source: DOCS.kiroHooks,
      verifiedOn: VERIFIED,
    },
  },

  // MCP
  {
    toolId: 'cursor',
    kind: 'mcp',
    pathRegex: /(^|\/)\.cursor\/mcp\.json$/,
    nativeRoot: '.cursor',
    doc: {
      label: '`.cursor/mcp.json`',
      example: '.cursor/mcp.json',
      source: DOCS.cursorMcp,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'claude-code',
    kind: 'mcp',
    pathRegex: /(^|\/)\.mcp\.json$/,
    doc: { label: '`.mcp.json`', example: '.mcp.json', source: DOCS.claudeDirectory, verifiedOn: VERIFIED },
  },
  {
    toolId: 'antigravity',
    kind: 'mcp',
    pathRegex: /(^|\/)\.agents\/mcp_config\.json$/,
    nativeRoot: '.agents',
    doc: {
      label: '`.agents/mcp_config.json`',
      example: '.agents/mcp_config.json',
      source: DOCS.antigravityMcp,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'antigravity',
    kind: 'mcp',
    pathRegex: /(^|\/)\.agent\/mcp_config\.json$/,
    nativeRoot: '.agent',
    doc: {
      label: '`.agent/mcp_config.json`',
      example: '.agent/mcp_config.json',
      source: DOCS.antigravityMcp,
      verifiedOn: VERIFIED,
      note: 'legacy',
    },
  },
  {
    toolId: 'continue',
    kind: 'mcp',
    pathRegex: /(^|\/)\.continue\/mcpServers\/.+\.(?:json|ya?ml)$/,
    nativeRoot: '.continue',
    doc: {
      label: '`.continue/mcpServers/**/*.{json,yaml,yml}`',
      example: '.continue/mcpServers/github.yaml',
      source: DOCS.continueReference,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'copilot',
    kind: 'mcp',
    pathRegex: /(^|\/)\.vscode\/mcp\.json$/,
    doc: {
      label: '`.vscode/mcp.json`',
      example: '.vscode/mcp.json',
      source: DOCS.copilot,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'devin',
    kind: 'mcp',
    pathRegex: /(^|\/)\.devin\/mcp_config\.json$/,
    nativeRoot: '.devin',
    doc: {
      label: '`.devin/mcp_config.json`',
      example: '.devin/mcp_config.json',
      source: DOCS.devin,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'opencode',
    kind: 'mcp',
    pathRegex: /(^|\/)opencode\.jsonc?$/,
    doc: {
      label: '`opencode.json`, `opencode.jsonc`',
      example: 'opencode.json',
      source: DOCS.opencodeMcp,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'codex',
    kind: 'mcp',
    pathRegex: /(^|\/)\.codex\/config\.toml$/,
    nativeRoot: '.codex',
    doc: {
      label: '`.codex/config.toml` (`[mcp_servers.*]`)',
      example: '.codex/config.toml',
      source: DOCS.codexConfig,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'gemini-cli',
    kind: 'mcp',
    pathRegex: /(^|\/)\.gemini\/settings\.json$/,
    nativeRoot: '.gemini',
    doc: {
      label: '`.gemini/settings.json` (`mcpServers`)',
      example: '.gemini/settings.json',
      source: DOCS.geminiMcp,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'kiro',
    kind: 'mcp',
    pathRegex: /(^|\/)\.kiro\/settings\/mcp\.json$/,
    nativeRoot: '.kiro',
    doc: {
      label: '`.kiro/settings/mcp.json`',
      example: '.kiro/settings/mcp.json',
      source: DOCS.kiroConfig,
      verifiedOn: VERIFIED,
    },
  },
  {
    toolId: 'grok-build',
    kind: 'mcp',
    pathRegex: /(^|\/)\.grok\/config\.toml$/,
    nativeRoot: '.grok',
    doc: {
      label: '`.grok/config.toml` (`[mcp_servers]`)',
      example: '.grok/config.toml',
      source: DOCS.grokSettings,
      verifiedOn: VERIFIED,
    },
  },
];

/** OpenCode plugin entry files (opencode.ai/docs/plugins): direct `.ts`/`.js` files only. */
const OPENCODE_PLUGIN_FILE = /(^|\/)\.opencode\/plugins\/[^/]+\.(?:ts|js)$/;
/** Kilo Code plugins (kilo.ai/docs/automate/extending/plugins): code, like OpenCode's. */
const KILO_PLUGIN_FILE = /(^|\/)\.kilo(?:code)?\/plugins?\/[^/]+\.(?:ts|js)$/;
export const CODEX_RULES_PATH = /(^|\/)\.codex\/rules\/[^/]+\.rules$/;

/** Official tool-specific files that identify a harness but do not map to a scored artifact kind. */
export const TOOL_DETECTION_PATHS: Partial<Record<ToolId, RegExp[]>> = {
  copilot: [
    /\.github\/agents\/[^/]+\.md$/,
    /\.claude\/skills\/.+\/SKILL\.md$/,
    /\.agents\/skills\/.+\/SKILL\.md$/,
  ],
  cline: [/\.claude\/skills\/.+\/SKILL\.md$/, /\.agents\/skills\/.+\/SKILL\.md$/],
  // Continue PR checks: detection only until declarative PR sensors are scored.
  continue: [/(^|\/)\.continue\/checks\/[^/]+\.md$/, /(^|\/)\.agents\/checks\/[^/]+\.md$/],
  // Starlark execpolicy rules: command permissions, not prose guidance, so detection-only.
  codex: [CODEX_RULES_PATH],
  devin: [/\.agents\/skills\/.+\/SKILL\.md$/, /^AGENT\.md$/],
  // Windsurf's legacy Cascade hooks file. Cascade was removed from Devin Desktop,
  // whose Devin Local agent runs .devin/hooks.v1.json, so these hooks may never
  // run: the file identifies the tool but is not scored (HKS-01..05).
  windsurf: [/(^|\/)\.windsurf\/hooks\.json$/],
  opencode: [
    /\.claude\/skills\/.+\/SKILL\.md$/,
    /\.agents\/skills\/.+\/SKILL\.md$/,
    // Plugins are code: they identify OpenCode but are not scored as hooks.
    OPENCODE_PLUGIN_FILE,
  ],
  zed: [/\.agents\/skills\/.+\/SKILL\.md$/],
  // Kiro: spec-driven development folders, the command sandbox, and the shared
  // .agents/skills layout (Kiro CLI 3.7.1+). Not scored on their own.
  kiro: [/\.kiro\/specs\/.+\.md$/, /\.kiro\/settings\/sandbox\.json$/, /\.agents\/skills\/.+\/SKILL\.md$/],
  // JetBrains Junie loads shared .agents/skills in trusted projects; the
  // .junie/playbook.md companion of AGENTS.md identifies the tool only.
  junie: [/\.agents\/skills\/.+\/SKILL\.md$/, /\.junie\/playbook\.md$/],
  // Kilo Code loads shared .agents/skills by default; plugins are code, not hooks.
  kilo: [/\.agents\/skills\/.+\/SKILL\.md$/, KILO_PLUGIN_FILE],
  // Grok Build terminal UI: project config, sandbox profiles, hooks and plugins.
  // The hooks file format is not documented yet, so it is detection-only.
  'grok-build': [
    /\.grok\/config\.toml$/,
    /\.grok\/sandbox\.toml$/,
    /\.grok\/hooks\/[^/]+$/,
    /\.grok\/plugins\/.+$/,
  ],
};

/** Detection-only shared paths allowed in user/global overlays by vendor documentation. */
export const TOOL_GLOBAL_DETECTION_PATHS: Partial<Record<ToolId, RegExp[]>> = {
  codex: [CODEX_RULES_PATH],
  copilot: [/\.github\/agents\/[^/]+\.md$/, /\.agents\/skills\/.+\/SKILL\.md$/],
  devin: [/\.agents\/skills\/.+\/SKILL\.md$/, /^AGENT\.md$/],
  opencode: [
    /\.claude\/skills\/.+\/SKILL\.md$/,
    /\.agents\/skills\/.+\/SKILL\.md$/,
    // Plugins are code: they identify OpenCode but are not scored as hooks.
    OPENCODE_PLUGIN_FILE,
  ],
  zed: [/\.agents\/skills\/.+\/SKILL\.md$/],
  kiro: [/\.agents\/skills\/.+\/SKILL\.md$/],
  junie: [/\.agents\/skills\/.+\/SKILL\.md$/],
  kilo: [/\.agents\/skills\/.+\/SKILL\.md$/, KILO_PLUGIN_FILE],
};

/** Plugin-facing path hints — kept in sync with PATH_SPECS via plugins:sync-check. */
export const PLUGIN_TOOL_PATHS: Record<
  string,
  { skillsDir: string; commandsDir: string; mcpConfigPath: string }
> = {
  cursor: {
    skillsDir: '.cursor/skills',
    commandsDir: '.cursor/commands',
    mcpConfigPath: '.cursor/mcp.json',
  },
  'claude-code': {
    skillsDir: '.claude/skills',
    commandsDir: '.claude/commands',
    mcpConfigPath: '.mcp.json',
  },
  windsurf: {
    skillsDir: '.agents/skills',
    commandsDir: '.windsurf/workflows',
    mcpConfigPath: '.agents/mcp_config.json',
  },
};

export function specsForKind(kind: HarnessKind): PathSpec[] {
  return PATH_SPECS.filter((s) => s.kind === kind);
}
