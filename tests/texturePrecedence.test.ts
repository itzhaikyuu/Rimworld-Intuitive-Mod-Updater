import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderWithWinner } from '../src/utils/texturePrecedence';

test('moves the winner directly after the last other mod in the group', () => {
  const order = ['a', 'b', 'c', 'd'];
  assert.deepEqual(orderWithWinner(order, 'a', ['a', 'c']), ['b', 'c', 'a', 'd']);
});

test('leaves the order alone when the winner already loads last', () => {
  const order = ['a', 'b', 'c'];
  assert.deepEqual(orderWithWinner(order, 'c', ['a', 'c']), order);
});

test('ignores group members that are not in the load order', () => {
  const order = ['a', 'b', 'c'];
  assert.deepEqual(orderWithWinner(order, 'a', ['a', 'off', 'c']), [
    'b',
    'c',
    'a',
  ]);
});

test('returns the order unchanged when no other group member is enabled', () => {
  const order = ['a', 'b'];
  assert.deepEqual(orderWithWinner(order, 'a', ['a']), order);
});
