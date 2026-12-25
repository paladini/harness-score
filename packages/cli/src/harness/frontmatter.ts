import { parseFrontmatter } from '../util.js';
import type { HarnessArtifact } from './collectors.js';
import type { ToolId } from './registry.js';

function isClaudeRulesPath(path: string): boolean {
  return /(^|\/)\.claude\/rules\//.test(path);
}

/**
 * Rules that a tool auto-loads without requiring any frontmatter:
 * Continue loads everything under .continue/rules/, Claude Code loads
 * `.claude/rules/*.md`, and nested context files (AGENTS.md/CLAUDE.md/GEMINI.md
 * in subdirectories) are loaded by directory scope with no metadata at all.
 */
function autoLoadsWithoutFrontmatter(path: string, toolId: ToolId, content: string | null): boolean {
  if (toolId === 'continue' && /(^|\/)\.continue\/rules\//.test(path)) return true;
  if (toolId === 'claude-code' && isClaudeRulesPath(path)) return true;
  if (toolId === 'zed' && /(^|\/)\.rules$/.test(path)) return true;
  if (toolId === 'devin' && /(^|\/)(?:\.devin\/global_rules\.md|AGENT(?:S(?:\.local)?)?\.md)$/.test(path))
    return true;
  if (toolId === 'windsurf' && /(^|\/)(?:\.windsurfrules|\.windsurf\/global_rules\.md)$/.test(path))
    return true;
  if (
    toolId === 'cline' &&
    !parseFrontmatter(content ?? '') &&
    /(^|\/)(?:\.clinerules(?:\/[^/]+\.md)?|\.cline\/rules\/[^/]+\.md)$/.test(path)
  )
    return true;
  if (toolId === 'copilot' && path === '.github/copilot-instructions.md') return true;
  // Kiro steering defaults to `inclusion: always` without front matter; Grok Build
  // strips rule front matter and loads every .grok/rules/*.md file.
  if (toolId === 'kiro' && !parseFrontmatter(content ?? '')) return true;
  if (toolId === 'grok-build') return true;
  // Junie loads every .junie/rules/*.md and legacy .junie/guidelines/ file; no front matter contract.
  if (toolId === 'junie') return true;
  // Kilo Code rules are plain Markdown loaded from .kilo/rules/ (and legacy .kilocode/rules/).
  if (toolId === 'kilo') return true;
  return /\/(AGENT|AGENTS|AGENTS\.local|CLAUDE|GEMINI)\.md$/.test(path);
}

/** True when Claude rule frontmatter declares path-scoped `paths` (string or YAML list). */
function claudeRuleHasPaths(content: string | null): boolean {
  if (!content) return false;
  const fm = parseFrontmatter(content);
  if (fm?.paths !== undefined && fm.paths.trim().length > 0) return true;
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return false;
  const lines = match[1]!.split(/\r?\n/);
  let inPathsList = false;
  for (const line of lines) {
    if (/^paths\s*:\s*.+/.test(line) && !/^paths\s*:\s*$/.test(line)) {
      return true;
    }
    if (/^paths\s*:\s*$/.test(line)) {
      inPathsList = true;
      continue;
    }
    if (inPathsList) {
      if (/^\s*-\s+\S/.test(line)) return true;
      if (/^\S/.test(line)) inPathsList = false;
    }
  }
  return false;
}

function claudeRuleIsAlwaysOn(path: string, content: string | null): boolean {
  if (!isClaudeRulesPath(path)) return false;
  return !claudeRuleHasPaths(content);
}

/** CTX-04: rule has usable activation metadata for its tool. */
export function ruleHasValidFrontmatter(path: string, toolId: ToolId, content: string | null): boolean {
  if (autoLoadsWithoutFrontmatter(path, toolId, content)) return true;
  const fm = content ? parseFrontmatter(content) : null;
  if (!fm) return false;

  switch (toolId) {
    case 'cursor':
      return fm.description !== undefined || fm.alwaysApply !== undefined || fm.globs !== undefined;
    case 'windsurf':
      return fm.description !== undefined || fm.trigger !== undefined;
    case 'cline':
      return fm.paths !== undefined && fm.paths.trim().length > 0;
    case 'copilot':
      return fm.applyTo !== undefined && fm.applyTo.trim().length > 0;
    case 'devin':
      return fm.trigger !== undefined || fm.globs !== undefined || fm.description !== undefined;
    case 'continue':
      return true;
    case 'kiro':
      return fm.inclusion !== undefined || fm.description !== undefined;
    case 'antigravity':
      return fm.description !== undefined || fm.trigger !== undefined || fm.globs !== undefined;
    default:
      return fm.description !== undefined;
  }
}

const ALWAYS_ON_TRIGGERS = new Set(['always on', 'always_on', 'always-on']);

function isGlobLike(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (ALWAYS_ON_TRIGGERS.has(v.toLowerCase())) return false;
  return v.includes('*') || v.includes('?') || v.includes('/') || v.includes('.');
}

/** CTX-05: rule is scoped to part of the tree (not blanket always-on). */
export function ruleIsScoped(
  path: string,
  toolId: ToolId,
  content: string | null,
  allRules: HarnessArtifact[],
): boolean {
  // Nested context files apply only to their subtree — scoped by construction.
  if (/\/(AGENTS|CLAUDE|GEMINI)\.md$/.test(path) && !/(^|\/)\.claude\/(CLAUDE|AGENTS)\.md$/.test(path)) {
    return true;
  }
  if (/\/(AGENT|AGENTS|AGENTS\.local)\.md$/.test(path)) return true;
  const fm = content ? parseFrontmatter(content) : null;

  switch (toolId) {
    case 'cursor':
      return Boolean(fm?.globs);
    case 'windsurf':
      return Boolean(fm?.trigger && isGlobLike(fm.trigger));
    case 'cline':
      return Boolean(fm?.paths && fm.paths.trim().length > 2);
    case 'copilot':
      return Boolean(fm?.applyTo && isGlobLike(fm.applyTo));
    case 'claude-code':
      return isClaudeRulesPath(path) && claudeRuleHasPaths(content);
    case 'continue': {
      const continueRules = allRules.filter((r) => r.toolId === 'continue');
      return continueRules.length > 1;
    }
    case 'antigravity':
      return Boolean(fm?.globs || (fm?.trigger && isGlobLike(fm.trigger)));
    case 'devin':
      return Boolean(fm?.trigger === 'glob' || (fm?.globs && isGlobLike(fm.globs)));
    case 'kiro':
      return fm?.inclusion === 'fileMatch' && fm.fileMatchPattern !== undefined;
    case 'zed':
    case 'grok-build':
    case 'junie':
    case 'kilo':
      return false;
    default:
      return false;
  }
}

export function countRuleScopes(rules: HarnessArtifact[], read: (p: string) => string | null) {
  let scoped = 0;
  let alwaysOn = 0;
  for (const rule of rules) {
    const content = read(rule.path);
    const fm = content ? parseFrontmatter(content) : null;
    if (!fm) {
      if (ruleIsScoped(rule.canonicalPath, rule.toolId, content, rules) || rule.toolId === 'continue') {
        scoped += 1;
      } else if (
        claudeRuleIsAlwaysOn(rule.canonicalPath, content) ||
        rule.toolId === 'kiro' ||
        rule.toolId === 'grok-build' ||
        rule.toolId === 'junie' ||
        rule.toolId === 'kilo'
      ) {
        alwaysOn += 1;
      }
      continue;
    }
    if (ruleIsScoped(rule.canonicalPath, rule.toolId, content, rules)) {
      scoped += 1;
    } else if (
      (rule.toolId === 'cursor' && (fm.alwaysApply ?? '').toLowerCase() === 'true') ||
      (rule.toolId === 'windsurf' && fm.trigger && ALWAYS_ON_TRIGGERS.has(fm.trigger.trim().toLowerCase())) ||
      (rule.toolId === 'kiro' && (fm.inclusion ?? 'always') === 'always') ||
      rule.toolId === 'grok-build' ||
      rule.toolId === 'junie' ||
      rule.toolId === 'kilo' ||
      claudeRuleIsAlwaysOn(rule.canonicalPath, content)
    ) {
      alwaysOn += 1;
    }
  }
  return { scoped, alwaysOn };
}
