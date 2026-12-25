import * as path from 'node:path';
import type { ScanContext, ScanDiagnostic } from '../types.js';
import { compareLexically, safeJsonParse } from '../util.js';
import { collectHookConfigs, type HarnessArtifact } from './collectors.js';
import { CLINE_HOOK_EVENTS } from './registry.js';

/** Events documented at cursor.com/docs - kept permissive on purpose. */
const CURSOR_KNOWN_EVENTS = new Set([
  'sessionStart',
  'sessionEnd',
  'preToolUse',
  'postToolUse',
  'postToolUseFailure',
  'subagentStart',
  'subagentStop',
  'beforeShellExecution',
  'afterShellExecution',
  'beforeMCPExecution',
  'afterMCPExecution',
  'beforeReadFile',
  'afterFileEdit',
  'beforeSubmitPrompt',
  'preCompact',
  'stop',
  'afterAgentResponse',
  'afterAgentThought',
  'beforeTabFileRead',
  'afterTabFileEdit',
  'workspaceOpen',
]);

const CURSOR_GATE_EVENTS = new Set([
  'beforeShellExecution',
  'beforeMCPExecution',
  'preToolUse',
  'beforeReadFile',
]);

const CURSOR_FEEDBACK_EVENTS = new Set([
  'afterFileEdit',
  'postToolUse',
  'afterShellExecution',
  'stop',
  'afterAgentResponse',
]);

/** Claude Code hook events documented at code.claude.com/docs/en/hooks on 2026-08-12. */
const CLAUDE_KNOWN_EVENTS = new Set([
  'SessionStart',
  'Setup',
  'InstructionsLoaded',
  'UserPromptSubmit',
  'UserPromptExpansion',
  'MessageDisplay',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'PostToolBatch',
  'PermissionDenied',
  'Notification',
  'SubagentStart',
  'SubagentStop',
  'TaskCreated',
  'TaskCompleted',
  'Stop',
  'StopFailure',
  'TeammateIdle',
  'ConfigChange',
  'CwdChanged',
  'DirectoryAdded',
  'FileChanged',
  'WorktreeCreate',
  'WorktreeRemove',
  'PreCompact',
  'PostCompact',
  'SessionEnd',
  'Elicitation',
  'ElicitationResult',
]);

const CLAUDE_GATE_EVENTS = new Set(['PreToolUse', 'PermissionRequest']);
const CLAUDE_FEEDBACK_EVENTS = new Set([
  'PostToolUse',
  'PostToolUseFailure',
  'PostToolBatch',
  'Stop',
  'StopFailure',
]);
const CLAUDE_HANDLER_TYPES = new Set(['command', 'http', 'mcp_tool', 'prompt', 'agent']);
const COMMANDCODE_KNOWN_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'Stop', 'SessionStart']);
const COMMANDCODE_GATE_EVENTS = new Set(['PreToolUse']);
const COMMANDCODE_FEEDBACK_EVENTS = new Set(['PostToolUse', 'Stop']);

const DEVIN_KNOWN_EVENTS = new Set([
  'PreToolUse',
  'PostToolUse',
  'PermissionRequest',
  'UserPromptSubmit',
  'Stop',
  'PostCompaction',
  'SessionStart',
  'SessionEnd',
]);
const DEVIN_GATE_EVENTS = new Set(['PreToolUse', 'PermissionRequest']);
const DEVIN_FEEDBACK_EVENTS = new Set(['PostToolUse', 'Stop']);
const DEVIN_HANDLER_TYPES = new Set(['command', 'prompt']);
const COPILOT_KNOWN_EVENTS = new Set([
  'sessionStart',
  'sessionEnd',
  'userPromptSubmitted',
  'userPromptTransformed',
  'preToolUse',
  'postToolUse',
  'postToolUseFailure',
  'permissionRequest',
  'preCompact',
  'agentStop',
  'subagentStart',
  'subagentStop',
  'errorOccurred',
  'notification',
]);
const COPILOT_GATE_EVENTS = new Set(['preToolUse', 'permissionRequest']);
const COPILOT_FEEDBACK_EVENTS = new Set(['postToolUse', 'postToolUseFailure', 'agentStop', 'subagentStop']);
const CODEX_KNOWN_EVENTS = new Set([
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'SubagentStart',
  'SubagentStop',
  'Stop',
  'PreCompact',
  'PostCompact',
  'SessionEnd',
  'TurnComplete',
  'Notification',
  'AfterAgent',
]);
const CODEX_GATE_EVENTS = new Set(['PreToolUse', 'PermissionRequest']);
const CODEX_FEEDBACK_EVENTS = new Set([
  'PostToolUse',
  'PostToolUseFailure',
  'Stop',
  'TurnComplete',
  'AfterAgent',
]);

/** Antigravity hook events documented at antigravity.google/docs/hooks on 2026-12-16. */
const ANTIGRAVITY_KNOWN_EVENTS = new Set([
  'SessionStart',
  'PreToolUse',
  'PostToolUse',
  'PreInvocation',
  'PostInvocation',
  'Stop',
]);
/** Tool events take matcher groups; every other event takes a handler list directly. */
const ANTIGRAVITY_MATCHER_EVENTS = new Set(['PreToolUse', 'PostToolUse']);
const ANTIGRAVITY_GATE_EVENTS = new Set(['PreToolUse']);
const ANTIGRAVITY_FEEDBACK_EVENTS = new Set(['PostToolUse', 'Stop']);

const CLINE_GATE_EVENTS = new Set(['PreToolUse']);
const CLINE_FEEDBACK_EVENTS = new Set(['PostToolUse', 'TaskComplete']);

