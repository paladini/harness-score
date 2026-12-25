/**
 * Repository text (hook commands, script bodies, command output) is shown to the person who is deciding
 * whether to run it, so it must not be able to rewrite the screen: no escape codes, carriage returns,
 * bidirectional overrides or extra lines. Newlines are shown as `\n`, other controls are dropped.
 */
/** Characters that can move the cursor, recolor, or reorder text: C0/C1 controls, zero-width and bidi marks. */
function isUnsafe(code: number): boolean {
  return (
    code <= 0x08 ||
    code === 0x0b ||
    code === 0x0c ||
    (code >= 0x0e && code <= 0x1f) ||
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

function stripUnsafe(text: string): string {
  let out = '';
  for (const ch of text) if (!isUnsafe(ch.codePointAt(0)!)) out += ch;
  return out;
}

/** One line of safe text, at most `max` characters. */
export function safeText(value: unknown, max = 200): string {
  const text = String(value)
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/\t/g, ' ');
  const clean = stripUnsafe(text);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** Several lines of safe text (command output): each line sanitized on its own, line count capped. */
export function safeLines(value: string, maxLines = 8, maxWidth = 200): string[] {
  return value
    .replace(/\r\n|\r/g, '\n')
    .split('\n')
    .slice(-maxLines)
    .map((line) => safeText(line, maxWidth));
}
