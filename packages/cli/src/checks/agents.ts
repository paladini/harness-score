import { collectSubagents, summarizeArtifacts } from '../harness/index.js';
import type { Check, ScanContext } from '../types.js';
import { parseFrontmatter, parseTomlTopLevelStrings } from '../util.js';

function agentPaths(ctx: ScanContext): string[] {
  return collectSubagents(ctx).map((a) => a.path);
}

/** Markdown agents carry name/description in frontmatter; Codex TOML agents as top-level keys. */
function agentMetadata(file: string, content: string): Record<string, string> | null {
  return file.endsWith('.toml') ? parseTomlTopLevelStrings(content) : parseFrontmatter(content);
}

export const agentChecks: Check[] = [
  {
    id: 'AGT-01',
    dimension: 'skills',
    title: 'Custom subagent defined',
    points: 3,
    remediation:
      'Create a subagent definition (.cursor/agents/, .claude/agents/, .opencode/agents/, or .codex/agents/*.toml) for a purpose-built delegate (planning, review, release…).',
    run(ctx) {
      const agents = collectSubagents(ctx);
      return agents.length > 0
        ? { passed: true, evidence: summarizeArtifacts(agents, 'subagent(s)') }
        : {
            passed: false,
            evidence:
              'No subagent files found (.cursor/agents, .claude/agents, .opencode/agents, .codex/agents, or plugin agents/).',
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
      const invalid = agents.filter((a) => {
        const content = ctx.read(a);
        const fm = content ? agentMetadata(a, content) : null;
        return !(fm?.name && fm.description);
      });
      return invalid.length === 0
        ? { passed: true, evidence: `All ${agents.length} subagent(s) declare name and description.` }
        : {
            passed: false,
            evidence: `Subagents missing name/description: ${invalid.join(', ')}`,
          };
    },
  },
];
