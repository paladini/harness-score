---
"harness-score": patch
---

**Adding another tool's hooks can no longer lower HKS-03 or HKS-04.** When several hook configurations sit at the same depth, the scanner now prefers the one that covers a gate (HKS-03) and a feedback hook (HKS-04) before the one with the most events. Before, a Gemini CLI, Kiro, Antigravity or Cline config with more events but no gate could replace a Claude Code config that had one. Kiro keeps one hook per file in `.kiro/hooks/`, so the valid files of that folder are now scored together as one configuration, without `ignored-hook-config` warnings. Repositories with a single hook configuration score the same as before; a repository whose second configuration covers a check the first one missed can only go up.
