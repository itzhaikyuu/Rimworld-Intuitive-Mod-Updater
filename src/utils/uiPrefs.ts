import { isThemeId } from '../types/mods';
import type { MainTab, ThemeId } from '../types/mods';
import { INSTALLED_SORT_FIELDS, type InstalledSortKey } from './sortInstalledMods';
import { DEFAULT_NAV_ORDER, sanitizeNavOrder } from './navOrder';

export type UpdaterSortKey =
  | 'folder'
  | 'modName'
  | 'localVersion'
  | 'steamVersion'
  | 'sizeMb'
  | 'updated';

export type UpdaterStatusFilter = 'all' | 'outdated' | 'current';
export type FcpSubTab = 'installed' | 'available';

/** How surfaces are drawn: borders and shadows, or flat fills. */
export type AppearanceStyle = 'classic' | 'minimal';
/** Corner rounding for the whole app. */
export type AppearanceCorners = 'sharp' | 'soft' | 'round';
/** How much room rows and panels get. */
export type AppearanceDensity = 'comfortable' | 'compact';
/** Which typeface the whole interface is set in. */
export type AppearanceFont = 'jakarta' | 'public' | 'system' | 'serif';
/** Where the main navigation lives. */
export type AppearanceLayout = 'top' | 'sidebar' | 'rail';

export interface UiPrefs {
  /** Last main navigation tab the user was on. */
  mainTab: MainTab;
  /** Left-to-right order of the main tabs, as dragged by the user. */
  navOrder: MainTab[];
  updaterSortKey: UpdaterSortKey;
  updaterSortAsc: boolean;
  updaterStatusFilter: UpdaterStatusFilter;
  installedSortKey: InstalledSortKey;
  installedSortAsc: boolean;
  /** Installed Mods as two columns: switched off | switched on. Off by default. */
  installedSplitView: boolean;
  /** Add downloads to the queue without starting them (off by default). */
  queueWithoutStarting: boolean;
  /** Log banner totals the user closed with the X; a new log shows it again. */
  dismissedLogBanner: string;
  /** Installed/Available sub-tab, remembered per collaboration project. */
  collabSubTabs: Record<string, FcpSubTab>;
  appearanceStyle: AppearanceStyle;
  appearanceCorners: AppearanceCorners;
  appearanceDensity: AppearanceDensity;
  appearanceFont: AppearanceFont;
  appearanceLayout: AppearanceLayout;
}

const STORAGE_KEY = 'rimu.ui.prefs';

const MAIN_TABS: MainTab[] = [
  'updater',
  'downloader',
  'downloaded',
  'textures',
  'troubleshooting',
  'fcp',
  'escp',
  'instances',
];
const UPDATER_SORT_KEYS: UpdaterSortKey[] = [
  'folder',
  'modName',
  'localVersion',
  'steamVersion',
  'sizeMb',
  'updated',
];
const UPDATER_STATUS_FILTERS: UpdaterStatusFilter[] = [
  'all',
  'outdated',
  'current',
];
const FCP_SUB_TABS: FcpSubTab[] = ['installed', 'available'];
const APPEARANCE_STYLES: AppearanceStyle[] = ['classic', 'minimal'];
const APPEARANCE_CORNERS: AppearanceCorners[] = ['sharp', 'soft', 'round'];
const APPEARANCE_DENSITIES: AppearanceDensity[] = ['comfortable', 'compact'];
const APPEARANCE_FONTS: AppearanceFont[] = [
  'jakarta',
  'public',
  'system',
  'serif',
];
const APPEARANCE_LAYOUTS: AppearanceLayout[] = ['top', 'sidebar', 'rail'];

export const DEFAULT_UI_PREFS: UiPrefs = {
  mainTab: 'updater',
  navOrder: DEFAULT_NAV_ORDER,
  updaterSortKey: 'modName',
  updaterSortAsc: true,
  updaterStatusFilter: 'all',
  installedSortKey: 'loadOrder',
  installedSortAsc: true,
  installedSplitView: false,
  queueWithoutStarting: false,
  dismissedLogBanner: '',
  collabSubTabs: {},
  appearanceStyle: 'classic',
  appearanceCorners: 'soft',
  appearanceDensity: 'comfortable',
  appearanceFont: 'jakarta',
  appearanceLayout: 'top',
};