/** Gemini CLI hook events documented at geminicli.com/docs/hooks/reference on 2026-12-16. */
const GEMINI_KNOWN_EVENTS = new Set([
  'SessionStart',
  'SessionEnd',
  'BeforeAgent',
  'AfterAgent',
  'BeforeModel',
  'AfterModel',
  'BeforeToolSelection',
  'BeforeTool',
  'AfterTool',
  'PreCompress',
  'Notification',
]);
// Only BeforeTool can block a tool call; BeforeAgent/BeforeModel block a turn, not an operation.
const GEMINI_GATE_EVENTS = new Set(['BeforeTool']);
// AfterAgent can reject a response and force a retry, like Claude Code's Stop.
const GEMINI_FEEDBACK_EVENTS = new Set(['AfterTool', 'AfterAgent']);

/** Kiro hook triggers spelled out at kiro.dev/docs/hooks on 2026-12-16. */
const KIRO_KNOWN_EVENTS = new Set([
  'SessionStart',
  'AgentSpawn',
  'SessionEnd',
  'PreCompact',
  'PostCompact',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostFileSave',
  'Stop',
  'SubagentStop',
]);
const KIRO_GATE_EVENTS = new Set(['PreToolUse', 'PermissionRequest']);
const KIRO_FEEDBACK_EVENTS = new Set(['PostToolUse', 'PostFileSave', 'Stop', 'SubagentStop']);

type HookToolId = HarnessArtifact['toolId'];
type VersionRequirement = 'present' | 'not-required' | 'missing';

export interface HookCommandInvocation {
  command: string;
  args: string[];
}

export interface NormalizedHooks {
  source: string;
  canonicalSource: string;
  nativeDepth: number;
  toolId: HookToolId;
  hasEventMap: boolean;
  versionRequirement: VersionRequirement;
  events: string[];
  gateEvents: string[];
  feedbackEvents: string[];
  commands: HookCommandInvocation[];
  handlerCount: number;
  structuralErrors: string[];
  selectionWarnings: ScanDiagnostic[];
  eventWarnings: ScanDiagnostic[];
}

function stringArray(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return null;
  return value as string[];
}

function unknownEventWarnings(source: string, events: string[], knownEvents: Set<string>): ScanDiagnostic[] {
  return events
    .filter((event) => event.length > 0 && !knownEvents.has(event))
    .map((event) => ({
      code: 'unknown-hook-event',
      source,
      message: `${event} is structurally valid but is not in this harness-score version's event catalog.`,
    }));
}

function baseNormalized(
  artifact: HarnessArtifact,
  toolId: HookToolId,
): Omit<NormalizedHooks, 'hasEventMap' | 'versionRequirement' | 'events' | 'gateEvents' | 'feedbackEvents'> {
  return {
    source: artifact.path,
    canonicalSource: artifact.canonicalPath,
    nativeDepth: artifact.nativeDepth,
    toolId,
    commands: [],
    handlerCount: 0,
    structuralErrors: [],
    selectionWarnings: [],
    eventWarnings: [],
  };
}

function normalizeCursor(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === null || typeof parsed !== 'object') return null;
  const config = parsed as Record<string, unknown>;
  const hooks = config.hooks;
  const hasEventMap = hooks !== null && typeof hooks === 'object' && !Array.isArray(hooks);
  const events = hasEventMap ? Object.keys(hooks as Record<string, unknown>) : [];
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, 'cursor'),
    hasEventMap,
    versionRequirement: config.version === undefined ? 'missing' : 'present',
    events,
    gateEvents: events.filter((event) => CURSOR_GATE_EVENTS.has(event)),
    feedbackEvents: events.filter((event) => CURSOR_FEEDBACK_EVENTS.has(event)),
    eventWarnings: unknownEventWarnings(artifact.path, events, CURSOR_KNOWN_EVENTS),
  };

  if (!hasEventMap) {
    normalized.structuralErrors.push('hooks must be an object.');
    return normalized;
  }

  for (const [event, handlers] of Object.entries(hooks as Record<string, unknown>)) {
    if (event.length === 0) normalized.structuralErrors.push('Hook event names must not be empty.');
    if (!Array.isArray(handlers) || handlers.length === 0) {
      normalized.structuralErrors.push(`${event || '<empty>'} handlers must be a non-empty array.`);
      continue;
    }
    for (const handler of handlers) {
      if (!handler || typeof handler !== 'object' || Array.isArray(handler)) {
        normalized.structuralErrors.push(`${event || '<empty>'} contains a non-object handler.`);
        continue;
      }
      const value = handler as Record<string, unknown>;
      const args = stringArray(value.args);
      if (typeof value.command !== 'string' || value.command.trim().length === 0 || args === null) {
        normalized.structuralErrors.push(`${event || '<empty>'} contains an invalid command handler.`);
        continue;
      }
      normalized.handlerCount += 1;
      normalized.commands.push({ command: value.command, args });
    }
  }
  return normalized;
}

function validateClaudeHandler(
  event: string,
  value: Record<string, unknown>,
  normalized: NormalizedHooks,
): void {
  if (typeof value.type !== 'string' || !CLAUDE_HANDLER_TYPES.has(value.type)) {
    normalized.structuralErrors.push(`${event} contains a handler with an unknown or missing type.`);
    return;
  }

  if (value.type === 'command') {
    const args = stringArray(value.args);
    if (typeof value.command !== 'string' || value.command.trim().length === 0 || args === null) {
      normalized.structuralErrors.push(`${event} contains an invalid command handler.`);
      return;
    }
    normalized.commands.push({ command: value.command, args });
  } else if (value.type === 'http') {
    if (typeof value.url !== 'string' || value.url.trim().length === 0) {
      normalized.structuralErrors.push(`${event} contains an HTTP handler without a URL.`);
      return;
    }
  } else if (value.type === 'mcp_tool') {
    if (
      typeof value.server !== 'string' ||
      value.server.trim().length === 0 ||
      typeof value.tool !== 'string' ||
      value.tool.trim().length === 0
    ) {
      normalized.structuralErrors.push(`${event} contains an MCP handler without server/tool.`);
      return;
    }
  } else if (typeof value.prompt !== 'string' || value.prompt.trim().length === 0) {
    normalized.structuralErrors.push(`${event} contains a ${value.type} handler without a prompt.`);
    return;
  }

  normalized.handlerCount += 1;
}

