import { useEffect, useState } from 'react';
import {
  DEFAULT_UI_PREFS,
  readUiPrefs,
  writeUiPrefs,
  type UiPrefs,
  type AppearanceCorners,
  type AppearanceDensity,
  type AppearanceFont,
  type AppearanceLayout,
  type AppearanceStyle,
} from '../utils/uiPrefs';
import {
  LOOK_PRESETS,
  applyAppearance,
  matchLookPreset,
} from '../utils/appearance';

interface Option<T extends string> {
  value: T;
  label: string;
  hint: string;
}

const STYLES: Option<AppearanceStyle>[] = [
  {
    value: 'classic',
    label: 'Classic',
    hint: 'Outlined panels and rows, as the app has always looked.',
  },
  {
    value: 'minimal',
    label: 'Minimal',
    hint: 'Flat fills, hairline borders, no shadows. Quieter and softer.',
  },
];

const CORNERS: Option<AppearanceCorners>[] = [
  { value: 'sharp', label: 'Sharp', hint: 'Square corners everywhere.' },
  { value: 'soft', label: 'Soft', hint: 'The default rounding.' },
  { value: 'round', label: 'Round', hint: 'Pill-ish buttons and panels.' },
];

/** The five preferences the appearance controls own. */
const APPEARANCE_KEYS = [
  'appearanceLayout',
  'appearanceStyle',
  'appearanceCorners',
  'appearanceDensity',
  'appearanceFont',
] as const;

const LAYOUTS: Option<AppearanceLayout>[] = [
  { value: 'top', label: 'Top bar', hint: 'Tabs along the top, as before.' },
  {
    value: 'sidebar',
    label: 'Sidebar',
    hint: 'Tabs down the left side, with labels.',
  },
  {
    value: 'rail',
    label: 'Rail',
    hint: 'Icons only down the left, for narrow windows.',
  },
];

const FONTS: Option<AppearanceFont>[] = [
  { value: 'jakarta', label: 'Jakarta', hint: 'The default tight geometric sans.' },
  { value: 'public', label: 'Public', hint: 'A wider, more neutral sans.' },
  { value: 'system', label: 'System', hint: 'Your OS UI font. No web font needed.' },
  { value: 'serif', label: 'Serif', hint: 'Georgia-style, easier on long reading.' },
];

const DENSITIES: Option<AppearanceDensity>[] = [
  {
    value: 'comfortable',
    label: 'Comfortable',
    hint: 'Roomier rows and padding.',
  },
  {
    value: 'compact',
    label: 'Compact',
    hint: 'Fits more rows on screen at once.',
  },
];

function Row<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: Option<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const active = options.find((option) => option.value === value) ?? options[0];
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
          {title}
        </span>
        <span className="text-[11.5px] text-[var(--text-muted)] text-right">
          {active.hint}
        </span>
      </div>
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        role="radiogroup"
        aria-label={title}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            onClick={() => onChange(option.value)}
            className={`px-2.5 py-2 rounded-lg border text-[11.5px] font-medium transition-colors ${
              option.value === value
                ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent-bright)]'
                : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Appearance controls. Preferences live in localStorage (they describe this
 * screen, not the install), and every change is applied immediately so the
 * user sees the result without closing Settings.
 */
export default function AppearanceSettings() {
  const [prefs, setPrefs] = useState(readUiPrefs);

  useEffect(() => {
    applyAppearance(prefs);
  }, [prefs]);

  const activeLook = matchLookPreset(prefs);

  /** Reset reads the stored defaults, so they only live in one place. */
  const resetToDefaults = () => {
    const defaults = Object.fromEntries(
      APPEARANCE_KEYS.map((key) => [key, DEFAULT_UI_PREFS[key]])
    ) as Pick<UiPrefs, (typeof APPEARANCE_KEYS)[number]>;
    setPrefs((current) => ({ ...current, ...defaults }));
    writeUiPrefs(defaults);
  };

  /** A look sets every appearance preference at once. */
  const applyLook = (preset: (typeof LOOK_PRESETS)[number]) => {
    setPrefs((current) => ({ ...current, ...preset.values }));
    writeUiPrefs(preset.values);
  };

  const update = <K extends keyof UiPrefs>(key: K, value: UiPrefs[K]) => {
    setPrefs((current) => ({ ...current, [key]: value }));
    writeUiPrefs({ [key]: value });
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-[13px] font-semibold text-[var(--text-heading)]">
          Interface
        </div>
        <button
          type="button"
          onClick={resetToDefaults}
          className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
        >
          Reset
        </button>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
            Look
          </span>
          <span className="text-right text-[11.5px] text-[var(--text-muted)]">
            {activeLook ? 'Bundles layout, font and shape' : 'Custom mix'}
          </span>
        </div>
        {/* One row of five: all the looks stay visible next to each other. */}
        <div className="grid grid-cols-5 gap-1.5">
          {LOOK_PRESETS.map((preset) => {
            const isActive = activeLook === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyLook(preset)}
                aria-pressed={isActive}
                title={preset.description}
                className={`rounded-lg border px-2.5 py-2 text-left text-[11.5px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent-bright)]'
                    : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>
      <Row
        title="Layout"
        options={LAYOUTS}
        value={prefs.appearanceLayout}
        onChange={(next) => update('appearanceLayout', next)}
      />
      <Row
        title="Style"
        options={STYLES}
        value={prefs.appearanceStyle}
        onChange={(next) => update('appearanceStyle', next)}
      />
      <Row
        title="Corners"
        options={CORNERS}
        value={prefs.appearanceCorners}
        onChange={(next) => update('appearanceCorners', next)}
      />
      <Row
        title="Font"
        options={FONTS}
        value={prefs.appearanceFont}
        onChange={(next) => update('appearanceFont', next)}
      />
      <Row
        title="Density"
        options={DENSITIES}
        value={prefs.appearanceDensity}
        onChange={(next) => update('appearanceDensity', next)}
      />
    </section>
  );
}
