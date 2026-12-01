import type { BrowserTab } from '../types/mods';
import { extractWorkshopId } from './desktopApi';

/**
 * Remembers the Workshop browser's open tabs between launches.
 *
 * Only the tab list (address + title) is stored, never page contents: a restored
 * tab is loaded when it is selected or kept warm by the "Loaded" setting, so a
 * dozen remembered tabs do not cost a dozen Chromium renderers at startup.
 * The webviews keep their own persistent session, so a Steam sign-in survives
 * separately in the `persist:steam-workshop` partition.
 */

export interface StoredBrowserTab {
  id: string;
  url: string;
  title: string;
}

const STORAGE_KEY = 'rimu.browser.tabs';
/** Enough for a working session, small enough to stay a few KB of storage. */
const MAX_STORED_TABS = 30;

function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function readStoredTabs(): {
  tabs: StoredBrowserTab[];
  activeId: string;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { tabs: [], activeId: '' };
    const parsed = JSON.parse(raw) as {
      tabs?: unknown;
      activeId?: unknown;
    };
    const list = Array.isArray(parsed.tabs) ? parsed.tabs : [];
    const tabs: StoredBrowserTab[] = [];
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Partial<StoredBrowserTab>;
      if (!isHttpUrl(item.url)) continue;
      tabs.push({
        id: typeof item.id === 'string' && item.id ? item.id : `tab-${tabs.length}`,
        url: item.url.trim(),
        title: typeof item.title === 'string' ? item.title : '',
      });
      if (tabs.length >= MAX_STORED_TABS) break;
    }
    const activeId =
      typeof parsed.activeId === 'string' &&
      tabs.some((tab) => tab.id === parsed.activeId)
        ? parsed.activeId
        : (tabs[0]?.id ?? '');
    return { tabs, activeId };
  } catch {
    return { tabs: [], activeId: '' };
  }
}

/** Rebuilds full tab state from a stored entry. */
export function restoreBrowserTab(tab: StoredBrowserTab): BrowserTab {
  return {
    id: tab.id,
    title: tab.title || 'RimWorld Workshop',
    url: tab.url,
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
    detectedWorkshopId: extractWorkshopId(tab.url),
  };
}

export function writeStoredTabs(
  tabs: BrowserTab[],
  activeId: string
): void {
  try {
    const stored: StoredBrowserTab[] = tabs
      .filter((tab) => isHttpUrl(tab.url))
      .slice(0, MAX_STORED_TABS)
      .map((tab) => ({ id: tab.id, url: tab.url, title: tab.title }));
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ tabs: stored, activeId })
    );
  } catch {
    // Storage can be unavailable; the session's tabs still work.
  }
}

/** Clears the remembered tab list (used when the user closes every tab). */
export function clearStoredTabs(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