function validateMatcherGroups(
  event: string,
  groups: unknown,
  normalized: NormalizedHooks,
  validateHandler: (event: string, value: Record<string, unknown>, normalized: NormalizedHooks) => void,
): void {
  const eventName = event || '<empty>';
  if (!Array.isArray(groups) || groups.length === 0) {
    normalized.structuralErrors.push(`${eventName} matcher groups must be a non-empty array.`);
    return;
  }
  for (const group of groups) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      normalized.structuralErrors.push(`${eventName} contains a non-object matcher group.`);
      continue;
    }
    const handlers = (group as Record<string, unknown>).hooks;
    if (!Array.isArray(handlers) || handlers.length === 0) {
      normalized.structuralErrors.push(`${eventName} matcher group must contain a non-empty hooks array.`);
      continue;
    }
    for (const handler of handlers) {
      if (!handler || typeof handler !== 'object' || Array.isArray(handler)) {
        normalized.structuralErrors.push(`${eventName} contains a non-object handler.`);
        continue;
      }
      validateHandler(eventName, handler as Record<string, unknown>, normalized);
    }
  }
}

function normalizeClaude(
  artifact: HarnessArtifact,
  content: string,
  toolId: 'claude-code' | 'codex' = 'claude-code',
): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === null || typeof parsed !== 'object') return null;
  const settings = parsed as Record<string, unknown>;
  const hooks = settings.hooks;
  const hasEventMap = hooks !== null && typeof hooks === 'object' && !Array.isArray(hooks);
  const events = hasEventMap ? Object.keys(hooks as Record<string, unknown>) : [];
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, toolId),
    hasEventMap,
    versionRequirement: 'not-required',
    events,
    gateEvents: events.filter((event) =>
      (toolId === 'codex' ? CODEX_GATE_EVENTS : CLAUDE_GATE_EVENTS).has(event),
    ),
    feedbackEvents: events.filter((event) =>
      (toolId === 'codex' ? CODEX_FEEDBACK_EVENTS : CLAUDE_FEEDBACK_EVENTS).has(event),
    ),
    eventWarnings: unknownEventWarnings(
      artifact.path,
      events,
      toolId === 'codex' ? CODEX_KNOWN_EVENTS : CLAUDE_KNOWN_EVENTS,
    ),
  };

  if (!hasEventMap) {
    normalized.structuralErrors.push('hooks must be an object.');
    return normalized;
  }

  for (const [event, groups] of Object.entries(hooks as Record<string, unknown>)) {
    if (event.length === 0) normalized.structuralErrors.push('Hook event names must not be empty.');
    validateMatcherGroups(event, groups, normalized, validateClaudeHandler);
  }
  return normalized;
}

function validateGeminiHandler(
  event: string,
  value: Record<string, unknown>,
  normalized: NormalizedHooks,
): void {
  if (value.type !== 'command') {
    normalized.structuralErrors.push(`${event} contains a handler with an unknown or missing type.`);
    return;
  }
  if (typeof value.command !== 'string' || value.command.trim().length === 0) {
    normalized.structuralErrors.push(`${event} contains an invalid command handler.`);
    return;
  }
  normalized.commands.push({ command: value.command, args: [] });
  normalized.handlerCount += 1;
}

/** Gemini CLI: `hooks` key of .gemini/settings.json, matcher groups like Claude Code. */
function normalizeGemini(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const hooks = (parsed as Record<string, unknown>).hooks;
  const hasEventMap = hooks !== null && typeof hooks === 'object' && !Array.isArray(hooks);
  const events = hasEventMap ? Object.keys(hooks as Record<string, unknown>) : [];
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, 'gemini-cli'),
    hasEventMap,
    versionRequirement: 'not-required',
    events,
    gateEvents: events.filter((event) => GEMINI_GATE_EVENTS.has(event)),
    feedbackEvents: events.filter((event) => GEMINI_FEEDBACK_EVENTS.has(event)),
    eventWarnings: unknownEventWarnings(artifact.path, events, GEMINI_KNOWN_EVENTS),
  };
  if (!hasEventMap) {
    normalized.structuralErrors.push('hooks must be an object.');
    return normalized;
  }
  for (const [event, groups] of Object.entries(hooks as Record<string, unknown>)) {
    if (event.length === 0) normalized.structuralErrors.push('Hook event names must not be empty.');
    validateMatcherGroups(event, groups, normalized, validateGeminiHandler);
  }
  return normalized;
}

function validateCommandCodeHandler(
  event: string,
  value: Record<string, unknown>,
  normalized: NormalizedHooks,
): void {
  if (value.type !== 'command') {
    normalized.structuralErrors.push(`${event} contains a handler with an unknown or missing type.`);
    return;
  }
  if (typeof value.command !== 'string' || value.command.trim().length === 0) {
    normalized.structuralErrors.push(`${event} contains an invalid command handler.`);
    return;
  }
  normalized.handlerCount += 1;
  normalized.commands.push({ command: value.command, args: [] });
}

