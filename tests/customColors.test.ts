import test from 'node:test';
import assert from 'node:assert/strict';
import {
  customColorVars,
  customColorsAreLight,
  normalizeHex,
  readColorsForTheme,
  themeHasCustomColors,
  writeColorsForTheme,
} from '../src/utils/customColors';

test('normalises the hex forms users actually type', () => {
  assert.equal(normalizeHex('#E59A38'), '#e59a38');
  assert.equal(normalizeHex('e59a38'), '#e59a38');
  assert.equal(normalizeHex('  #ABC '), '#aabbcc');
  assert.equal(normalizeHex('#12345'), null);
  assert.equal(normalizeHex('orange'), null);
  assert.equal(normalizeHex(''), null);
});

test('keeps the preset when neither color is chosen', () => {
  assert.deepEqual(customColorVars({ accent: null, background: null }), {});
});

test('picks readable text on a light accent and on a dark accent', () => {
  const light = customColorVars({ accent: '#facc15', background: null });
  assert.equal(light['--accent'], '#facc15');
  assert.equal(light['--accent-fg'], '#0b0f14');
  assert.match(light['--bg-selected'], /^rgba\(250, 204, 21, 0\.14\)$/);

  const dark = customColorVars({ accent: '#3b1d6e', background: null });
  assert.equal(dark['--accent-fg'], '#ffffff');
  // A dark accent has to brighten on hover, not darken.
  assert.notEqual(dark['--accent-hover'], dark['--accent']);
  assert.equal(dark['--bg-canvas'], undefined);
});

test('shades a dark background upwards and a light one downwards', () => {
  const dark = customColorVars({ accent: null, background: '#101820' });
  assert.equal(dark['--bg-canvas'], '#101820');
  assert.equal(dark['--text-primary'], '#e6edf3');
  // Hover and surface must be lighter than the canvas on a dark theme.
  const lighten = (hex: string) => parseInt(hex.slice(1, 3), 16);
  assert.ok(lighten(dark['--bg-surface']) > lighten('#101820'));
  assert.ok(lighten(dark['--bg-surface-hover']) > lighten(dark['--bg-surface']));

  const light = customColorVars({ accent: null, background: '#f3ede4' });
  assert.equal(light['--bg-canvas'], '#f3ede4');
  assert.equal(light['--text-primary'], '#17212e');
  assert.ok(lighten(light['--border-subtle']) < lighten('#f3ede4'));
});

test('decides the dark class from the custom background', () => {
  assert.equal(
    customColorsAreLight({ accent: '#2dd4bf', background: '#101820' }),
    false
  );
  assert.equal(
    customColorsAreLight({ accent: null, background: '#f3ede4' }),
    true
  );
  // No custom background means the dark default, not a light flip.
  assert.equal(customColorsAreLight({ accent: '#2dd4bf', background: null }), false);
});

test('ignores an invalid stored color instead of applying junk', () => {
  const vars = customColorVars({ accent: 'not-a-color', background: '#101820' });
  assert.equal(vars['--accent'], undefined);
  assert.equal(vars['--bg-canvas'], '#101820');
});

function withFakeStorage(run: () => void): void {
  const store = new Map<string, string>();
  const fake = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  const original = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = fake;
  try {
    run();
  } finally {
    (globalThis as { localStorage?: unknown }).localStorage = original;
  }
}

test('keeps each theme own colors separate', () => {
  withFakeStorage(() => {
    writeColorsForTheme('dark', { accent: '#22d3ee', background: null });
    writeColorsForTheme('light', { accent: null, background: '#ffffff' });

    assert.deepEqual(readColorsForTheme('dark'), {
      accent: '#22d3ee',
      background: null,
    });
    assert.deepEqual(readColorsForTheme('light'), {
      accent: null,
      background: '#ffffff',
    });
    // A theme nobody edited still follows its preset.
    assert.equal(themeHasCustomColors('skyrim-nord'), false);
  });
});

test('clearing both colors forgets the theme overrides', () => {
  withFakeStorage(() => {
    writeColorsForTheme('dark', { accent: '#22d3ee', background: null });
    writeColorsForTheme('dark', { accent: null, background: null });

    assert.equal(themeHasCustomColors('dark'), false);
    assert.deepEqual(readColorsForTheme('dark'), {
      accent: null,
      background: null,
    });
  });
});
