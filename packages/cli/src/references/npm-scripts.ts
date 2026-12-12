import type { NpmScriptReference, ScanContext } from '../types.js';
import { findOperationalDocuments } from './documents.js';
import { positionWithin, scanMarkdown, type TextSpan } from './markdown.js';

/**
 * Compare literal npm commands with the root manifest, never running npm.
 * This is an inventory of manifest declarations, not proof that a command
 * will run in the intended package or that a code example is an instruction.
 */
export function findNpmScriptReferences(ctx: ScanContext): NpmScriptReference[] {
  const manifestText = ctx.read('package.json');
  let scripts: Record<string, unknown> | null = null;
  if (manifestText !== null) {
    try {
      const manifest: unknown = JSON.parse(manifestText);
      if (manifest && typeof manifest === 'object' && !Array.isArray(manifest)) {
        const value = (manifest as Record<string, unknown>).scripts;
        if (value === undefined) scripts = {};
        else if (value && typeof value === 'object' && !Array.isArray(value)) {
          scripts = value as Record<string, unknown>;
        }
      }
    } catch {
      // A missing, unreadable, or invalid manifest cannot establish absence.
    }
  }

  const occurrences: NpmScriptReference[] = [];
  for (const document of findOperationalDocuments(ctx)) {
    if (document.scope !== 'operational' || document.kind !== 'context-instruction') continue;
    if (document.path.includes('/')) continue;
    const content = ctx.read(document.path);
    if (content === null) continue;
    const lines = content.split(/\r\n|\r|\n/);

    const isExampleMention = (position: { line: number; column: number }): boolean => {
      const lineIndex = position.line - 1;
      const prefix = (lines[lineIndex] ?? '').slice(0, position.column - 1).replace(/`+\s*$/, '');
      if (/\b(?:examples?|sample|for example|e\.g\.)\b/i.test(prefix)) return true;
      const previous = lines
        .slice(Math.max(0, lineIndex - 4), lineIndex)
        .reverse()
        .find((line) => line.trim() !== '' && !/^```/.test(line.trim()));
      return (
        previous !== undefined &&
        /^\s*(?:#{1,6}\s*)?(?:examples?|sample)(?:\s+commands?)?\s*:?[ \t]*$/i.test(previous)
      );
    };

    const hasWorkingDirectoryContext = (position: { line: number; column: number }): boolean => {
      const lineIndex = position.line - 1;
      const line = lines[lineIndex] ?? '';
      const prefix = line.slice(0, position.column - 1);
      const previous = lines[lineIndex - 1] ?? '';
      const nearby = `${/\bnpm\s+run\b/i.test(previous) ? '' : previous}\n${prefix}`;
      const pathCue =
        /\b(?:from|in|inside|under|within)\s+(?:(?:the|a)\s+)?[`"'./\w-]*[/\\][\w./\\-]+|\bcd\s+(?:to\s+)?[`"'./\w-]+/i.test(
          line,
        );
      return /\b(?:working directory|workspace|subdirectory)\b/i.test(nearby) || pathCue;
    };

    const hasExecutionInstruction = (position: { line: number; column: number }): boolean => {
      const lineIndex = position.line - 1;
      const prefix = (lines[lineIndex] ?? '').slice(0, position.column - 1);
      const previous = lines
        .slice(Math.max(0, lineIndex - 4), lineIndex)
        .reverse()
        .find((line) => line.trim() !== '' && !/^```/.test(line.trim()));
      const context = `${previous ?? ''} ${prefix}`;
      return /\b(?:run|execute|invoke)\s+(?:(?:the|this|following|these)\s+)*(?:command|commands|script|scripts)\b/i.test(
        context,
      );
    };

    const inspect = (span: TextSpan, contextPosition = span.position, inCodeBlock = false) => {
      const matches = [...span.text.matchAll(/\bnpm\s+run\s+([^\s;&|<>]+)/g)];
      for (const [index, match] of matches.entries()) {
        const script = match[1]!;
        const start = match.index ?? 0;
        const end = matches[index + 1]?.index ?? span.text.length;
        const prefix = span.text.slice(0, start);
        const suffix = span.text.slice(start + match[0].length, end);
        const hasShellOperators = /(?:&&|\|\||[;|])/.test(prefix + suffix);
        const hasArguments = suffix.trim() !== '';
        const isLiteralScript = /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]*$/.test(script);

        let state: NpmScriptReference['state'] = 'not-evaluable';
        let evidence = 'The root package.json is unavailable or invalid.';
        if (isExampleMention(contextPosition)) {
          evidence =
            'This mention is marked as an example; manifest presence does not establish that it should be run.';
        } else if (hasWorkingDirectoryContext(contextPosition)) {
          evidence = 'The intended working directory is unclear; only the root package.json is inspected.';
        } else if (inCodeBlock && !hasExecutionInstruction(contextPosition)) {
          evidence = 'A code block without an explicit instruction to run it is not evaluable.';
        } else if (!isLiteralScript || hasArguments || hasShellOperators) {
          evidence =
            'A dynamic target, flags, arguments, or shell operators make this command not evaluable from the manifest alone.';
        } else if (script === 'env') {
          evidence =
            'npm provides a built-in env command; manifest-only checking cannot determine its behavior.';
        } else if (scripts !== null) {
          if (Object.hasOwn(scripts, script) && typeof scripts[script] !== 'string') {
            evidence = 'The script value in the root package.json is not a string.';
          } else if (Object.hasOwn(scripts, script)) {
            state = 'declared';
            evidence = `Script ${script} is declared in the root package.json.`;
          } else {
            state = 'not-declared';
            evidence = `Script ${script} is not declared in the root package.json.`;
          }
        }
        occurrences.push({
          sourceArtifact: document.path,
          position: positionWithin(span, start + match[0].search(/\S/)),
          script,
          state,
          evidence,
        });
      }
    };

    for (const node of scanMarkdown(content)) {
      if (node.type === 'inline-code') inspect(node.content, node.position);
      if (node.type === 'code-block') for (const line of node.lines) inspect(line, line.position, true);
    }
  }
  return occurrences;
}
