import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectInstalledWorkshopKeys,
  findMissingDependencyIds,
} from '../src/utils/dependencies';

test('collectInstalledWorkshopKeys includes both workshop IDs and folders', () => {
  const keys = collectInstalledWorkshopKeys([
    { folder: 'Harmony', workshopId: '2009463077' },
    { folder: '818773962' },
    { folder: 'LocalMod' },
  ]);

  assert.equal(keys.has('Harmony'), true);
  assert.equal(keys.has('2009463077'), true);
  assert.equal(keys.has('818773962'), true);
  assert.equal(keys.has('LocalMod'), true);
});

test('a dependency installed under its mod name is not missing', () => {
  const installed = collectInstalledWorkshopKeys([
    { folder: 'Harmony', workshopId: '2009463077' },
  ]);

  const missing = findMissingDependencyIds({
    dependencyIds: ['2009463077', '2559574784'],
    installed,
    queued: [],
  });

  assert.deepEqual(missing, ['2559574784']);
});

test('queued dependencies are skipped so two mods do not queue the same dep', () => {
  const installed = new Set<string>();
  const missing = findMissingDependencyIds({
    dependencyIds: ['2009463077', '2009463077', '123456'],
    installed,
    queued: new Set(['2009463077']),
  });

  assert.deepEqual(missing, ['123456']);
});

test('duplicate dependency IDs are collapsed', () => {
  const missing = findMissingDependencyIds({
    dependencyIds: ['11111', '11111', '22222', ' '],
    installed: new Set(),
    queued: [],
  });

  assert.deepEqual(missing, ['11111', '22222']);
});

test('workshop-installed Harmony stops being re-downloaded as a dependency', () => {
  const installed = collectInstalledWorkshopKeys([
    { folder: 'Harmony', workshopId: '2009463077' },
    { folder: 'HugsLib', workshopId: '818773962' },
  ]);

  // Both were previously re-queued because matching used folder names only.
  assert.deepEqual(
    findMissingDependencyIds({
      dependencyIds: ['2009463077', '818773962'],
      installed,
      queued: [],
    }),
    []
  );
});
