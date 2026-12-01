import assert from 'node:assert/strict';
import test from 'node:test';
import type { DownloadedMod } from '../src/types/mods';
import {
  sortModsByKey,
  sortModsForDisplay,
} from '../src/utils/sortInstalledMods';

function mod(
  packageId: string,
  name: string,
  enabled: boolean
): DownloadedMod {
  return {
    id: `disk-${packageId}`,
    folder: packageId,
    packageId,
    name,
    author: 'author',
    version: '1.0.0',
    supportedVersions: ['1.6'],
    sizeLabel: '1 MB',
    installedAt: '2026-01-01',
    enabled,
    source: 'Disk Scan',
    dependencies: [],
    description: '',
  };
}

test('active mods follow ModsConfig.xml load order', () => {
  const mods = [
    mod('z.mod', 'Zeta', true),
    mod('a.mod', 'Alpha', true),
    mod('m.mod', 'Mike', true),
  ];
  const ordered = sortModsForDisplay(mods, ['m.mod', 'z.mod', 'a.mod']);
  assert.deepEqual(
    ordered.map((m) => m.packageId),
    ['m.mod', 'z.mod', 'a.mod']
  );
});

test('disabled mods come after active ones, alphabetically', () => {
  const mods = [
    mod('b.mod', 'Beta', false),
    mod('a.mod', 'Alpha', false),
    mod('z.mod', 'Zeta', true),
  ];
  const ordered = sortModsForDisplay(mods, ['z.mod']);
  assert.deepEqual(
    ordered.map((m) => m.packageId),
    ['z.mod', 'a.mod', 'b.mod']
  );
});

test('matching is case-insensitive and ignores unknown ids', () => {
  const mods = [mod('A.Mod', 'Alpha', true), mod('b.mod', 'Beta', true)];
  const ordered = sortModsForDisplay(mods, ['a.mod', 'missing.mod']);
  assert.deepEqual(
    ordered.map((m) => m.packageId),
    ['A.Mod', 'b.mod']
  );
});

test('enabled mods missing from the active list still rank above disabled', () => {
  const mods = [mod('x.mod', 'Xray', false), mod('y.mod', 'Yankee', true)];
  const ordered = sortModsForDisplay(mods, []);
  assert.deepEqual(
    ordered.map((m) => m.packageId),
    ['y.mod', 'x.mod']
  );
});

test('sortModsByKey sorts by name case-insensitively and numerically', () => {
  const mods = [
    mod('b.mod', 'mod 10', true),
    mod('a.mod', 'Mod 2', true),
    mod('c.mod', 'alpha', true),
  ];
  const ordered = sortModsByKey(mods, 'name', true);
  assert.deepEqual(
    ordered.map((m) => m.name),
    ['alpha', 'Mod 2', 'mod 10']
  );
  const reversed = sortModsByKey(mods, 'name', false);
  assert.deepEqual(
    reversed.map((m) => m.name),
    ['mod 10', 'Mod 2', 'alpha']
  );
});

test('sortModsByKey puts mods without a workshop id last in both directions', () => {
  const withId = { ...mod('a.mod', 'Alpha', true), workshopId: '200' };
  const withoutId = mod('b.mod', 'Beta', true);
  const other = { ...mod('c.mod', 'Gamma', true), workshopId: '100' };
  const mods = [withoutId, withId, other];
  assert.deepEqual(
    sortModsByKey(mods, 'workshopId', true).map((m) => m.packageId),
    ['c.mod', 'a.mod', 'b.mod']
  );
  assert.deepEqual(
    sortModsByKey(mods, 'workshopId', false).map((m) => m.packageId),
    ['a.mod', 'c.mod', 'b.mod']
  );
});

test('sortModsByKey reverses the load-order list without re-sorting it', () => {
  const mods = [mod('a.mod', 'Alpha', true), mod('b.mod', 'Beta', true)];
  assert.deepEqual(
    sortModsByKey(mods, 'loadOrder', false).map((m) => m.packageId),
    ['b.mod', 'a.mod']
  );
});
