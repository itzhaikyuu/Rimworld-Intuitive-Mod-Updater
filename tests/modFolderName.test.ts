import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isNumericFolderName,
  pickModFolderName,
  sanitizeModFolderName,
} from '../electron/modFolderName';

test('a mod name becomes a folder name Windows accepts', () => {
  assert.equal(
    sanitizeModFolderName('[LFS] UI Rethemed - Main Bar'),
    '[LFS] UI Rethemed - Main Bar'
  );
  assert.equal(sanitizeModFolderName('A/B: Test? <Mod>'), 'A B Test Mod');
  assert.equal(sanitizeModFolderName('  spaced   out  '), 'spaced out');
  assert.equal(sanitizeModFolderName('trailing dots...'), 'trailing dots');
  assert.equal(sanitizeModFolderName(''), '');
  assert.equal(sanitizeModFolderName(undefined), '');
});

test('reserved device names are made safe', () => {
  assert.equal(sanitizeModFolderName('CON'), 'CON mod');
  assert.equal(sanitizeModFolderName('nul'), 'nul mod');
  assert.equal(sanitizeModFolderName('com1'), 'com1 mod');
});

test('very long names are cut without a trailing dot or space', () => {
  const name = sanitizeModFolderName(`${'a'.repeat(120)}. `);
  assert.equal(name.length, 80);
  assert.equal(name.endsWith('.'), false);
});

test('numeric workshop folder names are recognised', () => {
  assert.equal(isNumericFolderName('3826865706'), true);
  assert.equal(isNumericFolderName('Harmony'), false);
  assert.equal(isNumericFolderName('818773962 extra'), false);
  assert.equal(isNumericFolderName('123'), false);
});

test('a folder name already in use gets a suffix instead of a clash', () => {
  assert.equal(pickModFolderName('Harmony', []), 'Harmony');
  assert.equal(pickModFolderName('Harmony', ['Core', 'harmony']), 'Harmony (2)');
  assert.equal(
    pickModFolderName('Harmony', ['Harmony', 'Harmony (2)']),
    'Harmony (3)'
  );
});
