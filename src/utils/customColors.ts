/**
 * User-chosen accent and background colors.
 *
 * A theme preset defines every CSS variable; the custom colors override the
 * accent and the background family on top of whatever preset is active, and are
 * cleared back to the preset when the user resets them.
 *
 * Stored in localStorage (not config.json) so the pre-paint script in
 * index.html can apply them before React mounts, like the cached theme id.
 */

export interface CustomColors {
  accent: string | null;
  background: string | null;
}

export const CUSTOM_COLORS_KEY = 'rimu.customColors';
/** Per-theme overrides, so each preset can carry its own colors. */
export const CUSTOM_COLORS_BY_THEME_KEY = 'rimu.customColors.byTheme';

export const EMPTY_COLORS: CustomColors = { accent: null, background: null };

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };

/** Every variable a custom background replaces, so a reset can remove them all. */
const BACKGROUND_VARS = [
  '--bg-canvas',
  '--bg-topbar',
  '--bg-surface',
  '--bg-surface-elevated',
  '--bg-surface-hover',
  '--bg-inset',
  '--border-subtle',
  '--border-strong',
  '--text-primary',
  '--text-heading',
  '--text-secondary',
  '--text-muted',
];

const ACCENT_VARS = ['--accent', '--accent-hover', '--accent-fg', '--bg-selected'];

