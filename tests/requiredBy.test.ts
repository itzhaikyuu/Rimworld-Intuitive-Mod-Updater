import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeModsRequiring,
  packageIdFromDependency,
  summarizeRequiredBy,
  type DependencyCarrier,
} from '../src/utils/requiredBy';

const harmony: DependencyCarrier = {
  folder: 'Harmony',
  name: 'Harmony',
  packageId: 'brrainz.harmony',
  enabled: true,
  dependencies: [],
};

const hugslib: DependencyCarrier = {
  folder: 'HugsLib',
  name: 'HugsLib',
  packageId: 'unlimitedhugs.hugslib',
  enabled: true,
  dependencies: [],
};

const achtung: DependencyCarrier = {
  folder: 'Achtung',
  name: 'Achtung!',
  packageId: 'brrainz.achtung',
  enabled: true,
  dependencies: ['Harmony (brrainz.harmony)'],
};

test('the scan format is read back to a package id', () => {
  assert.equal(
    packageIdFromDependency('Harmony (brrainz.harmony · 2009463077)'),
    'brrainz.harmony'
  );
  assert.equal(packageIdFromDependency('Harmony (brrainz.harmony)'), 'brrainz.harmony');
  assert.equal(packageIdFromDependency('brrainz.harmony'), 'brrainz.harmony');
  assert.equal(packageIdFromDependency('   '), '');
});

test('a dependency in the scanned format is found', () => {
  assert.deepEqual(activeModsRequiring('brrainz.harmony', [harmony, achtung]), [
    'Achtung!',
  ]);
});

test('a switched-off dependent is ignored', () => {
  const disabled = { ...achtung, enabled: false };
  assert.deepEqual(
    activeModsRequiring('brrainz.harmony', [harmony, disabled]),
    []
  );
});

test('matching ignores case and surrounding space', () => {
  const noisy = { ...achtung, dependencies: ['Harmony ( Brrainz.Harmony )'] };
  assert.deepEqual(activeModsRequiring('  BRRAINZ.Harmony ', [noisy]), [
    'Achtung!',
  ]);
  assert.deepEqual(activeModsRequiring('brrainz.harmony.extra', [noisy]), []);
});

test('a mod that depends on itself is not listed', () => {
  const selfReferencing = {
    ...harmony,
    dependencies: ['Harmony (brrainz.harmony)'],
  };
  assert.deepEqual(activeModsRequiring('brrainz.harmony', [selfReferencing]), []);
});

test('several dependents are sorted and listed once each', () => {
  const zeta = {
    folder: 'Zeta',
    name: 'Zeta',
    packageId: 'local.zeta',
    enabled: true,
    dependencies: ['Harmony (brrainz.harmony)'],
  };
  const alpha = { ...zeta, folder: 'Alpha', name: 'Alpha', packageId: 'local.alpha' };
  const again = { ...alpha, folder: 'AlphaCopy' };
  assert.deepEqual(
    activeModsRequiring('brrainz.harmony', [zeta, alpha, again, harmony, hugslib]),
    ['Alpha', 'Zeta']
  );
});

test('no target package id gives no answer', () => {
  assert.deepEqual(activeModsRequiring('', [achtung]), []);
});

test('a long list is cut to three names plus a count', () => {
  const summary = summarizeRequiredBy(['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(summary.names, ['A', 'B', 'C']);
  assert.equal(summary.more, 2);
  assert.deepEqual(summarizeRequiredBy(['A']), { names: ['A'], more: 0 });
});
