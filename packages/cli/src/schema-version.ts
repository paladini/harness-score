/**
 * Version of the JSON contract: the shape of every `--json` document this CLI prints.
 *
 * It is an integer carried in each document as `schemaVersion`. It changes only when a change would break a
 * consumer written against the previous shape (a field removed, renamed or retyped, or its meaning changed).
 * Adding a field never changes it. See docs/guide/json-contract.md.
 */
export const SCHEMA_VERSION = 1 as const;

/** Base URL under which the JSON Schemas of one contract version are published. */
export const SCHEMA_BASE_URL: string = `https://paladini.github.io/harness-score/schemas/v${SCHEMA_VERSION}`;

/** The `schemaVersion` of a parsed document when it is newer than this tool understands, else null. */
export function newerSchemaVersion(value: unknown): number | null {
  const version = (value as { schemaVersion?: unknown } | null)?.schemaVersion;
  return typeof version === 'number' && Number.isInteger(version) && version > SCHEMA_VERSION
    ? version
    : null;
}

/** Message for a baseline written by a newer tool. */
export function newerSchemaMessage(file: string, version: number): string {
  return (
    `${file} was written by a newer harness-score (schemaVersion ${version}; this one reads ${SCHEMA_VERSION}). ` +
    'Upgrade harness-score or regenerate the baseline.'
  );
}
