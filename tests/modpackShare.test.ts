import assert from 'node:assert/strict';
import test from 'node:test';
import { rawUrlFor } from '../electron/shareUrls';

test('a dpaste page link is read from its plain-text address', () => {
  assert.equal(
    rawUrlFor('https://dpaste.com/ABCD23456'),
    'https://dpaste.com/ABCD23456.txt'
  );
  assert.equal(
    rawUrlFor('  https://dpaste.com/ABCD23456  '),
    'https://dpaste.com/ABCD23456.txt'
  );
});

test('addresses that already serve text are used as given', () => {
  assert.equal(
    rawUrlFor('https://dpaste.com/ABCD23456.txt'),
    'https://dpaste.com/ABCD23456.txt'
  );
  assert.equal(
    rawUrlFor('https://gist.githubusercontent.com/a/b/raw/pack.json'),
    'https://gist.githubusercontent.com/a/b/raw/pack.json'
  );
  assert.equal(
    rawUrlFor('https://raw.githubusercontent.com/a/b/main/pack.rimu-modpack'),
    'https://raw.githubusercontent.com/a/b/main/pack.rimu-modpack'
  );
});

test('anything that is not https is refused before a request is made', () => {
  assert.equal(rawUrlFor('http://dpaste.com/ABCD23456'), null);
  assert.equal(rawUrlFor('file:///C:/packs/pack.rimu-modpack'), null);
  assert.equal(rawUrlFor('javascript:alert(1)'), null);
  assert.equal(rawUrlFor('dpaste.com/ABCD23456'), null);
  assert.equal(rawUrlFor(''), null);
});
