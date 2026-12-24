/**
 * Repository text (hook commands, script bodies, command output) is shown to the person who is deciding
 * whether to run it, so it must not be able to rewrite the screen: no escape codes, carriage returns,
 * bidirectional overrides or extra lines. Newlines are shown as `\n`, other controls are dropped.
 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching control characters is the point
const CONTROLS =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/** One line of safe text, at most `max` characters. */
export function safeText(value: unknown, max = 200): string {
  const text = String(value)
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/\t/g, ' ')
    .replace(CONTROLS, '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Several lines of safe text (command output): each line sanitized on its own, line count capped. */
export function safeLines(value: string, maxLines = 8, maxWidth = 200): string[] {
  return value
    .replace(/\r\n|\r/g, '\n')
    .split('\n')
    .slice(-maxLines)
    .map((line) => safeText(line, maxWidth));
}
