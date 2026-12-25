---
'harness-score': patch
---

The GitHub Action's sticky pull-request comment now shows how to fix each newly failing check (title, points and the fix) in a collapsible list, and is posted even when the run fails the `min-level` gate, with a line saying so. Before, a failing gate skipped the comment, and a base branch that could not be scanned or compared failed the whole job. The comment steps now never fail the job: if there is nothing to compare against, the comment is skipped and the gate result stands.