/** Command Code: `hooks` key of .commandcode/settings.json, matcher groups like Claude Code. */
function normalizeCommandCode(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const hooks = (parsed as Record<string, unknown>).hooks;
  const hasEventMap = hooks !== null && typeof hooks === 'object' && !Array.isArray(hooks);
  const events = hasEventMap ? Object.keys(hooks as Record<string, unknown>) : [];
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, 'commandcode'),
    hasEventMap,
    versionRequirement: 'not-required',
    events,
    gateEvents: events.filter((event) => COMMANDCODE_GATE_EVENTS.has(event)),
    feedbackEvents: events.filter((event) => COMMANDCODE_FEEDBACK_EVENTS.has(event)),
    eventWarnings: unknownEventWarnings(artifact.path, events, COMMANDCODE_KNOWN_EVENTS),
  };
  if (!hasEventMap) {
    normalized.structuralErrors.push('hooks must be an object.');
    return normalized;
  }
  for (const [event, groups] of Object.entries(hooks as Record<string, unknown>)) {
    if (event.length === 0) normalized.structuralErrors.push('Hook event names must not be empty.');
    validateMatcherGroups(event, groups, normalized, validateCommandCodeHandler);
    // Documented: a matcher on Stop or SessionStart stops the hook from firing.
    if ((event === 'Stop' || event === 'SessionStart') && Array.isArray(groups)) {
      for (const group of groups) {
        if (
          group &&
          typeof group === 'object' &&
          'matcher' in group &&
          (group as { matcher?: unknown }).matcher
        ) {
          normalized.eventWarnings.push({
            code: 'hook-matcher-never-fires',
            source: artifact.path,
            message: `${event} hooks must not set a matcher: Command Code does not fire them when one is present.`,
          });
          break;
        }
      }
    }
  }
  return normalized;
}

function normalizeCopilot(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const config = parsed as Record<string, unknown>;
  const hooks = config.hooks;
  const hasEventMap = hooks !== null && typeof hooks === 'object' && !Array.isArray(hooks);
  const events = hasEventMap ? Object.keys(hooks as Record<string, unknown>) : [];
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, 'copilot'),
    hasEventMap,
    versionRequirement: config.version === 1 ? 'present' : 'missing',
    events,
    gateEvents: events.filter((event) => COPILOT_GATE_EVENTS.has(event)),
    feedbackEvents: events.filter((event) => COPILOT_FEEDBACK_EVENTS.has(event)),
    eventWarnings: unknownEventWarnings(artifact.path, events, COPILOT_KNOWN_EVENTS),
  };
  if (!hasEventMap) {
    normalized.structuralErrors.push('hooks must be an object.');
    return normalized;
  }
  for (const [event, handlers] of Object.entries(hooks as Record<string, unknown>)) {
    if (!Array.isArray(handlers) || handlers.length === 0) {
      normalized.structuralErrors.push(`${event} handlers must be a non-empty array.`);
      continue;
    }
    for (const handler of handlers) {
      if (!handler || typeof handler !== 'object' || Array.isArray(handler)) {
        normalized.structuralErrors.push(`${event} contains a non-object handler.`);
        continue;
      }
      const value = handler as Record<string, unknown>;
      const type = value.type ?? 'command';
      if (type === 'command') {
        const command = [value.exec, value.command, value.bash, value.powershell].find(
          (candidate) => typeof candidate === 'string' && candidate.trim().length > 0,
        );
        const args = stringArray(value.args);
        if (typeof command !== 'string' || args === null) {
          normalized.structuralErrors.push(`${event} contains an invalid command handler.`);
          continue;
        }
        normalized.commands.push({ command, args });
      } else if (type === 'http') {
        if (typeof value.url !== 'string' || value.url.trim().length === 0) {
          normalized.structuralErrors.push(`${event} contains an HTTP handler without a URL.`);
          continue;
        }
      } else if (type === 'prompt') {
        if (typeof value.prompt !== 'string' || value.prompt.trim().length === 0) {
          normalized.structuralErrors.push(`${event} contains a prompt handler without a prompt.`);
          continue;
        }
      } else {
        normalized.structuralErrors.push(`${event} contains an unsupported hook type.`);
        continue;
      }
      normalized.handlerCount += 1;
    }
  }
  return normalized;
}

function stripTomlComment(line: string): string {
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    if (quote === '"' && character === '\\' && !escaped) {
      escaped = true;
      continue;
    }
    if (quote && character === quote && !escaped) quote = null;
    else if (!quote && (character === '"' || character === "'")) quote = character;
    else if (!quote && character === '#') return line.slice(0, index);
    escaped = false;
  }
  return line;
}

function tomlValue(source: string): unknown {
  const value = source.trim();
  if (value.startsWith('"') && value.endsWith('"')) return safeJsonParse(value);
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
  if (value.startsWith('[') && value.endsWith(']')) return safeJsonParse(value);
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return undefined;
}

/** Parse the documented Codex [[hooks.Event]] TOML subset without a runtime dependency. */
export function parseCodexTomlHooks(content: string): Record<string, Array<Record<string, unknown>>> | null {
  const hooks: Record<string, Array<Record<string, unknown>>> = {};
  let currentGroup: Record<string, unknown> | null = null;
  let currentHandler: Record<string, unknown> | null = null;
  let target: Record<string, unknown> | null = null;
  let foundHooksTable = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;
    const section = line.match(/^\[\[hooks\.([A-Za-z][\w]*)(?:\.(hooks))?\]\]$/);
    if (section) {
      foundHooksTable = true;
      const event = section[1]!;
      const eventGroups = hooks[event] ?? [];
      hooks[event] = eventGroups;
      if (section[2]) {
        if (!currentGroup || !eventGroups.includes(currentGroup)) {
          currentGroup = {};
          eventGroups.push(currentGroup);
        }
        currentHandler = {};
        const groupHandlers = (currentGroup.hooks ?? []) as Record<string, unknown>[];
        currentGroup.hooks = groupHandlers;
        groupHandlers.push(currentHandler);
        target = currentHandler;
      } else {
        currentGroup = {};
        eventGroups.push(currentGroup);
        currentHandler = null;
        target = currentGroup;
      }
      continue;
    }
    const assignment = line.match(/^([A-Za-z_][\w-]*)\s*=\s*(.+)$/);
    if (!assignment || !target) continue;
    const value = tomlValue(assignment[2]!);
    if (value !== undefined) target[assignment[1]!] = value;
  }

  return foundHooksTable ? hooks : null;
}

