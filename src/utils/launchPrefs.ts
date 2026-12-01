import { DEFAULT_LAUNCH_RESOLUTION, LAUNCH_OPTIONS } from './launchOptions';

export interface LaunchPrefs {
  selected: string[];
  width: number;
  height: number;
}

const STORAGE_KEY = 'rimu.launch.options';
const KNOWN_IDS = new Set(LAUNCH_OPTIONS.map((option) => option.id));

/** Validates stored preferences so a stale id can never reach the launcher. */
export function sanitizeLaunchPrefs(raw: unknown): LaunchPrefs {
  const fallback: LaunchPrefs = {
    selected: ['popupwindow'],
    width: DEFAULT_LAUNCH_RESOLUTION.width,
    height: DEFAULT_LAUNCH_RESOLUTION.height,
  };
  if (!raw || typeof raw !== 'object') return fallback;
  const record = raw as Record<string, unknown>;
  const selected = Array.isArray(record.selected)
    ? record.selected.filter(
        (id): id is string => typeof id === 'string' && KNOWN_IDS.has(id)
      )
    : fallback.selected;
  const dimension = (value: unknown, fallbackValue: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallbackValue;
  return {
    selected,
    width: dimension(record.width, fallback.width),
    height: dimension(record.height, fallback.height),
  };
}

export function readLaunchPrefs(): LaunchPrefs {
  try {
    return sanitizeLaunchPrefs(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
    );
  } catch {
    return sanitizeLaunchPrefs(null);
  }
}

export function writeLaunchPrefs(prefs: LaunchPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Preferences are a convenience; failing to persist must not block launch.
  }
}
