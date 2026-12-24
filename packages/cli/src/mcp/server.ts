import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline';
import { McpHandler } from './protocol.js';

/** Longest accepted input line. Larger messages are rejected instead of buffered. */
const MAX_LINE = 1_048_576;

/**
 * Serve MCP over stdio for one repository: newline-delimited JSON-RPC on stdin/stdout, logs on stderr.
 * Resolves when stdin closes, which is the client's shutdown signal.
 */
export function runMcpServer(
  rootArg: string,
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Promise<void> {
  const root = fs.realpathSync(path.resolve(rootArg));
  const handler = new McpHandler(root);
  const send = (message: unknown) => output.write(`${JSON.stringify(message)}\n`);
  const rl = readline.createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    if (line.length > MAX_LINE)
      return send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message too large' } });
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    const response = handler.handle(message);
    if (response) send(response);
  });
  return new Promise((resolve) => rl.on('close', resolve));
}
