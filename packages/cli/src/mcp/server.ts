import * as fs from 'node:fs';
import * as path from 'node:path';
import { McpHandler } from './protocol.js';

/** Longest accepted input line. Longer ones are dropped while they stream in, never buffered whole. */
export const MAX_LINE_BYTES = 1_048_576;

const NEWLINE = 0x0a;

/**
 * Serve MCP over stdio for one repository: newline-delimited JSON-RPC on stdin/stdout, logs on stderr.
 * Resolves when stdin ends, which is the client's shutdown signal.
 *
 * Input is read in chunks and counted, so a client that never sends a newline cannot grow memory past
 * `MAX_LINE_BYTES`: an oversized line is discarded up to its next newline and answered once with -32600.
 */
export function runMcpServer(
  rootArg: string,
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Promise<void> {
  const root = fs.realpathSync(path.resolve(rootArg));
  const handler = new McpHandler(root);
  const send = (message: unknown) => output.write(`${JSON.stringify(message)}\n`);
  const tooLarge = () =>
    send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message too large' } });

  const handleLine = (bytes: Buffer) => {
    const line = bytes.toString('utf8').trim();
    if (!line) return;
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    const response = handler.handle(message);
    if (response) send(response);
  };

  let pending: Buffer[] = [];
  let pendingBytes = 0;
  let dropping = false;

  const onChunk = (raw: Buffer | string) => {
    const chunk = typeof raw === 'string' ? Buffer.from(raw) : raw;
    let start = 0;
    while (start < chunk.length) {
      const newline = chunk.indexOf(NEWLINE, start);
      const end = newline === -1 ? chunk.length : newline;
      const piece = chunk.subarray(start, end);
      if (dropping) {
        if (newline !== -1) dropping = false;
      } else if (pendingBytes + piece.length > MAX_LINE_BYTES) {
        tooLarge();
        pending = [];
        pendingBytes = 0;
        dropping = newline === -1;
      } else if (newline === -1) {
        pending.push(piece);
        pendingBytes += piece.length;
      } else {
        const line = pending.length > 0 ? Buffer.concat([...pending, piece]) : piece;
        pending = [];
        pendingBytes = 0;
        handleLine(line);
      }
      start = end + 1;
    }
  };

  return new Promise((resolve) => {
    input.on('data', onChunk);
    input.on('end', () => {
      if (!dropping && pendingBytes > 0) handleLine(Buffer.concat(pending));
      resolve();
    });
  });
}
