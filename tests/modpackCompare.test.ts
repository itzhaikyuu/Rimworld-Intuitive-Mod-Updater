import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareModpacks,
  mergeModpacks,
  normalizeModpackSettings,
} from '../src/utils/modpackCompare';

const base = {
  name: 'Base',
  gameVersion: '1.6.4109',
  mods: [
    { workshopId: '111111111', packageId: 'ludeon.rimworld', name: 'Core' },
    { workshopId: '222222222', packageId: 'a.one', name: 'One' },
    { workshopId: '333333333', packageId: 'b.two', name: 'Two' },
  ],
  loadOrder: ['ludeon.rimworld', 'a.one', 'b.two'],
  settings: [{ name: 'One.xml', content: '<a/>' }],
};

const other = {
  name: 'Other',
  gameVersion: '1.6.4109',
  mods: [
    { workshopId: '222222222', packageId: 'a.one', name: 'One' },
    { workshopId: '444444444', packageId: 'c.three', name: 'Three' },
  ],
  loadOrder: ['a.one', 'c.three'],
  settings: [
    { name: 'One.xml', content: '<b/>' },
    { name: 'Three.xml', content: '<c/>' },
  ],
};

test('compareModpacks lists added and removed mods', () => {
  const diff = compareModpacks(base, other);
  assert.deepEqual(diff.added.map((mod) => mod.packageId), ['c.three']);
  assert.deepEqual(diff.removed.map((mod) => mod.packageId), ['ludeon.rimworld', 'b.two']);
  assert.equal(diff.shared.length, 1);
  assert.equal(diff.orderChanged, false);
  assert.deepEqual(diff.settingsChanged, ['one.xml']);
  assert.deepEqual(diff.settingsOnlyInBase, []);
});

test('compareModpacks sees a different relative order', () => {
  const reordered = {
    ...other,
    mods: [...other.mods, base.mods[2]],
    loadOrder: ['b.two', 'a.one', 'c.three'],
  };
  const diff = compareModpacks(base, reordered);
  assert.equal(diff.orderChanged, true);
});

test('mergeModpacks keeps the base and appends new mods', () => {
  const merged = mergeModpacks(base, other);
  assert.equal(merged.name, 'Base');
  assert.deepEqual(
    merged.mods.map((mod) => mod.packageId),
    ['ludeon.rimworld', 'a.one', 'b.two', 'c.three']
  );
  assert.deepEqual(merged.loadOrder, ['ludeon.rimworld', 'a.one', 'b.two', 'c.three']);
  // The base's copy of One.xml wins; Three.xml is added.
  assert.deepEqual(merged.settings?.map((item) => item.name), ['One.xml', 'Three.xml']);
  assert.equal(merged.settings?.find((item) => item.name === 'One.xml')?.content, '<a/>');
});

test('normalizeModpackSettings refuses paths and oversized files', () => {
  const result = normalizeModpackSettings([
    { name: 'ok.xml', content: '<ok/>' },
    { name: '../escape.xml', content: '<no/>' },
    { name: 'notxml.txt', content: 'no' },
    { name: 'big.xml', content: 'x'.repeat(600_000) },
    { name: 'ok.xml', content: 'duplicate' },
  ]);
  assert.deepEqual(result, [{ name: 'ok.xml', content: '<ok/>' }]);
});
