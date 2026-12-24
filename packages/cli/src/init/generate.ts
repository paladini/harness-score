import type { DetectedCommand, RepoFacts } from './facts.js';

export interface GeneratedFile {
  path: string;
  content: string;
  /** Why this file exists: the facts it was built from. Shown in the preview. */
  basis: string[];
}

export interface NotGenerated {
  path: string;
  reason: string;
}

export interface GenerationPlan {
  files: GeneratedFile[];
  notGenerated: NotGenerated[];
}

const COMMAND_ORDER: DetectedCommand['label'][] = ['Install', 'Build', 'Test', 'Lint', 'Typecheck', 'Format'];

function agentsMd(facts: RepoFacts): GeneratedFile | null {
  const commands = COMMAND_ORDER.flatMap((label) => facts.commands.filter((c) => c.label === label));
  const lines: string[] = [`# ${facts.name}`, ''];
  if (facts.description) lines.push(facts.description, '');
  if (commands.length === 0 && facts.directories.length === 0 && facts.notes.length === 0) return null;

  if (commands.length > 0) {
    lines.push('## Commands', '');
    for (const c of commands) lines.push(`- ${c.label}: \`${c.command}\``);
    lines.push('');
    const gates = commands.filter((c) => c.label === 'Test' || c.label === 'Lint' || c.label === 'Typecheck');
    if (gates.length > 0) {
      lines.push(
        '## Before you finish',
        '',
        `Run ${gates.map((c) => `\`${c.command}\``).join(', ')} and fix what fails. Do not report work as done while they fail.`,
        '',
      );
    }
  }
  if (facts.directories.length > 0) {
    lines.push('## Layout', '');
    for (const d of facts.directories)
      lines.push(d.role ? `- \`${d.name}/\`: ${d.role}` : `- \`${d.name}/\``);
    lines.push('');
  }
  if (facts.notes.length > 0) {
    lines.push('## Conventions', '');
    for (const note of facts.notes) lines.push(`- ${note}`);
    lines.push('');
  }
  const basis = [...new Set(commands.map((c) => c.source))];
  if (facts.directories.length > 0) basis.push('top-level directories');
  return { path: 'AGENTS.md', content: `${lines.join('\n').trimEnd()}\n`, basis };
}

function claudeSettings(facts: RepoFacts, gitRepo: boolean): GeneratedFile | null {
  const deny: string[] = [];
  const basis: string[] = [];
  if (gitRepo) {
    deny.push('Bash(git push --force:*)', 'Bash(git push -f:*)');
    basis.push('a .git directory (force pushes rewrite shared history)');
  }
  if (facts.hasEnvFiles) {
    deny.push('Read(./.env)', 'Read(./.env.*)');
    basis.push('committed-looking .env files (secrets stay out of the agent context)');
  }
  const settings: Record<string, unknown> = {};
  if (deny.length > 0) settings.permissions = { deny };
  // Lint only: a formatter script may rewrite the whole repository after every single edit.
  const feedback = facts.commands.find((c) => c.label === 'Lint');
  if (feedback) {
    settings.hooks = {
      PostToolUse: [
        { matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: feedback.command }] },
      ],
    };
    basis.push(`${feedback.label.toLowerCase()} command \`${feedback.command}\` (${feedback.source})`);
  }
  if (Object.keys(settings).length === 0) return null;
  return { path: '.claude/settings.json', content: `${JSON.stringify(settings, null, 2)}\n`, basis };
}

/** Decide which files to generate from detected facts. A file with nothing real to say is not generated. */
export function planGeneration(facts: RepoFacts, gitRepo: boolean): GenerationPlan {
  const files: GeneratedFile[] = [];
  const notGenerated: NotGenerated[] = [];
  const agents = agentsMd(facts);
  if (agents) files.push(agents);
  else
    notGenerated.push({
      path: 'AGENTS.md',
      reason: 'no build, test or layout facts were detected to write down',
    });
  const settings = claudeSettings(facts, gitRepo);
  if (settings) files.push(settings);
  else {
    notGenerated.push({
      path: '.claude/settings.json',
      reason:
        'no linter, no .env file and no git repository were detected, so there is nothing real to gate or run',
    });
  }
  return { files, notGenerated };
}
