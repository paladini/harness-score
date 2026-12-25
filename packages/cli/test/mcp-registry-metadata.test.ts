import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

describe('MCP Registry metadata', () => {
  it('keeps server.json in step with the published package', () => {
    const pkg = read('packages/cli/package.json');
    const server = read('server.json');
    // The registry verifies ownership by reading mcpName from the published npm package.
    expect(server.name).toBe(pkg.mcpName);
    expect(server.version).toBe(pkg.version);
    const npm = server.packages.find((p: { registryType: string }) => p.registryType === 'npm');
    expect(npm.identifier).toBe(pkg.name);
    expect(npm.version).toBe(pkg.version);
    expect(npm.packageArguments).toEqual([{ type: 'positional', value: 'mcp' }]);
    expect(server.description.length).toBeLessThanOrEqual(100);
  });
});
