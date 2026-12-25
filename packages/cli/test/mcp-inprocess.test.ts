import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { McpHandler } from '../src/mcp/protocol.js';
import { runMcpServer } from '../src/mcp/server.js';
import { callTool, clean } from '../src/mcp/tools.js';

const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'fixtures',
  'level-0',
);
const META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
};
const req = (
  id: unknown,
  method: string,
  params: Record<string, unknown> = {},
  meta: object | null = META,
) => ({
  jsonrpc: '2.0',
  id,
  method,
  params: meta ? { ...params, _meta: meta } : params,
});

describe('McpHandler', () => {
  test('legacy handshake: initialize, then plain requests', () => {
    const h = new McpHandler(FIXTURE);
    expect(h.handle(req(1, 'tools/list', {}, null))?.error?.code).toBe(-32602);
    const init = h.handle(req(2, 'initialize', { protocolVersion: '2025-06-18' }, null));
    expect(init?.result?.protocolVersion).toBe('2025-06-18');
    expect(
      h.handle(req(3, 'initialize', { protocolVersion: '1999-01-01' }, null))?.result?.protocolVersion,
    ).toBe('2025-11-25');
    expect(h.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(h.handle(req(4, 'ping', {}, null))?.result).toEqual({});
    const list = h.handle(req(5, 'tools/list', {}, null));
    expect(list?.result?.tools).toHaveLength(3);
    expect(list?.result?.resultType).toBeUndefined();
    expect(h.handle(req(6, 'server/discover', {}, null))?.error?.code).toBe(-32601);
    const call = h.handle(req(7, 'tools/call', { name: 'harness_score', arguments: {} }, null));
    expect(call?.result?.isError).toBeUndefined();
  });

  test('rejects malformed messages', () => {
    const h = new McpHandler(FIXTURE);
    expect(h.handle('x')?.error?.code).toBe(-32600);
    expect(h.handle([])?.error?.code).toBe(-32600);
    expect(h.handle({ jsonrpc: '2.0', id: null, method: 'ping' })?.error?.code).toBe(-32600);
    expect(h.handle({ jsonrpc: '2.0', id: {}, method: 'ping' })?.error?.code).toBe(-32600);
    expect(h.handle({ jsonrpc: '2.0', id: 1, result: {} })).toBeNull();
    expect(h.handle({ jsonrpc: '2.0', id: 1, method: 5 })?.error?.code).toBe(-32600);
    expect(
      h.handle(req(1, 'tools/list', {}, { 'io.modelcontextprotocol/protocolVersion': 5 }))?.error?.code,
    ).toBe(-32022);
    expect(h.handle(req(2, 'tools/call', {}))?.error?.code).toBe(-32602);
    expect(h.handle(req(3, 'tools/call', { name: 'nope' }))?.error?.code).toBe(-32602);
    expect(
      h.handle(req(4, 'tools/call', { name: 'harness_score', arguments: 'x' }))?.result?.resultType,
    ).toBe('complete');
  });
});

describe('tools', () => {
  test('clean flattens control characters and truncates', () => {
    expect(clean('a\nb\u0000c\u2028d', 50)).toBe('a b c d');
    expect(clean('x'.repeat(30), 10)).toHaveLength(10);
  });

  test('argument validation and unknown tools', () => {
    expect(callTool(FIXTURE, 'nope', {})).toBeNull();
    expect(callTool(FIXTURE, 'harness_score', { limit: 'x' })?.isError).toBe(true);
    expect(callTool(FIXTURE, 'harness_explain_check', {})?.isError).toBe(true);
    expect(
      callTool(FIXTURE, 'harness_recheck', { baseline: Buffer.from('{"l":1}').toString('base64url') })
        ?.isError,
    ).toBe(true);
    expect(callTool(FIXTURE, 'harness_recheck', { baseline: 'x'.repeat(5000) })?.isError).toBe(true);
    expect(
      callTool(FIXTURE, 'harness_recheck', { baseline: Buffer.from('not json').toString('base64url') })
        ?.isError,
    ).toBe(true);
  });

  test('score, recheck and explain succeed in process', () => {
    const text = (r: ReturnType<typeof callTool>) => JSON.parse(r?.content[0]?.text ?? '{}');
    const scored = text(callTool(FIXTURE, 'harness_score', { limit: 2 }));
    expect(scored.fixes).toHaveLength(2);
    expect(scored.dimensions.length).toBeGreaterThan(0);
    const again = text(callTool(FIXTURE, 'harness_recheck', { baseline: scored.baseline }));
    expect(again.checksChanged).toEqual([]);
    expect(again.maturityModelChanged).toBe(false);
    const explained = text(callTool(FIXTURE, 'harness_explain_check', { id: scored.fixes[0].id }));
    expect(explained.check.id).toBe(scored.fixes[0].id);
    expect(callTool(FIXTURE, 'harness_explain_check', { id: 'ZZZ-99' })?.isError).toBe(true);
  });

  test('a scan failure becomes a tool error instead of throwing', () => {
    const missing = path.join(os.tmpdir(), 'hs-mcp-missing-dir-xyz');
    expect(fs.existsSync(missing)).toBe(false);
    const r = callTool(missing, 'harness_score', {});
    expect(r?.isError === true || r?.content[0]?.text.includes('level')).toBe(true);
  });
});

describe('runMcpServer', () => {
  test('an endless line without a newline is dropped as it streams, answered once, and the next line still works', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const lines: string[] = [];
    output.on('data', (d: Buffer) => lines.push(...d.toString().split('\n').filter(Boolean)));
    const done = runMcpServer(FIXTURE, input, output);
    const block = 'y'.repeat(256 * 1024);
    for (let i = 0; i < 40; i += 1) input.write(block); // 10 MiB, no newline
    input.write(`tail\n${JSON.stringify(req(9, 'ping'))}\n`);
    input.end();
    await done;
    await new Promise((r) => setImmediate(r));
    const parsed = lines.map((l) => JSON.parse(l));
    expect(parsed.map((m) => m.error?.code ?? m.id)).toEqual([-32600, 9]);
  });

  test('a final line without a trailing newline is still answered', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const lines: string[] = [];
    output.on('data', (d: Buffer) => lines.push(...d.toString().split('\n').filter(Boolean)));
    const done = runMcpServer(FIXTURE, input, output);
    input.end(JSON.stringify(req(5, 'ping')));
    await done;
    await new Promise((r) => setImmediate(r));
    expect(JSON.parse(lines[0]!).id).toBe(5);
  });

  test('answers lines on the given streams and ends when input closes', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const lines: string[] = [];
    output.on('data', (d: Buffer) => lines.push(...d.toString().split('\n').filter(Boolean)));
    const done = runMcpServer(FIXTURE, input, output);
    input.write(`${JSON.stringify(req(1, 'server/discover'))}\n\n{bad\n${JSON.stringify(req(2, 'ping'))}\n`);
    input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled' })}\n`);
    input.write(`${'x'.repeat(1_048_700)}\n`);
    input.write(`${JSON.stringify(req(3, 'ping'))}\n`);
    input.end();
    await done;
    await new Promise((r) => setImmediate(r));
    const parsed = lines.map((l) => JSON.parse(l));
    expect(parsed.map((m) => m.id ?? null)).toEqual([1, null, 2, null, 3]);
    expect(parsed[1].error.code).toBe(-32700);
    expect(parsed[3].error.code).toBe(-32600);
    expect(parsed[3].error.message).toBe('Message too large');
  });
});
