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
        `Run ${gates.map((c) => `\`${c.command}\``).join(', ')} and fix every failure your change causes. If one already failed before your change, say so instead of reporting it as passing, and do not rewrite unrelated code to silence it.`,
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

/** Files an AGENTS.md pointer can name: the ones that hold a complete set of instructions for one tool. */
const POINTER_TARGETS = ['CLAUDE.md', '.claude/CLAUDE.md', 'GEMINI.md'];

/** An AGENTS.md that only points to the instruction file the repository already has. */
function agentsPointer(target: string): GeneratedFile | null {
  if (!POINTER_TARGETS.includes(target)) return null;
  return {
    path: 'AGENTS.md',
    content: `# AGENTS.md\n\nThe project instructions for coding agents live in [${target}](${target}). Read that file first. This file only points to it, so the instructions have one source.\n`,
    basis: [`the existing ${target}, which already holds the instructions`],
  };
}

function claudeSettings(facts: RepoFacts, gitRepo: boolean): GeneratedFile | null {
  const deny: string[] = [];
  const basis: string[] = [];
  if (gitRepo) {
    deny.push('Bash(git push --force *)', 'Bash(git push -f *)');
    basis.push('a .git directory (force pushes rewrite shared history)');
  }
  if (facts.hasEnvFiles) {
    deny.push('Read(./.env)', 'Read(./.env.*)');
    basis.push('committed-looking .env files (secrets stay out of the agent context)');
  }
  const settings: Record<string, unknown> = {};
  if (deny.length > 0) settings.permissions = { deny };
  // Fast lint only: a formatter may rewrite the repository, and clippy or golangci-lint would stall every edit.
  const feedback = fastLint(facts);
  if (feedback) {
    settings.hooks = {
      PostToolUse: [
        { matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: feedback.command }] },
      ],
    };
    basis.push(
      `${feedback.label.toLowerCase()} command \`${feedback.command}\` (${feedback.source}); runs over the whole project after every edit`,
    );
  }
  if (Object.keys(settings).length === 0) return null;
  return { path: '.claude/settings.json', content: `${JSON.stringify(settings, null, 2)}\n`, basis };
}

/** Only a lint that finishes in about a second runs after every edit; compile-bound ones stay in the done-gate. */
const NO_FAST_LINT =
  'no fast single-linter command (Biome, oxlint, ESLint with --cache, ruff) was detected to run after edits';

function fastLint(facts: RepoFacts): DetectedCommand | undefined {
  return facts.commands.find((c) => c.label === 'Lint' && c.fast === true);
}

function cursorHooks(facts: RepoFacts): GeneratedFile | null {
  // Cursor gates need a script, so only the feedback hook can be written without inventing code.
  const lint = fastLint(facts);
  if (!lint) return null;
  const hooks = { version: 1, hooks: { afterFileEdit: [{ command: lint.command, timeout: 60 }] } };
  return {
    path: '.cursor/hooks.json',
    content: `${JSON.stringify(hooks, null, 2)}\n`,
    basis: [`lint command \`${lint.command}\` (${lint.source})`],
  };
}

function geminiSettings(facts: RepoFacts): GeneratedFile | null {
  const lint = fastLint(facts);
  if (!lint) return null;
  const settings = {
    hooks: {
      AfterTool: [
        {
          matcher: 'write_file|replace',
          hooks: [{ name: 'lint-after-edit', type: 'command', command: lint.command, timeout: 60000 }],
        },
      ],
    },
  };
  return {
    path: '.gemini/settings.json',
    content: `${JSON.stringify(settings, null, 2)}\n`,
    basis: [`lint command \`${lint.command}\` (${lint.source})`],
  };
}

function copilotHooks(facts: RepoFacts): GeneratedFile | null {
  const lint = fastLint(facts);
  if (!lint) return null;
  const hooks = {
    version: 1,
    hooks: {
      postToolUse: [
        {
          type: 'command',
          matcher: 'edit|create',
          bash: lint.command,
          powershell: lint.command,
          timeoutSec: 60,
        },
      ],
    },
  };
  return {
    path: '.github/hooks/lint-after-edit.json',
    content: `${JSON.stringify(hooks, null, 2)}\n`,
    basis: [`lint command \`${lint.command}\` (${lint.source})`],
  };
}

function codexRules(gitRepo: boolean): GeneratedFile | null {
  if (!gitRepo) return null;
  const rule = (flag: string) =>
    `prefix_rule(\n    pattern = ["git", "push", "${flag}"],\n    decision = "forbidden",\n    justification = "Force pushes rewrite shared history; push without ${flag} or ask a maintainer.",\n)\n`;
  return {
    path: '.codex/rules/default.rules',
    content: `# Codex execpolicy rules (Starlark). Most restrictive matching decision wins.\n${rule('--force')}\n${rule('-f')}`,
    basis: ['a .git directory (force pushes rewrite shared history)'],
  };
}

/** Decide which files to generate from detected facts. A file with nothing real to say is not generated. */
export function planGeneration(facts: RepoFacts, gitRepo: boolean): GenerationPlan {
  const files: GeneratedFile[] = [];
  const notGenerated: NotGenerated[] = [];
  // One source of truth: when CLAUDE.md (or GEMINI.md) already holds the instructions, AGENTS.md is only a
  // pointer to it, so tools that read AGENTS.md find the same text and nothing is written twice. A full AGENTS.md
  // beside it would hide the real file from the scanner, and Claude Code reads only CLAUDE.md when both exist.
  const existing = facts.contextFile !== null && facts.contextFile !== 'AGENTS.md' ? facts.contextFile : null;
  const agents = existing ? agentsPointer(existing) : agentsMd(facts);
  if (agents) files.push(agents);
  else
    notGenerated.push({
      path: 'AGENTS.md',
      reason: existing
        ? `${existing} already holds the project instructions and AGENTS.md cannot point to it`
        : 'no build, test or layout facts were detected to write down',
    });
  // Write for the tools the repository already uses; Claude Code is the default when none is visible.
  const tools: RepoFacts['tools'] = facts.tools.length > 0 ? facts.tools : ['claude'];
  const generators: Array<[string, GeneratedFile | null, string]> = [];
  if (tools.includes('claude')) {
    generators.push([
      '.claude/settings.json',
      claudeSettings(facts, gitRepo),
      'no linter, no .env file and no git repository were detected',
    ]);
  }
  if (tools.includes('cursor')) {
    generators.push(['.cursor/hooks.json', cursorHooks(facts), NO_FAST_LINT]);
  }
  if (tools.includes('codex')) {
    generators.push(['.codex/rules/default.rules', codexRules(gitRepo), 'no git repository was detected']);
  }
  if (tools.includes('gemini')) {
    generators.push(['.gemini/settings.json', geminiSettings(facts), NO_FAST_LINT]);
  }
  if (tools.includes('copilot')) {
    generators.push(['.github/hooks/lint-after-edit.json', copilotHooks(facts), NO_FAST_LINT]);
  }
  for (const [path, file, why] of generators) {
    if (file) files.push(file);
    else notGenerated.push({ path, reason: `${why}, so there is nothing real to gate or run` });
  }
  return { files, notGenerated };
}
