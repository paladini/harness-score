/**
 * Where `--org` gets its GitHub token: the environment, or an existing `gh`
 * login. Never a command-line argument (it would land in shell history and in
 * process listings). The token is never printed, logged or written to disk.
 * @module
 */
import { execFileSync } from 'node:child_process';

export type GhRunner = () => string | null;

/** `gh auth token` prints the token of the active login; any failure means "no login". */
const defaultGh: GhRunner = () => {
  try {
    return execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    });
  } catch {
    return null;
  }
};

export interface ResolvedToken {
  token: string;
  /** Where it came from, for the progress line; never the token itself. */
  source: 'GITHUB_TOKEN' | 'GH_TOKEN' | 'gh auth token';
}

/** Resolve a token from `GITHUB_TOKEN`, `GH_TOKEN`, then `gh auth token`; null when there is none. */
export function resolveGithubToken(
  env: Record<string, string | undefined> = process.env,
  gh: GhRunner = defaultGh,
): ResolvedToken | null {
  for (const name of ['GITHUB_TOKEN', 'GH_TOKEN'] as const) {
    const value = env[name]?.trim();
    if (value) return { token: value, source: name };
  }
  const fromGh = gh()?.trim();
  return fromGh ? { token: fromGh, source: 'gh auth token' } : null;
}