function normalizeCodexToml(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const hooks = parseCodexTomlHooks(content);
  return hooks ? normalizeClaude(artifact, JSON.stringify({ hooks }), 'codex') : null;
}

function validateDevinHandler(
  event: string,
  value: Record<string, unknown>,
  normalized: NormalizedHooks,
): void {
  if (typeof value.type !== 'string' || !DEVIN_HANDLER_TYPES.has(value.type)) {
    normalized.structuralErrors.push(`${event} contains a handler with an unknown or missing type.`);
    return;
  }
  if (value.type === 'command') {
    if (typeof value.command !== 'string' || value.command.trim().length === 0) {
      normalized.structuralErrors.push(`${event} contains an invalid command handler.`);
      return;
    }
    normalized.commands.push({ command: value.command, args: [] });
  } else if (typeof value.prompt !== 'string' || value.prompt.trim().length === 0) {
    normalized.structuralErrors.push(`${event} contains a prompt handler without a prompt.`);
    return;
  }
  normalized.handlerCount += 1;
}

function normalizeDevinEventMap(
  artifact: HarnessArtifact,
  hooks: Record<string, unknown>,
  hasEventMap: boolean,
): NormalizedHooks {
  const events = hasEventMap ? Object.keys(hooks) : [];
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, 'devin'),
    hasEventMap,
    versionRequirement: 'not-required',
    events,
    gateEvents: events.filter((event) => DEVIN_GATE_EVENTS.has(event)),
    feedbackEvents: events.filter((event) => DEVIN_FEEDBACK_EVENTS.has(event)),
    eventWarnings: unknownEventWarnings(artifact.path, events, DEVIN_KNOWN_EVENTS),
  };
  if (!hasEventMap) {
    normalized.structuralErrors.push('The root value must be an event map object.');
    return normalized;
  }
  for (const [event, groups] of Object.entries(hooks)) {
    if (event.length === 0) normalized.structuralErrors.push('Hook event names must not be empty.');
    validateMatcherGroups(event, groups, normalized, validateDevinHandler);
  }
  return normalized;
}

function normalizeDevinStandalone(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === undefined) return null;
  const hasEventMap = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
  const hooks = hasEventMap ? (parsed as Record<string, unknown>) : {};
  return normalizeDevinEventMap(artifact, hooks, hasEventMap);
}

function normalizeDevinConfig(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const config = parsed as Record<string, unknown>;
  const hooks = config.hooks;
  const hasEventMap = hooks !== null && typeof hooks === 'object' && !Array.isArray(hooks);
  if (!hasEventMap) {
    const normalized: NormalizedHooks = {
      ...baseNormalized(artifact, 'devin'),
      hasEventMap: false,
      versionRequirement: 'not-required',
      events: [],
      gateEvents: [],
      feedbackEvents: [],
      eventWarnings: [],
    };
    normalized.structuralErrors.push('hooks must be an object.');
    return normalized;
  }
  return normalizeDevinEventMap(artifact, hooks as Record<string, unknown>, true);
}

function validateAntigravityHandler(
  event: string,
  value: Record<string, unknown>,
  normalized: NormalizedHooks,
): void {
  if (value.type !== undefined && value.type !== 'command') {
    normalized.structuralErrors.push(`${event} contains a handler with an unsupported type.`);
    return;
  }
  if (typeof value.command !== 'string' || value.command.trim().length === 0) {
    normalized.structuralErrors.push(`${event} contains an invalid command handler.`);
    return;
  }
  normalized.commands.push({ command: value.command, args: [] });
  normalized.handlerCount += 1;
}

/**
 * Antigravity `.agents/hooks.json`: a map of named hooks, each with an optional
 * `enabled` flag and event keys. Disabled hooks register no events.
 */
function normalizeAntigravity(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === undefined) return null;
  const hasEventMap = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, 'antigravity'),
    hasEventMap,
    versionRequirement: 'not-required',
    events: [],
    gateEvents: [],
    feedbackEvents: [],
  };
  if (!hasEventMap) {
    normalized.structuralErrors.push('The root value must be an object of named hooks.');
    return normalized;
  }
  const events = new Set<string>();
  for (const [name, hook] of Object.entries(parsed as Record<string, unknown>)) {
    if (!hook || typeof hook !== 'object' || Array.isArray(hook)) {
      normalized.structuralErrors.push(`Hook ${name || '<empty>'} must be an object.`);
      continue;
    }
    const { enabled, ...eventMap } = hook as Record<string, unknown>;
    if (enabled !== undefined && typeof enabled !== 'boolean') {
      normalized.structuralErrors.push(`Hook ${name || '<empty>'} has a non-boolean enabled flag.`);
      continue;
    }
    if (enabled === false) continue;
    for (const [event, entries] of Object.entries(eventMap)) {
      if (event.length === 0) normalized.structuralErrors.push('Hook event names must not be empty.');
      events.add(event);
      if (ANTIGRAVITY_MATCHER_EVENTS.has(event)) {
        validateMatcherGroups(event, entries, normalized, validateAntigravityHandler);
        continue;
      }
      if (!Array.isArray(entries) || entries.length === 0) {
        normalized.structuralErrors.push(`${event || '<empty>'} handlers must be a non-empty array.`);
        continue;
      }
      for (const handler of entries) {
        if (!handler || typeof handler !== 'object' || Array.isArray(handler)) {
          normalized.structuralErrors.push(`${event || '<empty>'} contains a non-object handler.`);
          continue;
        }
        validateAntigravityHandler(event || '<empty>', handler as Record<string, unknown>, normalized);
      }
    }
  }
  normalized.events = [...events];
  normalized.gateEvents = normalized.events.filter((event) => ANTIGRAVITY_GATE_EVENTS.has(event));
  normalized.feedbackEvents = normalized.events.filter((event) => ANTIGRAVITY_FEEDBACK_EVENTS.has(event));
  normalized.eventWarnings = unknownEventWarnings(artifact.path, normalized.events, ANTIGRAVITY_KNOWN_EVENTS);
  return normalized;
}

