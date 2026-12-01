import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveInstanceBackend } from '../electron/instanceBackend';

test('auto means standalone even when RimSort is installed', () => {
  assert.equal(resolveInstanceBackend('auto', true), 'standalone');
  assert.equal(resolveInstanceBackend('auto', false), 'standalone');
});

test('standalone is never upgraded to another backend', () => {
  assert.equal(resolveInstanceBackend('standalone', true), 'standalone');
});

test('RimSort only owns instances when it is chosen and present', () => {
  assert.equal(resolveInstanceBackend('rimsort', true), 'rimsort');
  assert.equal(resolveInstanceBackend('rimsort', false), 'standalone');
});

test('RimPy is honoured as an explicit choice', () => {
  assert.equal(resolveInstanceBackend('rimpy', true), 'rimpy');
  assert.equal(resolveInstanceBackend('rimpy', false), 'rimpy');
});
