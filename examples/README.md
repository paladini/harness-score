# Aggregate local reports

This example summarizes recurring failed checks from complete, repository-only
JSON reports. Run the same Harness Score version against each repository and
save the reports locally, then pass their paths to Node.js:

```sh
npx harness-score /path/to/service-a --json > service-a.json
npx harness-score /path/to/service-b --json > service-b.json
node examples/aggregate-reports.mjs service-a.json service-b.json
```

The script groups reports by tool version, preset, and check catalog including
point values and severity. It never combines different groups. It skips scans
without explicit complete maturity and effective verdicts, older reports lacking
required metadata, malformed catalogs, and unreadable JSON. Review skipped files
before interpreting results. Each input is counted once; avoid passing duplicate reports.

Counts show failed applicable checks, not repository quality, agent performance,
or individual productivity. Reports and their paths can contain sensitive
information: keep them in a location appropriate for your team. The example
reads local files only; it does not transmit reports or execute repository code.
