import { collectSubagents, summarizeArtifacts } from '../harness/index.js';
import type { Check, ScanContext } from '../types.js';
import { parseFrontmatter, parseTomlTopLevelStrings, safeJsonParse } from '../util.js';

function agentPaths(ctx: ScanContext): string[] {
  return collectSubagents(ctx).map((a) => a.path);
}

/** Markdown agents carry name/description in frontmatter; Codex TOML agents as top-level keys. */
function agentMetadata(file: string, content: string): Record<string, string> | null {
  return file.endsWith('.toml') ? parseTomlTopLevelStrings(content) : parseFrontmatter(content);
}

/**
 * Kiro agents may be JSON or Markdown, and the file path is the agent's name;
 * JetBrains Junie falls back to the file name when `name` is missing, and Kilo
 * Code always names an agent after its file. So
 * only a description is required there. Every other tool needs name + description.
 */
const FILENAME_IS_NAME = /(^|\/)\.(?:kiro|junie|kilo)\/agents\//;

function declaresNameAndDescription(file: string, content: string | null): boolean {
  if (!content) return false;
  const kiro = /(^|\/)\.kiro\/agents\//.test(file);
  if (kiro && file.endsWith('.json')) {
    const parsed = safeJsonParse(content);
    const description = (parsed as Record<string, unknown> | null)?.description;
    return typeof description === 'string' && description.trim().length > 0;
  }
  const fm = agentMetadata(file, content);
  return Boolean(fm?.description && (FILENAME_IS_NAME.test(file) || fm.name));
}

export const agentChecks: Check[] = [
  {
    id: 'AGT-01',
    dimension: 'skills',
    title: 'Custom subagent defined',
    points: 3,
    remediation:
      'Create a subagent definition (.cursor/agents/, .claude/agents/, .commandcode/agents/, .opencode/agents/, .codex/agents/*.toml, .gemini/agents/, .kiro/agents/, .junie/agents/, or .kilo/agents/) for a purpose-built delegate (planning, review, release…).',
    run(ctx) {
      const agents = collectSubagents(ctx);
      return agents.length > 0
        ? { passed: true, evidence: summarizeArtifacts(agents, 'subagent(s)') }
        : {
            passed: false,
            evidence:
              'No subagent files found (.cursor/agents, .claude/agents, .commandcode/agents, .opencode/agents, .codex/agents, .kiro/agents, .junie/agents, .kilo/agents, or plugin agents/).',
          };
    },
  },
  {
    id: 'AGT-02',
    dimension: 'skills',
    title: 'Subagents declare name and description',
    points: 2,
    remediation:
      'Add name and description to every subagent definition (frontmatter in Markdown agents, top-level keys in Codex TOML agents) — the parent agent decides whether to delegate from those two fields alone.',
    run(ctx) {
      const agents = agentPaths(ctx);
      if (agents.length === 0) {
        return { passed: false, evidence: 'No subagents found to validate.' };
      }
      const invalid = agents.filter((a) => !declaresNameAndDescription(a, ctx.read(a)));
      return invalid.length === 0
        ? { passed: true, evidence: `All ${agents.length} subagent(s) declare name and description.` }
        : {
            passed: false,
            evidence: `Subagents missing name/description: ${invalid.join(', ')}`,
          };
    },
  },
];
