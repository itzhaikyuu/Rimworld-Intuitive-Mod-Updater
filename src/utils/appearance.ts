import type { UiPrefs } from './uiPrefs';

/**
 * Applies the look-and-feel preferences to the document root.
 *
 * Everything is driven by data attributes on <html> so the stylesheet can scale
 * corner radii, spacing and borders through CSS variables — no component knows
 * which appearance is active, which is what keeps this to one place.
 */
export type AppearancePrefs = Pick<
  UiPrefs,
  | 'appearanceStyle'
  | 'appearanceCorners'
  | 'appearanceDensity'
  | 'appearanceFont'
  | 'appearanceLayout'
>;

/** Fired after the attributes change, so the shell can switch layouts. */
export const APPEARANCE_EVENT = 'rimu:appearance';

export function applyAppearance(prefs: AppearancePrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.style = prefs.appearanceStyle;
  root.dataset.corners = prefs.appearanceCorners;
  root.dataset.density = prefs.appearanceDensity;
  root.dataset.font = prefs.appearanceFont;
  root.dataset.layout = prefs.appearanceLayout;
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT));
}

export interface LookPreset {
  id: string;
  name: string;
  description: string;
  values: Pick<
    UiPrefs,
    | 'appearanceLayout'
    | 'appearanceStyle'
    | 'appearanceCorners'
    | 'appearanceDensity'
    | 'appearanceFont'
  >;
}

/**
 * Looks that change more than color: each one bundles a layout, a surface
 * style, corner rounding, spacing and a typeface. Picking one writes these five
 * preferences, so the individual controls below stay the manual override.
 */
export const LOOK_PRESETS: LookPreset[] = [
  {
    id: 'classic',
    name: 'Classic',
    description: 'Top bar, outlined panels, Jakarta. The original RIMU look.',
    values: {
      appearanceLayout: 'top',
      appearanceStyle: 'classic',
      appearanceCorners: 'soft',
      appearanceDensity: 'comfortable',
      appearanceFont: 'jakarta',
    },
  },
  {
    id: 'studio',
    name: 'Studio',
    description: 'Sidebar, flat fills, round corners, system font.',
    values: {
      appearanceLayout: 'sidebar',
      appearanceStyle: 'minimal',
      appearanceCorners: 'round',
      appearanceDensity: 'comfortable',
      appearanceFont: 'system',
    },
  },
  {
    id: 'focus',
    name: 'Focus',
    description: 'Icon rail, very round, roomy, system type.',
    values: {
      appearanceLayout: 'rail',
      appearanceStyle: 'minimal',
      appearanceCorners: 'round',
      appearanceDensity: 'comfortable',
      appearanceFont: 'system',
    },
  },
  {
    id: 'dense',
    name: 'Dense',
    description: 'Top bar, compact spacing, Public Sans. Fits the most rows.',
    values: {
      appearanceLayout: 'top',
      appearanceStyle: 'minimal',
      appearanceCorners: 'sharp',
      appearanceDensity: 'compact',
      appearanceFont: 'public',
    },
  },
  {
    id: 'reading',
    name: 'Reading',
    description: 'Sidebar, serif type, soft corners, comfortable spacing.',
    values: {
      appearanceLayout: 'sidebar',
      appearanceStyle: 'classic',
      appearanceCorners: 'soft',
      appearanceDensity: 'comfortable',
      appearanceFont: 'serif',
    },
  },
];

/** The look whose settings all match, so the grid can show the active one. */
export function matchLookPreset(prefs: AppearancePrefs): string | null {
  const match = LOOK_PRESETS.find((preset) =>
    Object.entries(preset.values).every(
      ([key, value]) => prefs[key as keyof AppearancePrefs] === value
    )
  );
  return match?.id ?? null;
}
