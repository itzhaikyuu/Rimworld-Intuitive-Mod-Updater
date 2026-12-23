import test from 'node:test';
import assert from 'node:assert/strict';
import { explainPlacement } from '../src/utils/whyHere';

const mods = [
  { packageId: 'a.core', name: 'A Core', enabled: true },
  { packageId: 'b.child', name: 'B Child', enabled: true, dependencies: ['A Core (a.core)'] },
  { packageId: 'c.other', name: 'C Other', enabled: true },
];

test('explainPlacement finds dependencies before and dependents after', () => {
  const result = explainPlacement('b.child', ['a.core', 'b.child', 'c.other'], mods);
  assert.equal(result.position, 2);
  assert.equal(result.total, 3);
  assert.equal(result.requires.length, 1);
  assert.equal(result.requires[0].packageId, 'a.core');
  assert.equal(result.requires[0].ok, true);
  assert.equal(result.problems.length, 0);
});

test('explainPlacement reports a dependency that comes after', () => {
  const result = explainPlacement('b.child', ['b.child', 'a.core'], mods);
  assert.equal(result.requires[0].ok, false);
  assert.equal(result.problems.length, 1);
});

test('explainPlacement reports a dependent that comes before', () => {
  const result = explainPlacement('a.core', ['b.child', 'a.core'], mods);
  assert.equal(result.requiredBy.length, 1);
  assert.equal(result.requiredBy[0].ok, false);
  assert.equal(result.problems.length >= 1, true);
});

test('explainPlacement handles an inactive mod', () => {
  const result = explainPlacement('b.child', ['a.core'], mods);
  assert.equal(result.position, 0);
  assert.equal(result.problems.length, 0);
});
