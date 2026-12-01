import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readStoredTabs,
  restoreBrowserTab,
  writeStoredTabs,
} from '../src/utils/browserTabsStore';
import type { BrowserTab } from '../src/types/mods';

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

function tab(id: string, url: string, title = ''): BrowserTab {
  return {
    id,
    url,
    title,
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
    detectedWorkshopId: null,
  };
}

test('remembers the open Workshop tabs and the active one', () => {
  withFakeStorage([], () => {
    const tabs = [
      tab('tab-1', 'https://steamcommunity.com/sharedfiles/filedetails/?id=2009463077'),
      tab('tab-2', 'https://steamcommunity.com/app/294100/workshop/'),
    ];
    writeStoredTabs(tabs, 'tab-2');

    const stored = readStoredTabs();
    assert.equal(stored.tabs.length, 2);
    assert.equal(stored.tabs[0]?.url, tabs[0]?.url);
    assert.equal(stored.activeId, 'tab-2');

    const restored = restoreBrowserTab(stored.tabs[0]!);
    assert.equal(restored.detectedWorkshopId, '2009463077');
    assert.equal(restored.isLoading, false);
    assert.equal(restored.canGoBack, false);
  });
});

test('never stores non-web URLs', () => {
  withFakeStorage([], () => {
    writeStoredTabs(
      [
        tab('tab-1', 'https://steamcommunity.com/'),
        tab('tab-2', 'javascript:alert(1)'),
        tab('tab-3', 'file:///C:/Windows/System32/calc.exe'),
      ],
      'tab-1'
    );
    const stored = readStoredTabs();
    assert.deepEqual(
      stored.tabs.map((item) => item.url),
      ['https://steamcommunity.com/']
    );
  });
});

test('an unusable active id falls back to the first restored tab', () => {
  withFakeStorage([], () => {
    writeStoredTabs([tab('tab-1', 'https://steamcommunity.com/')], 'tab-404');
    assert.equal(readStoredTabs().activeId, 'tab-1');
  });
});

test('missing or broken storage yields no tabs instead of throwing', () => {
  withFakeStorage([], () => {
    assert.deepEqual(readStoredTabs(), { tabs: [], activeId: '' });
  });
  withFakeStorage([['rimu.browser.tabs', '{not json']], () => {
    assert.deepEqual(readStoredTabs(), { tabs: [], activeId: '' });
  });
});