/**
 * Cline hooks are executable files named after their event, so one hooks
 * directory is one configuration. The file itself is the handler, and HKS-05
 * resolves it like any other referenced script. The executable bit is not checked.
 */
function normalizeClineDirectories(artifacts: HarnessArtifact[]): NormalizedHooks[] {
  const byDirectory = new Map<string, HarnessArtifact[]>();
  for (const artifact of artifacts) {
    const directory = path.posix.dirname(artifact.path);
    byDirectory.set(directory, [...(byDirectory.get(directory) ?? []), artifact]);
  }
  const known = new Set<string>(CLINE_HOOK_EVENTS);
  return [...byDirectory.entries()].map(([directory, files]) => {
    const first = files[0]!;
    const events = [
      ...new Set(files.map((file) => path.posix.basename(file.path).replace(/\.ps1$/, ''))),
    ].filter((event) => known.has(event));
    return {
      ...baseNormalized(first, 'cline'),
      source: `${directory}/`,
      canonicalSource: `${path.posix.dirname(first.canonicalPath)}/`,
      hasEventMap: true,
      versionRequirement: 'not-required',
      events,
      gateEvents: events.filter((event) => CLINE_GATE_EVENTS.has(event)),
      feedbackEvents: events.filter((event) => CLINE_FEEDBACK_EVENTS.has(event)),
      commands: files.map((file) => ({ command: `./${file.path}`, args: [] })),
      handlerCount: files.length,
    };
  });
}

function isDevinConfigJson(artifact: HarnessArtifact): boolean {
  return (
    artifact.canonicalPath.endsWith('/.devin/config.json') || artifact.canonicalPath === '.devin/config.json'
  );
}

/**
 * Kiro: `.kiro/hooks/<id>.json` with `version: "v1"` and a `hooks` array whose
 * entries carry `trigger` and an `action` of type `command` or `agent`. A file
 * holding one hook object at the top level is accepted too.
 */
function normalizeKiro(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  const parsed = safeJsonParse(content);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const config = parsed as Record<string, unknown>;
  const entries = Array.isArray(config.hooks) ? config.hooks : config.trigger !== undefined ? [config] : null;
  const events = [
    ...new Set(
      (entries ?? [])
        .map((entry) =>
          entry && typeof entry === 'object' ? (entry as Record<string, unknown>).trigger : null,
        )
        .filter((trigger): trigger is string => typeof trigger === 'string' && trigger.length > 0),
    ),
  ];
  const normalized: NormalizedHooks = {
    ...baseNormalized(artifact, 'kiro'),
    hasEventMap: entries !== null,
    versionRequirement: typeof config.version === 'string' ? 'present' : 'missing',
    events,
    gateEvents: events.filter((event) => KIRO_GATE_EVENTS.has(event)),
    feedbackEvents: events.filter((event) => KIRO_FEEDBACK_EVENTS.has(event)),
    eventWarnings: unknownEventWarnings(artifact.path, events, KIRO_KNOWN_EVENTS),
  };
  if (entries === null) {
    normalized.structuralErrors.push('hooks must be an array.');
    return normalized;
  }
  for (const entry of entries) {
    const hook =
      entry && typeof entry === 'object' && !Array.isArray(entry) ? (entry as Record<string, unknown>) : null;
    const trigger = typeof hook?.trigger === 'string' && hook.trigger.length > 0 ? hook.trigger : null;
    const action = hook?.action;
    if (!hook || !trigger || !action || typeof action !== 'object' || Array.isArray(action)) {
      normalized.structuralErrors.push('Each hook needs a trigger and an action object.');
      continue;
    }
    const value = action as Record<string, unknown>;
    if (value.type === 'command' && typeof value.command === 'string' && value.command.trim().length > 0) {
      normalized.commands.push({ command: value.command, args: [] });
    } else if (
      !(value.type === 'agent' && typeof value.prompt === 'string' && value.prompt.trim().length > 0)
    ) {
      normalized.structuralErrors.push(`${trigger} contains an invalid action.`);
      continue;
    }
    normalized.handlerCount += 1;
  }
  return normalized;
}

function normalizeArtifact(artifact: HarnessArtifact, content: string): NormalizedHooks | null {
  if (artifact.toolId === 'cursor') return normalizeCursor(artifact, content);
  if (artifact.toolId === 'claude-code') return normalizeClaude(artifact, content);
  if (artifact.toolId === 'commandcode') return normalizeCommandCode(artifact, content);
  if (artifact.toolId === 'codex') {
    return artifact.canonicalPath.endsWith('/config.toml')
      ? normalizeCodexToml(artifact, content)
      : normalizeClaude(artifact, content, 'codex');
  }
  if (artifact.toolId === 'copilot') return normalizeCopilot(artifact, content);
  if (artifact.toolId === 'antigravity') return normalizeAntigravity(artifact, content);
  if (artifact.toolId === 'gemini-cli') return normalizeGemini(artifact, content);
  if (artifact.toolId === 'kiro') return normalizeKiro(artifact, content);
  if (artifact.toolId === 'devin') {
    return isDevinConfigJson(artifact)
      ? normalizeDevinConfig(artifact, content)
      : normalizeDevinStandalone(artifact, content);
  }
  return null;
}

