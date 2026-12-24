const g = globalThis as unknown as { process?: unknown };
g.process ??= { env: {}, platform: 'linux', stdout: {}, stderr: {} };
