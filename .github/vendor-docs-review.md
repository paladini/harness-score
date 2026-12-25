<!--
  Body of the monthly "Vendor docs review" issue, opened by
  .github/workflows/vendor-docs-review.yml on the 1st of each month.
  Edit this file to change the checklist; the next issue picks it up.
  scripts/vendor-docs.test.mjs fails when a tool id in
  packages/cli/src/harness/registry.ts has no `tool-id` entry here.
-->

Vendor docs move fast: Cursor became Grok Build and Windsurf became Devin Desktop within six months. Once a month, re-read each tool's official customization docs and compare them with what the scanner reads.

**What to compare against**

- `packages/cli/src/harness/registry.ts`: path specs per tool and kind (rules, skills, commands, subagents, hooks, MCP)
- `docs/guide/multi-harness.md`: the public support matrix (all five locales), generated from the registry by `npm run docs:matrix`
- `README.md` and `packages/cli/README.md`: tool names and the support claim

**How to work it**

1. For each tool, open its pages and note new, renamed or removed project paths, hook events and file formats.
2. Use the official docs or upstream source only, not blog posts. Separate user-authored config (the scanner should read it) from generated runtime state (it should ignore it).
3. When a page still matches, bump `verifiedOn` (or `VERIFIED`) for its path specs in `registry.ts` and run `npm run docs:matrix`, so the matrix shows the new check date. When a vendor moves a page, update `doc.source` the same way.
4. Open one issue per real gap and link it here. A rename or wrong matrix row is a docs fix; a new path is a scanner change with a changeset.
5. Tick the tool when done, then close this issue with a one-line summary ("no changes" is a valid result).

The CLI itself stays offline and deterministic: this review is a maintenance process, not a runtime check.

## Supported tools

- [ ] Claude Code (`claude-code`): [.claude directory](https://code.claude.com/docs/en/claude-directory.md), [settings](https://code.claude.com/docs/en/settings)
- [ ] GitHub Copilot (`copilot`): [customization cheat sheet](https://docs.github.com/en/copilot/reference/customization-cheat-sheet)
- [ ] Devin Local, incl. legacy Windsurf (`devin`, `windsurf`): [customizations](https://docs.devin.ai/desktop/devin-local/customizations)
- [ ] Cursor / Grok Build (`cursor`, `grok-build`): [rules](https://docs.grok.com/build/agents-window/rules.md), [settings reference](https://docs.grok.com/build/settings/reference.md), [project rules](https://docs.grok.com/build/features/project-rules.md), [skills](https://docs.grok.com/build/features/skills-plugins-marketplaces.md)
- [ ] Codex (`codex`): [rules](https://learn.chatgpt.com/docs/agent-configuration/rules), [subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents.md), [hooks](https://learn.chatgpt.com/docs/hooks), [advanced config](https://learn.chatgpt.com/docs/config-file/config-advanced)
- [ ] OpenCode (`opencode`): [agents](https://opencode.ai/docs/agents/), [commands](https://opencode.ai/docs/commands), [plugins](https://opencode.ai/docs/plugins/)
- [ ] Continue (`continue`): [check file reference](https://docs.continue.dev/checks/reference)
- [ ] Zed (`zed`): [instructions](https://zed.dev/docs/ai/instructions.md), [skills](https://zed.dev/docs/ai/skills.md)
- [ ] Antigravity (`antigravity`): [rules](https://antigravity.google/docs/rules.md), [skills](https://www.antigravity.google/docs/skills), [hooks](https://antigravity.google/docs/hooks?tab=ide)
- [ ] Cline (`cline`): [customization overview](https://docs.cline.bot/customization/overview), [rules](https://docs.cline.bot/customization/cline-rules)
- [ ] Gemini CLI (`gemini-cli`): [hooks](https://geminicli.com/docs/hooks/), [subagents](https://www.geminicli.com/docs/core/subagents), [skills](https://geminicli.com/docs/cli/skills/), [custom commands](https://geminicli.com/docs/cli/custom-commands/), [GEMINI.md](https://geminicli.com/docs/cli/gemini-md)
- [ ] Kiro (`kiro`): [configuration](https://kiro.dev/docs/configuration/), [steering](https://kiro.dev/docs/steering/), [hooks](https://kiro.dev/docs/hooks/), [custom agents](https://kiro.dev/docs/custom-agents/), [skills](https://kiro.dev/docs/skills/), [workflows](https://kiro.dev/docs/workflows/)
- [ ] JetBrains Junie (`junie`): [guidelines](https://junie.jetbrains.com/docs/guidelines-and-memory.html), [skills](https://junie.jetbrains.com/docs/agent-skills.html), [slash commands](https://junie.jetbrains.com/docs/custom-slash-commands.html), [subagents](https://junie.jetbrains.com/docs/junie-cli-subagents.html), [MCP](https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html), [hooks](https://junie.jetbrains.com/docs/junie-cli-hooks.html)
- [ ] Kilo Code (`kilo`): [custom rules](https://kilo.ai/docs/customize/custom-rules), [skills](https://kilo.ai/docs/customize/skills), [workflows](https://kilo.ai/docs/customize/workflows), [custom subagents](https://kilo.ai/docs/customize/custom-subagents), [MCP](https://kilo.ai/docs/automate/mcp/using-in-kilo-code), [plugins](https://kilo.ai/docs/automate/extending/plugins)
- [ ] Command Code (`commandcode`): [memory](https://commandcode.ai/docs/memory), [skills](https://commandcode.ai/docs/skills), [slash commands](https://commandcode.ai/docs/reference/slash-commands), [agents](https://commandcode.ai/docs/agents), [hooks](https://commandcode.ai/docs/hooks)

## Tracked, not yet supported

None right now. Add a tool here when users ask for it and its docs describe project files.

When a tool here becomes supported, move it up and add its registry id in backticks. A dead link is a finding too: replace it with the vendor's current page.
