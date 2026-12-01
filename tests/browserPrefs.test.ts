import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampWarmTabs,
  DEFAULT_WARM_TABS,
  readWarmTabs,
  WARM_TABS_CHOICES,
} from '../src/utils/browserPrefs';

test('clamps the loaded-tab setting to a supported range', () => {
  assert.equal(clampWarmTabs(0), 1);
  assert.equal(clampWarmTabs(-5), 1);
  assert.equal(clampWarmTabs(99), 8);
  assert.equal(clampWarmTabs(2.6), 3);
});

test('falls back to the default for unusable stored values', () => {
  assert.equal(clampWarmTabs(undefined), DEFAULT_WARM_TABS);
  assert.equal(clampWarmTabs(null), DEFAULT_WARM_TABS);
  assert.equal(clampWarmTabs('not a number'), DEFAULT_WARM_TABS);
});

test('offers a low-memory option', () => {
  assert.ok(WARM_TABS_CHOICES.includes(1));
  assert.equal(WARM_TABS_CHOICES[0], 1);
});

function withFakeStorage<T>(entries: [string, string][], fn: () => T): T {
  const store = new Map<string, string>(entries);
  const fake = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  const original = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = fake;
  try {
    return fn();
  } finally {
    if (original === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = original;
    }
  }
}

test('a stored 1 from an older build migrates to the 8 default', () => {
  withFakeStorage([['rimu.browser.warmTabs', '1']], () => {
    assert.equal(readWarmTabs(), 8);
  });
});

test('a deliberate 1 after migrating is kept', () => {
  withFakeStorage(
    [
      ['rimu.browser.warmTabs', '1'],
      ['rimu.browser.warmTabsPrefsVersion', '2'],
    ],
    () => {
      assert.equal(readWarmTabs(), 1);
    }
  );
});

test('no stored preference reads as the 8 default', () => {
  withFakeStorage([], () => {
    assert.equal(readWarmTabs(), 8);
  });
});
