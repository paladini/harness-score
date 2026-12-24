/**
 * Version of the JSON contract: the shape of every `--json` document this CLI prints.
 *
 * It is an integer carried in each document as `schemaVersion`. It changes only when a change would break a
 * consumer written against the previous shape (a field removed, renamed or retyped, or its meaning changed).
 * Adding a field never changes it. See docs/guide/json-contract.md.
 */
export const SCHEMA_VERSION = 1 as const;

/** Base URL under which the JSON Schemas of one contract version are published. */
export const SCHEMA_BASE_URL = `https://paladini.github.io/harness-score/schemas/v${SCHEMA_VERSION}`;
