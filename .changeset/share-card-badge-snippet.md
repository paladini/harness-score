---
'harness-score': minor
---

Make the score easy to share. `--card <file>` writes a 1200×630 SVG share card for your own repository (level, level name, score and the six dimensions) that follows the viewer's light or dark mode. `--badge-snippet` prints the README badge markdown and a ready-to-commit workflow that keeps the badge current, using the repository's `origin` remote when it is on GitHub. Both run locally: no network, no new dependencies. Also exported from the programmatic API as `renderCard` and `renderBadgeSnippet`.