function unusableArtifact(artifact: HarnessArtifact, problem: string): NormalizedHooks {
  return {
    ...baseNormalized(artifact, artifact.toolId),
    hasEventMap: false,
    versionRequirement:
      artifact.toolId === 'claude-code' ||
      artifact.toolId === 'devin' ||
      artifact.toolId === 'antigravity' ||
      artifact.toolId === 'gemini-cli'
        ? 'not-required'
        : 'missing',
    events: [],
    gateEvents: [],
    feedbackEvents: [],
    structuralErrors: [problem],
  };
}

function isValidCandidate(candidate: NormalizedHooks): boolean {
  return (
    candidate.hasEventMap &&
    candidate.versionRequirement !== 'missing' &&
    candidate.events.length > 0 &&
    candidate.structuralErrors.length === 0
  );
}

/**
 * Weighted like the checks it feeds: a gate (HKS-03, 4 pts) outranks feedback
 * (HKS-04, 2 pts), so a gate-only config is never replaced by a feedback-only one.
 */
function hookCoverage(candidate: NormalizedHooks): number {
  return (candidate.gateEvents.length > 0 ? 2 : 0) + (candidate.feedbackEvents.length > 0 ? 1 : 0);
}

/**
 * Kiro keeps one hook per file in `.kiro/hooks/` as its normal layout, so the
 * valid files of one folder form one configuration. Merged in place, in
 * lexical file order, so the result does not depend on read order.
 */
function mergeKiroDirectories(candidates: NormalizedHooks[]): void {
  const groups = new Map<string, NormalizedHooks[]>();
  for (const candidate of candidates) {
    if (candidate.toolId !== 'kiro' || !isValidCandidate(candidate)) continue;
    const directory = path.posix.dirname(candidate.source);
    groups.set(directory, [...(groups.get(directory) ?? []), candidate]);
  }
  for (const [directory, files] of groups) {
    if (files.length < 2) continue;
    files.sort((a, b) => compareLexically(a.source, b.source));
    const union = (pick: (c: NormalizedHooks) => string[]) => [...new Set(files.flatMap(pick))];
    const first = files[0]!;
    const merged: NormalizedHooks = {
      ...first,
      source: `${directory}/`,
      canonicalSource: `${path.posix.dirname(first.canonicalSource)}/`,
      events: union((c) => c.events),
      gateEvents: union((c) => c.gateEvents),
      feedbackEvents: union((c) => c.feedbackEvents),
      commands: files.flatMap((c) => c.commands),
      handlerCount: files.reduce((sum, c) => sum + c.handlerCount, 0),
      eventWarnings: files.flatMap((c) => c.eventWarnings),
    };
    for (const file of files) candidates.splice(candidates.indexOf(file), 1);
    candidates.push(merged);
  }
}

/** Select the closest non-empty valid hook configuration with deterministic tie-breakers. */
export function readNormalizedHooks(ctx: ScanContext): NormalizedHooks | null {
  const candidates: NormalizedHooks[] = [];
  const selectionWarnings: ScanDiagnostic[] = [];
  const artifacts = collectHookConfigs(ctx);
  candidates.push(...normalizeClineDirectories(artifacts.filter((artifact) => artifact.toolId === 'cline')));
  for (const artifact of artifacts) {
    if (artifact.toolId === 'cline') continue;
    const content = ctx.read(artifact.path);
    if (content === null) {
      candidates.push(unusableArtifact(artifact, 'Hook configuration could not be read.'));
      continue;
    }
    const normalized = normalizeArtifact(artifact, content);
    if (!normalized) {
      candidates.push(unusableArtifact(artifact, 'Hook configuration is not valid JSON.'));
      continue;
    }
    candidates.push(normalized);
  }
  if (candidates.length === 0) return null;
  mergeKiroDirectories(candidates);

  const validWithEvents = candidates.filter(isValidCandidate);
  const withEvents = candidates.filter((candidate) => candidate.events.length > 0);
  const pool = validWithEvents.length > 0 ? validWithEvents : withEvents.length > 0 ? withEvents : candidates;
  // At equal depth, prefer the config that covers more of HKS-03 (gate) and
  // HKS-04 (feedback). Without this, adding a second tool's hooks next to a
  // config that already gates (e.g. Gemini CLI or Kiro beside Claude Code)
  // could replace it and drop the score. Coverage is weighted by points
  // (gate 2, feedback 1), so the selected config's HKS-03/04 points only grow.
  // Next, prefer the config whose command paths all resolve (HKS-05), so a
  // second config with more events but a missing script cannot win either.
  const missingPaths = new Map(pool.map((c) => [c, hookCommandPathsResolve(c.commands, ctx).missing.length]));
  pool.sort(
    (a, b) =>
      a.nativeDepth - b.nativeDepth ||
      hookCoverage(b) - hookCoverage(a) ||
      Number(missingPaths.get(a)! > 0) - Number(missingPaths.get(b)! > 0) ||
      b.events.length - a.events.length ||
      compareLexically(a.canonicalSource, b.canonicalSource),
  );
  const best = pool[0]!;
  for (const candidate of candidates) {
    if (candidate === best) continue;
    selectionWarnings.push({
      code: 'ignored-hook-config',
      source: candidate.source,
      message: !isValidCandidate(candidate)
        ? `Invalid or empty hook configuration was ignored in favor of ${best.source}.`
        : `Hook configuration was not selected; ${best.source} has higher precedence.`,
    });
  }
  if (!isValidCandidate(best)) {
    selectionWarnings.push({
      code: 'invalid-hook-config',
      source: best.source,
      message: `No valid hook configuration was available: ${best.structuralErrors.join(' ') || 'the configuration is empty or missing required metadata.'}`,
    });
  }
  selectionWarnings.sort(
    (a, b) => compareLexically(a.source ?? '', b.source ?? '') || compareLexically(a.code, b.code),
  );
  return { ...best, selectionWarnings };
}

