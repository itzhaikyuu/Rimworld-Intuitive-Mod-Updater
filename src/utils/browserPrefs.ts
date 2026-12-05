const WARM_TABS_KEY = 'rimu.browser.warmTabs';
const WARM_TABS_VERSION_KEY = 'rimu.browser.warmTabsPrefsVersion';
/** Bump when the default changes so stale stored defaults can be migrated. */
const WARM_TABS_PREFS_VERSION = 2;

// Out of the box, keep recently used tabs loaded: tab switching is instant.
// Users who prefer a smaller footprint can lower this in the browser's
// "Loaded" dropdown (stored per profile).
export const DEFAULT_WARM_TABS = 8;
export const WARM_TABS_CHOICES = [1, 2, 3, 4, 6, 8] as const;
/**
 * What the "Loaded" setting drops to when the machine runs low on memory.
 * Background tabs are unloaded (they keep their tab and reload on selection),
 * so nothing is closed.
 */
export const MEMORY_PRESSURE_WARM_TABS = 2;

/** Clamps a stored/asked value to a supported number of loaded tabs. */
export function clampWarmTabs(value: unknown): number {
  if (value === null || value === undefined || value === '') {
    return DEFAULT_WARM_TABS;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_WARM_TABS;
  return Math.min(8, Math.max(1, Math.round(parsed)));
}

export function readWarmTabs(): number {
  try {
    const stored = localStorage.getItem(WARM_TABS_KEY);
    if (
      localStorage.getItem(WARM_TABS_VERSION_KEY) ===
      String(WARM_TABS_PREFS_VERSION)
    ) {
      return clampWarmTabs(stored);
    }

    // Older builds shipped a default of 1 and saved it even though the user
    // never touched the dropdown. A legacy "1" therefore means "never chosen":
    // start from the new default once, then honour real choices.
    const next =
      stored === null || stored === '1'
        ? DEFAULT_WARM_TABS
        : clampWarmTabs(stored);
    writeWarmTabs(next);
    return next;
  } catch {
    return DEFAULT_WARM_TABS;
  }
}

/**
 * Lowers the loaded-tab setting after a high-memory warning. Session only: it is
 * not saved, so the user's own choice survives the next start instead of being
 * silently overwritten by a temporary memory condition.
 */
export function reduceWarmTabsForMemoryPressure(): number {
  return Math.min(readWarmTabs(), MEMORY_PRESSURE_WARM_TABS);
}

export function writeWarmTabs(value: number): void {
  try {
    localStorage.setItem(WARM_TABS_KEY, String(clampWarmTabs(value)));
    localStorage.setItem(
      WARM_TABS_VERSION_KEY,
      String(WARM_TABS_PREFS_VERSION)
    );
  } catch {
    // Storage may be unavailable; the session value still applies.
  }
}

const PAGE_SCALE_KEY = 'rimu.browser.pageScale';

/**
 * How large the Steam page is drawn, as a factor on the size the window gives
 * it. 100% is the default: the page fills the pane in full screen and shrinks
 * with a smaller window. This is shared with the main process, which owns the
 * pages and applies the factor.
 */
export const DEFAULT_PAGE_SCALE = 1;
export const MIN_PAGE_SCALE = 0.5;
export const MAX_PAGE_SCALE = 1.5;
export const PAGE_SCALE_STEP = 0.1;

/** Clamps a stored or requested page scale to a supported, stepped value. */
export function clampPageScale(value: unknown): number {
  if (value === null || value === undefined || value === '') {
    return DEFAULT_PAGE_SCALE;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_PAGE_SCALE;
  const stepped = Math.round(parsed / PAGE_SCALE_STEP) * PAGE_SCALE_STEP;
  const clamped = Math.min(MAX_PAGE_SCALE, Math.max(MIN_PAGE_SCALE, stepped));
  return Math.round(clamped * 100) / 100;
}

export function readPageScale(): number {
  try {
    return clampPageScale(localStorage.getItem(PAGE_SCALE_KEY));
  } catch {
    return DEFAULT_PAGE_SCALE;
  }
}

export function writePageScale(value: number): void {
  try {
    localStorage.setItem(PAGE_SCALE_KEY, String(clampPageScale(value)));
  } catch {
    // Storage may be unavailable; the session value still applies.
  }
}
