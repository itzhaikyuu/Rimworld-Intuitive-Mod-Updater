import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findDuplicateCopies,
  isLocalWorkshopPair,
} from '../src/utils/duplicateCopies';

test('finds a local copy next to a Workshop copy', () => {
  const result = findDuplicateCopies([
    { id: '1', folder: 'SomeMod', packageId: 'author.mod', name: 'Some Mod', enabled: true },
    { id: '2', folder: '1234567890', workshopId: '1234567890', packageId: 'author.mod', name: 'Some Mod', enabled: false },
    { id: '3', folder: 'Other', packageId: 'other.mod', name: 'Other', enabled: true },
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].packageId, 'author.mod');
  assert.equal(result[0].hasLocal, true);
  assert.equal(result[0].hasWorkshop, true);
  assert.equal(isLocalWorkshopPair(result[0]), true);
  assert.deepEqual(result[0].folders, ['SomeMod', '1234567890']);
});

test('ignores core, DLC and single copies', () => {
  const result = findDuplicateCopies([
    { id: '1', folder: 'Core', packageId: 'ludeon.rimworld', name: 'Core', enabled: true, isCore: true },
    { id: '2', folder: 'Copy', packageId: 'ludeon.rimworld', name: 'Core', enabled: true },
    { id: '3', folder: 'Only', packageId: 'one.mod', name: 'One', enabled: true },
  ]);
  assert.equal(result.length, 0);
});
