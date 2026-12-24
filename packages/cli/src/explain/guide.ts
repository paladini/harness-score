/**
 * Per-check guidance that no check can derive from its own code: why a failing check hurts an agent, and a
 * paste-ready instruction that fixes it. Both are templates, not model output, and identical on every run.
 * What a check looks for and which files count is read from the English documentation instead
 * (catalog.generated.ts), so the two cannot drift.
 * @module
 */

export interface CheckGuide {
  /** One or two sentences: what goes wrong for an AI coding agent when the check fails. */
  why: string;
  /** Imperative, self-contained instruction an agent or a person can follow without further context. */
  fix: string;
}

export const CHECK_GUIDES: Record<string, CheckGuide> = {
  'CTX-01': {
    why: 'AGENTS.md (or CLAUDE.md, GEMINI.md) is the first file an agent reads. Without it the agent guesses how to build, test and behave in your repository.',
    fix: 'Create AGENTS.md at the repository root. Say what the project is, give the exact build, test and lint commands, list the code conventions, and name the paths the agent must never touch.',
  },
  'CTX-02': {
    why: 'A stub context file gives the agent nothing to act on, so it falls back to guessing, which is the same as having no file.',
    fix: 'Expand AGENTS.md to at least 20 meaningful lines and 2 headings: project layout, build and test commands, conventions, and no-go zones. Prefer commands over descriptions.',
  },
  'CTX-03': {
    why: 'Scoped rules let you attach instructions to the part of the codebase they apply to, instead of loading everything into every request.',
    fix: 'Add one rule file for your AI tool (for example .cursor/rules/core.mdc or .claude/rules/core.md) holding the project non-negotiables, or add a nested AGENTS.md inside a subdirectory that has its own conventions.',
  },
  'CTX-04': {
    why: 'A rule without activation metadata may never load, or may load on every request. Either way the agent cannot decide when it applies.',
    fix: 'Add frontmatter to every rule file with a description and one activation field: globs, paths, applyTo, trigger or alwaysApply, whichever your tool reads.',
  },
  'CTX-05': {
    why: 'Every always-on rule is paid for in context on every request. When all rules are always-on, the instructions that matter compete with those that do not.',
    fix: 'Give each rule that only applies to some files a path scope (globs, paths or applyTo) and keep always-on only the few rules that apply everywhere.',
  },
  'CTX-06': {
    why: 'A rule of hundreds of lines crowds out the task context and gets skimmed, so its most important lines are the ones most likely to be ignored.',
    fix: 'Split every rule longer than 500 lines into focused, scoped rules, and move step-by-step procedures into a skill.',
  },
  'CTX-07': {
    why: 'The README is the other file agents read first. Without it they infer what the project is from file names.',
    fix: 'Add README.md at the repository root with a one-paragraph description, the install and run commands, and a link to the contributor docs.',
  },
  'CTX-08': {
    why: '.cursorrules is deprecated: newer tool versions may stop reading it, and it cannot be scoped to paths.',
    fix: 'Move the contents of .cursorrules into one or more files under .cursor/rules/ with frontmatter, then delete .cursorrules.',
  },
  'SKL-01': {
    why: 'A skill packages a procedure the agent loads on demand. Without skills every workflow has to live in always-on context or be re-explained in each prompt.',
    fix: 'Create a skill, for example .claude/skills/release/SKILL.md or .agents/skills/release/SKILL.md, with name and description frontmatter and the numbered steps of one workflow you repeat.',
  },
  'SKL-02': {
    why: 'The agent decides whether to load a skill from its name and description alone. A skill missing either is invisible to that decision.',
    fix: 'Add name and description to the frontmatter of every SKILL.md.',
  },
  'SKL-03': {
    why: 'Commands and workflows give you a deliberate entry point for work you trigger yourself, such as a release or a review, instead of retyping the prompt.',
    fix: 'Add a command or workflow file for your AI tool (for example .claude/commands/review.md or .cursor/commands/review.md) containing the prompt for one task you run often.',
  },
  'SKL-04': {
    why: 'A vague description ("helpers") never matches the moment the skill is needed, so the agent never loads it.',
    fix: 'Rewrite each skill description to at least 40 characters and start it with the trigger, for example "Use when preparing a release: ...".',
  },
  'AGT-01': {
    why: 'A purpose-built subagent keeps a noisy task, such as review or research, out of the main conversation and can be restricted to the tools it needs.',
    fix: 'Create a subagent definition (for example .claude/agents/reviewer.md) with name, description and the instructions of one delegate: planning, review or release.',
  },
  'AGT-02': {
    why: 'The parent agent decides whether to delegate from the subagent name and description alone.',
    fix: 'Add name and description to every subagent definition: frontmatter in Markdown agents, top-level keys in Codex TOML agents.',
  },
  'HKS-01': {
    why: 'Hooks are the one part of the harness that runs deterministically around the agent loop. Prose instructions are requests, hooks are facts.',
    fix: 'Create the hooks configuration your tool reads (for example .claude/settings.json with a hooks key, .cursor/hooks.json or .codex/hooks.json) and make sure it parses as JSON.',
  },
  'HKS-02': {
    why: 'A hook with an unknown shape is skipped by the tool, so the guardrail you believe is active is not.',
    fix: 'Declare at least one hook event with a valid handler (type and command or equivalent) and every metadata field your tool requires, such as the version in Cursor hooks.json.',
  },
  'HKS-03': {
    why: 'Without a gate, the only thing between the agent and a destructive command is its own judgement.',
    fix: 'Register a pre-execution gate hook (PreToolUse or the equivalent in your tool) that blocks destructive commands, or commit a declarative rule such as permissions.deny in .claude/settings.json.',
  },
  'HKS-04': {
    why: 'A feedback hook runs your formatter or linter after each edit, so the agent sees its mistakes inside the same session instead of at review time.',
    fix: 'Register a post-edit hook (PostToolUse or the equivalent in your tool) that runs the formatter and a quick lint on the files that changed.',
  },
  'HKS-05': {
    why: 'A hook that points at a missing script fails open on every machine but the author\u2019s, so the guardrail silently does nothing.',
    fix: 'Commit every script your hooks configuration references, or correct the path in the configuration.',
  },
  'SNS-01': {
    why: 'Tests are the strongest feedback an agent can run on its own work. Without a standard test command it cannot tell whether a change broke anything.',
    fix: 'Configure a test runner with a standard entry point (for example a "test" script in package.json, pytest, go test or cargo test) and document the command in AGENTS.md.',
  },
  'SNS-02': {
    why: 'A linter gives the agent instant, deterministic feedback on every edit, at no model cost.',
    fix: 'Add a linter configuration (for example eslint or biome, ruff, golangci-lint or rubocop) and a lint command, and document it in AGENTS.md.',
  },
  'SNS-03': {
    why: 'A type checker catches a whole class of agent mistakes before the code runs, for free.',
    fix: 'Enable static type checking: tsconfig.json with "strict": true for TypeScript, or mypy, pyright or ty for Python, with a command that runs it.',
  },
  'SNS-04': {
    why: 'Formatting noise in a diff hides the real change, and agents and humans then disagree about style in every review.',
    fix: 'Add an auto-formatter (prettier or biome, black or ruff format; gofmt and rustfmt are built in) with a command that formats the whole repository.',
  },
  'SNS-05': {
    why: 'A configured runner with no tests reports success it did not earn, so the agent trusts a green result that checks nothing.',
    fix: 'Write at least one real test file that exercises a core behaviour, in the location your runner discovers.',
  },
  'CI-01': {
    why: 'CI is the sensor that catches what slipped past local checks, on every push, including pushes the agent made without running anything.',
    fix: 'Add a CI pipeline file, for example .github/workflows/ci.yml, that runs on push and pull request.',
  },
  'CI-02': {
    why: 'If CI does not run the tests, an agent-authored change can merge without the strongest sensor ever firing.',
    fix: 'Add a CI step that runs the project test command, for example npm test, pytest or go test ./..., and make it required.',
  },
  'CI-03': {
    why: 'Lint and type checks are cheap sensors. Running them on every push keeps quality problems from piling up unseen.',
    fix: 'Add CI steps that run the linter and the type checker with the same commands you use locally.',
  },
  'CI-04': {
    why: 'Pre-commit checks give the earliest possible feedback, before a bad commit exists.',
    fix: 'Install pre-commit tooling (husky with lint-staged, pre-commit or lefthook) that runs the formatter and linter on staged files.',
  },
  'HYG-01': {
    why: 'Agents commit what they can see. Without a .gitignore, build output and local state end up in commits.',
    fix: 'Add a .gitignore that excludes dependencies, build output, local state and environment files.',
  },
  'HYG-02': {
    why: 'One careless git add can publish credentials. Ignoring environment files means an agent cannot stage them by accident.',
    fix: 'Add .env and .env.* to .gitignore, and keep a .env.example that is not ignored.',
  },
  'HYG-03': {
    why: 'An env file inside the agent working tree gets read into model context and can be committed.',
    fix: 'Remove committed .env files from the tree and from git history if they held real values, keep only .env.example, and rotate any secret that was committed.',
  },
  'HYG-04': {
    why: 'MCP configuration is loaded into every session and is usually committed, so an inline key is a leaked key.',
    fix: 'Replace every literal API key or token in your MCP configuration with an environment variable reference, and document the required variables in .env.example. Rotate any key that was committed.',
  },
  'HYG-05': {
    why: 'Without a license, others (and tools that audit dependencies) cannot tell whether they may use or contribute to the code.',
    fix: 'Add a LICENSE file with the license you intend, for example MIT or Apache-2.0.',
  },
  'HYG-06': {
    why: 'Harness files such as AGENTS.md, rules and hooks configuration are loaded into model context on every session, so a pasted credential is exposed every time.',
    fix: 'Remove API keys and tokens from AGENTS.md, rules and hook configuration, reference environment variables instead, and rotate any credential that was committed.',
  },
  'HYG-07': {
    why: 'Without a lockfile the agent installs whatever versions are newest today, so its tests may run against different dependencies than yours.',
    fix: 'Commit the lockfile that your package manager generates (package-lock.json, pnpm-lock.yaml, uv.lock, Cargo.lock and so on).',
  },
  'HYG-08': {
    why: 'Credentials written as environment references can be reviewed and shared safely; literals cannot.',
    fix: 'Write credential values in MCP configuration as ${ENV_VAR} references instead of literals.',
  },
};

/** Fix text for a check id, or undefined when the id is unknown. */
export function fixFor(id: string): string | undefined {
  return CHECK_GUIDES[id]?.fix;
}
