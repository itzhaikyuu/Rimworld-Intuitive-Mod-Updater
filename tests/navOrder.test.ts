import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NAV_ORDER,
  moveNavItem,
  orderNavItems,
  sanitizeNavOrder,
} from '../src/utils/navOrder';

test('a stored order is kept as it was saved', () => {
  const saved = [
    'instances',
    'updater',
    'downloaded',
    'textures',
    'troubleshooting',
    'downloader',
    'fcp',
    'escp',
    'shared',
    'git',
  ];
  assert.deepEqual(sanitizeNavOrder(saved), saved);
});

test('unknown and duplicate ids are dropped, missing tabs are appended', () => {
  assert.deepEqual(sanitizeNavOrder(['updater', 'gone', 'updater', 'escp']), [
    'updater',
    'escp',
    'downloader',
    'downloaded',
    'textures',
    'troubleshooting',
    'fcp',
    'instances',
    'shared',
    'git',
  ]);
  assert.deepEqual(sanitizeNavOrder(null), DEFAULT_NAV_ORDER);
  assert.deepEqual(sanitizeNavOrder('nonsense'), DEFAULT_NAV_ORDER);
});

test('a visible subset is drawn in the saved order', () => {
  const items = [
    { id: 'updater' as const, label: 'Updater' },
    { id: 'downloaded' as const, label: 'Installed Mods' },
    { id: 'downloader' as const, label: 'Downloader' },
  ];
  const order = sanitizeNavOrder(['downloaded', 'downloader', 'updater']);
  assert.deepEqual(
    orderNavItems(items, order).map((item) => item.id),
    ['downloaded', 'downloader', 'updater']
  );
});

test('moving a tab inside the visible list keeps hidden tabs after it', () => {
  const visible = ['updater', 'downloader', 'downloaded'] as const;
  const full = sanitizeNavOrder([
    'updater',
    'downloader',
    'downloaded',
    'textures',
    'troubleshooting',
    'fcp',
    'escp',
    'instances',
    'shared',
    'git',
  ]);

  // Drag Downloader to the front.
  assert.deepEqual(moveNavItem([...visible], full, 'downloader', 0), [
    'downloader',
    'updater',
    'downloaded',
    'textures',
    'troubleshooting',
    'fcp',
    'escp',
    'instances',
    'shared',
    'git',
  ]);

  // Drag Updater to the end of what is on screen.
  assert.deepEqual(moveNavItem([...visible], full, 'updater', 2), [
    'downloader',
    'downloaded',
    'updater',
    'textures',
    'troubleshooting',
    'fcp',
    'escp',
    'instances',
    'shared',
    'git',
  ]);
});

test('an out-of-range target clamps instead of dropping the tab', () => {
  const visible = ['updater', 'downloader'] as const;
  const result = moveNavItem([...visible], DEFAULT_NAV_ORDER, 'updater', 99);
  assert.deepEqual(result.slice(0, 2), ['downloader', 'updater']);
  assert.equal(result.length, DEFAULT_NAV_ORDER.length);
});