/** Accepts `#abc`, `abc`, `#aabbcc` and `aabbcc`; returns `#aabbcc` or null. */
export function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(trimmed)) {
    const expanded = trimmed
      .split('')
      .map((char) => char + char)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.toLowerCase()}`;
  return null;
}

function toRgb(hex: string): Rgb {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

function toHex({ r, g, b }: Rgb): string {
  const part = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return {
    r: from.r + (to.r - from.r) * amount,
    g: from.g + (to.g - from.g) * amount,
    b: from.b + (to.b - from.b) * amount,
  };
}

/** 0 is black, 1 is white; good enough to decide which way to shade a color. */
function luminance({ r, g, b }: Rgb): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * The CSS variables the custom colors stand for. Only the chosen groups are
 * present, so leaving one unset keeps the preset's colors for it.
 */
export function customColorVars(colors: CustomColors): Record<string, string> {
  const vars: Record<string, string> = {};

  const accentHex = colors.accent ? normalizeHex(colors.accent) : null;
  if (accentHex) {
    const accent = toRgb(accentHex);
    const brightAccent = luminance(accent) > 0.55;
    vars['--accent'] = accentHex;
    // Lift a dark accent, deepen a pale one, so hover always reads as a change.
    vars['--accent-hover'] = toHex(
      mix(accent, brightAccent ? BLACK : WHITE, 0.16)
    );
    vars['--accent-fg'] = brightAccent ? '#0b0f14' : '#ffffff';
    vars['--bg-selected'] = `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.14)`;
  }

  const backgroundHex = colors.background
    ? normalizeHex(colors.background)
    : null;
  if (backgroundHex) {
    const base = toRgb(backgroundHex);
    const dark = luminance(base) < 0.5;

    vars['--bg-canvas'] = backgroundHex;
    if (dark) {
      // Panels sit slightly above the canvas, insets slightly below it.
      vars['--bg-topbar'] = toHex(mix(base, WHITE, 0.03));
      vars['--bg-surface'] = toHex(mix(base, WHITE, 0.06));
      vars['--bg-surface-elevated'] = toHex(mix(base, WHITE, 0.1));
      vars['--bg-surface-hover'] = toHex(mix(base, WHITE, 0.14));
      vars['--bg-inset'] = toHex(mix(base, BLACK, 0.25));
      vars['--border-subtle'] = toHex(mix(base, WHITE, 0.16));
      vars['--border-strong'] = toHex(mix(base, WHITE, 0.28));
      vars['--text-primary'] = '#e6edf3';
      vars['--text-heading'] = '#f0f4f8';
      vars['--text-secondary'] = '#b1bac4';
      vars['--text-muted'] = '#7c8da3';
    } else {
      vars['--bg-topbar'] = toHex(mix(base, WHITE, 0.85));
      vars['--bg-surface'] = toHex(mix(base, WHITE, 0.7));
      vars['--bg-surface-elevated'] = toHex(mix(base, BLACK, 0.06));
      vars['--bg-surface-hover'] = toHex(mix(base, BLACK, 0.11));
      vars['--bg-inset'] = toHex(mix(base, WHITE, 0.45));
      vars['--border-subtle'] = toHex(mix(base, BLACK, 0.14));
      vars['--border-strong'] = toHex(mix(base, BLACK, 0.3));
      vars['--text-primary'] = '#17212e';
      vars['--text-heading'] = '#0f172a';
      vars['--text-secondary'] = '#3f4e63';
      vars['--text-muted'] = '#5c6c80';
    }
  }

  return vars;
}

/** True when a custom background is light enough to need dark text. */
export function customColorsAreLight(colors: CustomColors): boolean {
  const background = colors.background
    ? normalizeHex(colors.background)
    : null;
  if (!background) return false;
  return luminance(toRgb(background)) >= 0.5;
}

/**
 * Applies the whole custom theme: the color variables plus the `dark` class
 * Tailwind's dark variant keys off, so a light custom background gets the light
 * treatment instead of the dark one.
 */
export function applyCustomTheme(colors: CustomColors): void {
  applyCustomColors(colors);
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', !customColorsAreLight(colors));
}

/** Writes the overrides onto <html>, clearing any group the user reset. */
export function applyCustomColors(colors: CustomColors): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const name of [...ACCENT_VARS, ...BACKGROUND_VARS]) {
    root.style.removeProperty(name);
  }
  for (const [name, value] of Object.entries(customColorVars(colors))) {
    root.style.setProperty(name, value);
  }
}

export function readCustomColors(): CustomColors {
  try {
    const raw = window.localStorage.getItem(CUSTOM_COLORS_KEY);
    if (!raw) return EMPTY_COLORS;
    const parsed = JSON.parse(raw) as Partial<CustomColors> | null;
    if (!parsed || typeof parsed !== 'object') return EMPTY_COLORS;
    return {
      accent:
        typeof parsed.accent === 'string' ? normalizeHex(parsed.accent) : null,
      background:
        typeof parsed.background === 'string'
          ? normalizeHex(parsed.background)
          : null,
    };
  } catch {
    return EMPTY_COLORS;
  }
}

export function writeCustomColors(colors: CustomColors): void {
  try {
    storage()?.setItem(CUSTOM_COLORS_KEY, JSON.stringify(colors));
  } catch {
    // Losing the preference only means the preset comes back next start.
  }
}

function sanitizeColors(raw: unknown): CustomColors {
  if (!raw || typeof raw !== 'object') return EMPTY_COLORS;
  const record = raw as Partial<Record<keyof CustomColors, unknown>>;
  return {
    accent:
      typeof record.accent === 'string' ? normalizeHex(record.accent) : null,
    background:
      typeof record.background === 'string'
        ? normalizeHex(record.background)
        : null,
  };
}

/**
 * Storage is reached through `globalThis` so the same helpers work in the
 * browser and under the node test runner, which has no `window`.
 */
function storage(): Storage | null {
  return (globalThis as { localStorage?: Storage }).localStorage ?? null;
}

function readThemeMap(): Record<string, CustomColors> {
  try {
    const raw = storage()?.getItem(CUSTOM_COLORS_BY_THEME_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, CustomColors> = {};
    for (const [theme, value] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (!theme) continue;
      result[theme] = sanitizeColors(value);
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * The overrides stored for one theme. A build before per-theme colors stored a
 * single set, which belonged to the Custom theme, so that is where it is read
 * from when the per-theme store has nothing yet.
 */
export function readColorsForTheme(theme: string): CustomColors {
  const stored = readThemeMap()[theme];
  if (stored) return stored;
  return theme === 'custom' ? readCustomColors() : EMPTY_COLORS;
}

/** True when this theme carries at least one override. */
export function themeHasCustomColors(theme: string): boolean {
  const colors = readColorsForTheme(theme);
  return Boolean(colors.accent || colors.background);
}

export function writeColorsForTheme(
  theme: string,
  colors: CustomColors
): void {
  try {
    const map = readThemeMap();
    if (colors.accent || colors.background) {
      map[theme] = colors;
    } else {
      delete map[theme];
    }
    storage()?.setItem(CUSTOM_COLORS_BY_THEME_KEY, JSON.stringify(map));
    // Keep the flat key in step: the inline script in index.html paints from it
    // before React has loaded the config, so it has to describe the theme the
    // user last selected.
    writeCustomColors(colors);
  } catch {
    // Losing the preference only means the preset comes back next start.
  }
}
