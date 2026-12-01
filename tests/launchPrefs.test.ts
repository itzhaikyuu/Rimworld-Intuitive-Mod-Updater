import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeLaunchPrefs } from '../src/utils/launchPrefs';

test('accepts known option ids and numeric dimensions', () => {
  const prefs = sanitizeLaunchPrefs({
    selected: ['vulkan', 'resolution'],
    width: 2560,
    height: 1440,
  });
  assert.deepEqual(prefs.selected, ['vulkan', 'resolution']);
  assert.equal(prefs.width, 2560);
  assert.equal(prefs.height, 1440);
});

test('drops unknown option ids and invalid dimensions', () => {
  const prefs = sanitizeLaunchPrefs({
    selected: ['popupwindow', '--inject', 42],
    width: 'huge',
    height: Number.NaN,
  });
  assert.deepEqual(prefs.selected, ['popupwindow']);
  assert.equal(prefs.width, 1920);
  assert.equal(prefs.height, 1080);
});

test('falls back for null or malformed payloads', () => {
  for (const raw of [null, undefined, 'nope', 7, []]) {
    const prefs = sanitizeLaunchPrefs(raw);
    assert.deepEqual(prefs.selected, ['popupwindow']);
    assert.equal(prefs.width, 1920);
    assert.equal(prefs.height, 1080);
  }
});
