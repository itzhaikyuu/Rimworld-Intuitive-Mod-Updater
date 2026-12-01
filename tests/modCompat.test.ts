import test from 'node:test';
import assert from 'node:assert/strict';
import { gameVersionLine, modCompat } from '../src/utils/modCompat';

test('gameVersionLine trims a full RimWorld version to its line', () => {
  assert.equal(gameVersionLine('1.7.5005 rev1082'), '1.7');
  assert.equal(gameVersionLine(''), '');
});

test('modCompat reports only the newest declared version', () => {
  const info = modCompat(['1.4', '1.5', '1.6', '1.7'], '1.7.5005');
  assert.equal(info.level, 'current');
  assert.equal(info.latest, '1.7');
  assert.deepEqual(info.declared, ['1.4', '1.5', '1.6', '1.7']);
  assert.equal(info.warning, '');
});

test('modCompat accepts a mod listing the running line among older ones', () => {
  const info = modCompat(['1.5', '1.6'], '1.6.1234');
  assert.equal(info.level, 'current');
  assert.equal(info.warning, '');
});

test('modCompat only warns for a mod one line behind', () => {
  const info = modCompat(['1.6'], '1.7.5005');
  assert.equal(info.level, 'behind');
  assert.equal(info.latest, '1.6');
  assert.match(info.warning, /may still work on 1\.7/);
  assert.doesNotMatch(info.warning, /will not work/);
});

test('modCompat warns without asserting for a mod far behind', () => {
  const info = modCompat(['1.4', '1.5'], '1.7.5005');
  assert.equal(info.level, 'behind');
  assert.equal(info.latest, '1.5');
  assert.match(info.warning, /may not work/);
  assert.doesNotMatch(info.warning, /will not work/);
});

test('modCompat flags a mod built for a newer game as a warning only', () => {
  const info = modCompat(['1.7'], '1.6.1234');
  assert.equal(info.level, 'newer');
  assert.match(info.warning, /may need the newer game version/);
});

test('modCompat badges the running line when a mod also declares a future one', () => {
  const info = modCompat(['1.6', '1.7', '2.0'], '1.7.5005');
  assert.equal(info.level, 'current');
  assert.equal(info.latest, '1.7');
  assert.equal(info.warning, '');
});

test('modCompat stays silent when no versions are declared', () => {
  const info = modCompat([], '1.7.5005');
  assert.equal(info.level, 'unknown');
  assert.equal(info.latest, '');
  assert.equal(info.warning, '');
});

test('modCompat stays silent without a known game version', () => {
  const info = modCompat(['1.6'], '');
  assert.equal(info.level, 'unknown');
  assert.equal(info.latest, '1.6');
  assert.equal(info.warning, '');
});
