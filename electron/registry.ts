import { app, net } from 'electron';
import { readConfig } from './config';
import {
  normalizeRepoSlug,
  registryIndexUrl,
} from './registryUrls';
import { parseRegistryIndex, type RegistryEntry } from './registryIndex';

/**
 * Reads the published list of shared modpacks.
 *
 * The registry repository is written by its own workflow, never by this app:
 * here a pack is only ever read. An entry that does not look right is dropped
 * rather than shown, and the whole list is capped so a hostile or broken index
 * cannot exhaust memory.
 */

export interface RegistryListing {
  ok: boolean;
  repo?: string;
  entries: RegistryEntry[];
  /** When the index was built; a vote cast after this is not counted in it. */
  updatedAt?: string;
  error?: string;
}

const FETCH_TIMEOUT_MS = 15_000;
const MAX_INDEX_BYTES = 2_000_000;

/**
 * Fetches the committed `index.json`, preferring the API over the raw host.
 *
 * `raw.githubusercontent.com` is served by a CDN that keeps each copy for five
 * minutes, so a pack added by the workflow was missing from the app for the
 * rest of that window and Refresh could not help — a unique query string does
 * not defeat it either, the cache ignores queries. The contents API answers
 * with what is actually committed. It is rate limited without a token, so a
 * refusal there falls back to the raw copy rather than failing.
 */
async function readIndex(
  repo: string,
  branch: 'main' | 'master'
): Promise<{ status: number; text?: string }> {
  const token = String((await readConfig()).githubToken ?? '').trim();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.raw+json',
    'User-Agent': `RIMU/${app.getVersion()} (shared modpacks)`,
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const response = await net.fetch(
      `https://api.github.com/repos/${repo}/contents/index.json?ref=${branch}`,
      {
        cache: 'no-store',
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }
    );
    if (response.ok) return { status: 200, text: await response.text() };
    if (response.status === 404) return { status: 404 };
  } catch {
    // Fall through to the raw address below.
  }

  const raw = await net.fetch(`${registryIndexUrl(repo, branch)}?v=${Date.now()}`, {
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
      'User-Agent': `RIMU/${app.getVersion()} (shared modpacks)`,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!raw.ok) return { status: raw.status };
  return { status: 200, text: await raw.text() };
}

/** The index on `main`, or on `master` for a repository that still uses it. */
export async function fetchRegistry(input: string): Promise<RegistryListing> {
  const repo = normalizeRepoSlug(input);
  if (!repo) {
    return {
      ok: false,
      entries: [],
      error:
        'No shared list repository is set. Add one in Settings → Instances, in the form owner/repo.',
    };
  }

  let lastError = '';
  for (const branch of ['main', 'master'] as const) {
    try {
      // Chromium's stack, so the OS certificate store and proxy settings apply.
      const response = await readIndex(repo, branch);
      if (response.status === 404) {
        lastError = `There is no index.json in ${repo}.`;
        continue;
      }
      if (response.status !== 200 || typeof response.text !== 'string') {
        lastError = `The shared list answered HTTP ${response.status}.`;
        continue;
      }
      const raw = response.text;
      if (raw.length > MAX_INDEX_BYTES) {
        return { ok: false, entries: [], error: 'The shared list is too large to read.' };
      }
      const built = /"updatedAt"\s*:\s*"([^"]+)"/.exec(raw);
      return {
        ok: true,
        repo,
        entries: parseRegistryIndex(raw, repo),
        updatedAt: built ? built[1] : '',
      };
    } catch (err) {
      const failure = err as Error;
      lastError =
        failure?.name === 'TimeoutError'
          ? 'The shared list did not answer in time.'
          : `Could not reach the shared list: ${failure?.message ?? 'the request failed.'}`;
    }
  }
  return { ok: false, repo, entries: [], error: lastError };
}
