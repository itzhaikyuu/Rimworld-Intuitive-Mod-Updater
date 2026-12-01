import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bumpVersion,
  compareVersions,
  isValidVersion,
  isVersionGreater,
  parseVersion,
  resolveReleaseVersion,
} from '../scripts/versioning';

test('parseVersion accepts only strict X.Y.Z', () => {
  assert.deepEqual(parseVersion('1.2.3'), [1, 2, 3]);
  assert.deepEqual(parseVersion(' 10.0.42 '), [10, 0, 42]);

  for (const invalid of ['1.2', 'v1.2.3', '1.2.3-beta', '1.2.3.4', '', 'latest']) {
    assert.equal(parseVersion(invalid), null, invalid);
    assert.equal(isValidVersion(invalid), false, invalid);
  }
});

test('bumpVersion increments the right segment and resets lower ones', () => {
  assert.equal(bumpVersion('1.2.3', 'patch'), '1.2.4');
  assert.equal(bumpVersion('1.2.9', 'patch'), '1.2.10');
  assert.equal(bumpVersion('1.2.3', 'minor'), '1.3.0');
  assert.equal(bumpVersion('0.9.9', 'minor'), '0.10.0');
  assert.equal(bumpVersion('1.2.3', 'major'), '2.0.0');
  assert.equal(bumpVersion('0.1.0', 'major'), '1.0.0');
});

test('bumpVersion rejects an invalid current version', () => {
  assert.throws(() => bumpVersion('1.2', 'patch'), /invalid current version/i);
});

test('resolveReleaseVersion defaults to a patch bump', () => {
  assert.equal(resolveReleaseVersion('1.2.3'), '1.2.4');
  assert.equal(resolveReleaseVersion('1.2.3', { bump: 'minor' }), '1.3.0');
  assert.equal(resolveReleaseVersion('1.2.3', { version: '2.0.0' }), '2.0.0');
});

test('resolveReleaseVersion rejects conflicting or malformed input', () => {
  assert.throws(
    () => resolveReleaseVersion('1.2.3', { bump: 'patch', version: '2.0.0' }),
    /either --version or --bump/i
  );
  assert.throws(
    () => resolveReleaseVersion('1.2.3', { version: 'v2.0.0' }),
    /invalid --version/i
  );
  assert.throws(
    () => resolveReleaseVersion('1.2.3', { bump: 'huge' as never }),
    /invalid/i
  );
});

test('version comparison treats segments numerically', () => {
  assert.equal(compareVersions('1.2.10', '1.2.9'), 1);
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
  assert.equal(compareVersions('1.1.9', '1.2.0'), -1);
  assert.equal(isVersionGreater('2.0.0', '1.9.9'), true);
  assert.equal(isVersionGreater('1.2.3', '1.2.3'), false);
  assert.throws(() => compareVersions('1.2', '1.2.3'), /invalid versions/i);
});
