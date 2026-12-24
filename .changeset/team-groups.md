---
'harness-score': minor
---

Team mode can group repositories by team. `--teams teams.json` reads `{"teams": {"Payments": ["api", "ledger"]}}` (repository folder names) and adds a per-team average, lowest level and level spread to the terminal, Markdown and JSON reports. Repositories listed under no team appear as "Unassigned", and a listed name that was not scanned is flagged. `groupTeamReport` and `readTeamsFile` are exported.
