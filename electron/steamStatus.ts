import type { SteamServiceStatus } from '../src/types/mods';

/** Workshop home: the page the Downloader opens first, so it is the honest probe. */
const PROBE_URL = 'https://steamcommunity.com/app/294100/workshop/';
const DEFAULT_TIMEOUT_MS = 8000;

// Steam serves community pages to browsers; identifying as one avoids the 403s
// it hands out to unknown clients and keeps the probe meaningful.
const PROBE_HEADERS = {
  accept: 'text/html,application/xhtml+xml',
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 RIMU',
};

/** Turns one HTTP answer from steamcommunity.com into a user-facing verdict. */
export function classifySteamResponse(status: number): SteamServiceStatus {
  const checkedAt = new Date().toISOString();
  if (status >= 200 && status < 400) {
    return {
      level: 'ok',
      httpStatus: status,
      checkedAt,
      message: 'Steam Workshop is responding normally.',
      detail: `HTTP ${status}`,
    };
  }
  if (status === 429) {
    return {
      level: 'issues',
      httpStatus: status,
      checkedAt,
      message: 'Steam is rate limiting this PC.',
      detail:
        'Steam asked RIMU to slow down (HTTP 429). New tabs now load a few at a time; wait a minute before opening more.',
    };
  }
  if (status === 403) {
    return {
      level: 'issues',
      httpStatus: status,
      checkedAt,
      message: 'Steam is refusing some requests right now.',
      detail:
        'Steam answered HTTP 403. Workshop pages may still open in the browser tab; SteamCMD downloads are unaffected.',
    };
  }
  if (status >= 500) {
    return {
      level: 'down',
      httpStatus: status,
      checkedAt,
      message: 'Steam Workshop is having server problems.',
      detail: `Steam answered HTTP ${status}. This is on Steam's side; SteamCMD downloads may still work.`,
    };
  }
  return {
    level: 'issues',
    httpStatus: status,
    checkedAt,
    message: 'Steam Workshop returned an unexpected response.',
    detail: `HTTP ${status}`,
  };
}

export interface SteamStatusCheckOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Probes the Steam Workshop from the main process (no CORS, no CORS proxy) so
 * the Downloader can warn before the user starts browsing.
 */
export async function checkSteamStatus(
  options: SteamStatusCheckOptions = {}
): Promise<SteamServiceStatus> {
  const { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(PROBE_URL, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: PROBE_HEADERS,
    });
    // The body is irrelevant; only the status decides the verdict.
    void response.body?.cancel().catch(() => {});
    return classifySteamResponse(response.status);
  } catch (err) {
    const error = err as Error;
    const timedOut = error.name === 'AbortError';
    return {
      level: 'down',
      httpStatus: null,
      checkedAt: new Date().toISOString(),
      message: 'Steam Workshop cannot be reached from this PC.',
      detail: timedOut
        ? `No answer from Steam within ${Math.round(timeoutMs / 1000)}s. Check your connection or Steam's status page.`
        : error.message ||
          'The request failed. Check your connection or Steam’s status page.',
    };
  } finally {
    clearTimeout(timer);
  }
}