/** localStorage key the startup script in index.html reads before first paint. */
const THEME_CACHE_KEY = 'rimu.theme';

/**
 * Mirrors the saved theme where the pre-paint script can find it. The config
 * file stays the source of truth; this is only what avoids a theme flash.
 */
/**
 * The theme the pre-paint script already applied. Used to seed the config
 * defaults, so React never overrides the user's theme with the default one
 * while the real config is still loading.
 */
export function readCachedTheme(): ThemeId | null {
  try {
    const cached = window.localStorage.getItem(THEME_CACHE_KEY);
    return isThemeId(cached) ? cached : null;
  } catch {
    return null;
  }
}

export function writeCachedTheme(theme: string): void {
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, theme);
  } catch {
    // A missing cache only costs one flash on the next start.
  }
}

function sanitizeCollabSubTabs(raw: unknown): Record<string, FcpSubTab> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, FcpSubTab> = {};
  for (const [code, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!code) continue;
    result[code] = pick(value, FCP_SUB_TABS, 'installed');
  }
  return result;
}

function pick<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' &&
    (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function pickBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Validates stored preferences field by field, so a renamed sort key or a
 * removed tab from an older build falls back to the default instead of
 * reaching a component that no longer knows it.
 */
export function sanitizeUiPrefs(raw: unknown): UiPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_UI_PREFS };
  const record = raw as Record<string, unknown>;
  return {
    mainTab: pick(record.mainTab, MAIN_TABS, DEFAULT_UI_PREFS.mainTab),
    navOrder: sanitizeNavOrder(record.navOrder),
    updaterSortKey: pick(
      record.updaterSortKey,
      UPDATER_SORT_KEYS,
      DEFAULT_UI_PREFS.updaterSortKey
    ),
    updaterSortAsc: pickBool(
      record.updaterSortAsc,
      DEFAULT_UI_PREFS.updaterSortAsc
    ),
    updaterStatusFilter: pick(
      record.updaterStatusFilter,
      UPDATER_STATUS_FILTERS,
      DEFAULT_UI_PREFS.updaterStatusFilter
    ),
    installedSortKey: pick(
      record.installedSortKey,
      INSTALLED_SORT_FIELDS.map((field) => field.key),
      DEFAULT_UI_PREFS.installedSortKey
    ),
    installedSortAsc: pickBool(
      record.installedSortAsc,
      DEFAULT_UI_PREFS.installedSortAsc
    ),
    installedSplitView: pickBool(
      record.installedSplitView,
      DEFAULT_UI_PREFS.installedSplitView
    ),
    queueWithoutStarting: pickBool(record.queueWithoutStarting, false),
    dismissedLogBanner:
      typeof record.dismissedLogBanner === 'string'
        ? record.dismissedLogBanner
        : '',
    collabSubTabs: sanitizeCollabSubTabs(record.collabSubTabs),
    appearanceStyle: pick(
      record.appearanceStyle,
      APPEARANCE_STYLES,
      DEFAULT_UI_PREFS.appearanceStyle
    ),
    appearanceCorners: pick(
      record.appearanceCorners,
      APPEARANCE_CORNERS,
      DEFAULT_UI_PREFS.appearanceCorners
    ),
    appearanceDensity: pick(
      record.appearanceDensity,
      APPEARANCE_DENSITIES,
      DEFAULT_UI_PREFS.appearanceDensity
    ),
    appearanceFont: pick(
      record.appearanceFont,
      APPEARANCE_FONTS,
      DEFAULT_UI_PREFS.appearanceFont
    ),
    appearanceLayout: pick(
      record.appearanceLayout,
      APPEARANCE_LAYOUTS,
      DEFAULT_UI_PREFS.appearanceLayout
    ),
  };
}

export function readUiPrefs(): UiPrefs {
  try {
    return sanitizeUiPrefs(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
    );
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

/** Merges a partial change into the stored preferences. */
export function writeUiPrefs(patch: Partial<UiPrefs>): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...readUiPrefs(), ...patch })
    );
  } catch {
    // Remembering where the user left off is a convenience: a storage failure
    // must never break the view they are using.
  }
}