function shellTokens(value: string): string[] {
  return value.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
}

function stripLeadingEnvironmentAssignments(tokens: string[]): string[] {
  let firstCommandToken = 0;
  while (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[firstCommandToken] ?? '')) firstCommandToken += 1;
  return tokens.slice(firstCommandToken);
}

const OUTPUT_PATH_OPTIONS = [
  '--output',
  '--output-file',
  '--output-dir',
  '--log-file',
  '--report-file',
  '--report-output',
];

function omitKnownOutputPaths(tokens: string[]): string[] {
  const filtered: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? '';
    if (OUTPUT_PATH_OPTIONS.some((option) => token === option)) {
      index += 1;
      continue;
    }
    if (OUTPUT_PATH_OPTIONS.some((option) => token.startsWith(`${option}=`))) continue;
    filtered.push(token);
  }
  return filtered;
}

function extractCanonicalDevinJoins(value: string): { paths: string[]; remainder: string } {
  const pattern =
    /(^|[^\w.])os\.path\.join\(\s*os\.environ\[\s*(['"])DEVIN_PROJECT_DIR\2\s*\]((?:\s*,\s*(?:"[^"]*"|'[^']*'))+)\s*\)(?=$|[^\w.])/g;
  const paths: string[] = [];
  for (const match of value.matchAll(pattern)) {
    const literalArguments = match[3] ?? '';
    const segments = [...literalArguments.matchAll(/,\s*(?:"([^"]*)"|'([^']*)')/g)].map(
      (segment) => segment[1] ?? segment[2] ?? '',
    );
    paths.push(`./${segments.join('/')}`);
  }
  return { paths, remainder: value.replace(pattern, '$1') };
}

function invocationPathValues(invocation: HookCommandInvocation): string[] {
  const command = extractCanonicalDevinJoins(invocation.command);
  const args = invocation.args.map(extractCanonicalDevinJoins);
  const literals = [...command.paths, ...args.flatMap((value) => value.paths)];
  const commandTokens = shellTokens(command.remainder);
  const tokens = [
    ...stripLeadingEnvironmentAssignments(commandTokens),
    ...args.flatMap((value) => shellTokens(value.remainder)),
  ];
  return [...literals, ...omitKnownOutputPaths(tokens).filter((token) => token.trim().length > 0)];
}

function pathValue(token: string): string {
  const unquoted = token.replace(/^["']|["']$/g, '');
  const assignment = unquoted.match(/^--?[^=]+=([\s\S]+)$/);
  return (assignment?.[1] ?? unquoted).replace(/^["']|["']$/g, '').replace(/[,;]$/, '');
}

function isRepositoryPath(token: string): boolean {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(token)) return false;
  if (/^[A-Za-z]:\//.test(token) || token.startsWith('/')) return false;
  if (
    /^\$\{(?!(?:(?:CLAUDE|DEVIN|GEMINI)_PROJECT_DIR|COMMANDCODE_(?:PROJECT_DIR|CWD))\})[^}]+\}\//.test(token)
  )
    return false;
  if (
    /^\$(?!(?:(?:CLAUDE|DEVIN|GEMINI)_PROJECT_DIR|COMMANDCODE_(?:PROJECT_DIR|CWD))\/)[A-Za-z_][A-Za-z0-9_]*\//.test(
      token,
    )
  )
    return false;
  return (
    token.startsWith('./') ||
    token.startsWith('../') ||
    token.startsWith('${CLAUDE_PROJECT_DIR}/') ||
    token.startsWith('$CLAUDE_PROJECT_DIR/') ||
    token.startsWith('${DEVIN_PROJECT_DIR}/') ||
    token.startsWith('$DEVIN_PROJECT_DIR/') ||
    token.startsWith('${GEMINI_PROJECT_DIR}/') ||
    token.startsWith('$GEMINI_PROJECT_DIR/') ||
    token.startsWith('${COMMANDCODE_PROJECT_DIR}/') ||
    token.startsWith('$COMMANDCODE_PROJECT_DIR/') ||
    token.startsWith('${COMMANDCODE_CWD}/') ||
    token.startsWith('$COMMANDCODE_CWD/') ||
    token.includes('/')
  );
}

function resolvesPathToken(token: string, ctx: ScanContext): boolean | null {
  const value = pathValue(token).replace(/\\/g, '/');
  if (!isRepositoryPath(value)) return null;
  const normalized = value.replace(/^\.\//, '');
  const stripped = normalized
    .replace(/^\$\{(?:(?:CLAUDE|DEVIN|GEMINI)_PROJECT_DIR|COMMANDCODE_(?:PROJECT_DIR|CWD))\}\//, '')
    .replace(/^\$(?:(?:CLAUDE|DEVIN|GEMINI)_PROJECT_DIR|COMMANDCODE_(?:PROJECT_DIR|CWD))\//, '')
    .replace(/^\.\//, '');
  if (/(^|\/)node_modules\/\.bin\//.test(stripped)) return true;

  const candidates = new Set([normalized, stripped]);
  const rootName = path.basename(ctx.root);
  for (const candidate of [...candidates]) {
    if (candidate.startsWith(`${rootName}/`)) candidates.add(candidate.slice(rootName.length + 1));
  }
  return [...candidates].some((candidate) => ctx.has(candidate));
}

export function hookCommandPathsResolve(
  invocations: HookCommandInvocation[],
  ctx: ScanContext,
): { validated: number; missing: string[] } {
  const missing: string[] = [];
  let validated = 0;
  for (const invocation of invocations) {
    for (const token of invocationPathValues(invocation)) {
      const resolved = resolvesPathToken(token, ctx);
      if (resolved === null) continue;
      validated += 1;
      if (!resolved) missing.push(pathValue(token));
    }
  }
  return { validated, missing };
}
