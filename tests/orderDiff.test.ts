import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeOrderDiff } from '../src/utils/orderDiff';

test('an identical list reports no change', () => {
  const diff = summarizeOrderDiff(['a', 'b', 'c'], ['a', 'b', 'c']);
  assert.deepEqual(diff, {
    added: 0,
    removed: 0,
    orderChanged: false,
    identical: true,
  });
});

test('ids only in the snapshot count as added', () => {
  const diff = summarizeOrderDiff(['a', 'b', 'c'], ['a', 'b']);
  assert.equal(diff.added, 1);
  assert.equal(diff.removed, 0);
  assert.equal(diff.identical, false);
});

test('ids only in the current list count as removed', () => {
  const diff = summarizeOrderDiff(['a'], ['a', 'b', 'c']);
  assert.equal(diff.added, 0);
  assert.equal(diff.removed, 2);
});

test('the same set in another order is flagged without a count', () => {
  const diff = summarizeOrderDiff(['a', 'b', 'c'], ['c', 'b', 'a']);
  assert.equal(diff.added, 0);
  assert.equal(diff.removed, 0);
  assert.equal(diff.orderChanged, true);
  assert.equal(diff.identical, false);
});

test('an empty snapshot is not called identical when the list has mods', () => {
  const diff = summarizeOrderDiff([], ['a']);
  assert.equal(diff.removed, 1);
  assert.equal(diff.orderChanged, false);
  assert.equal(diff.identical, false);
});
