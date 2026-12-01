import test from 'node:test';
import assert from 'node:assert/strict';
import {
  firstUnsafeArchiveEntry,
  isUnsafeArchiveEntry,
} from '../electron/zipSafety';

test('normal archive entries are accepted', () => {
  for (const entry of [
    'About/About.xml',
    'Textures/Things/Thing.png',
    'About\\About.xml',
    'folder',
    './About/About.xml',
  ]) {
    assert.equal(isUnsafeArchiveEntry(entry), false, entry);
  }
});

test('parent-directory traversal is rejected', () => {
  for (const entry of [
    '../evil.dll',
    '..\\evil.dll',
    'About/../../evil.txt',
    'a/b/../../../c',
  ]) {
    assert.equal(isUnsafeArchiveEntry(entry), true, entry);
  }
});

test('absolute paths are rejected', () => {
  for (const entry of [
    '/etc/passwd',
    '\\\\server\\share\\x',
    'C:\\Windows\\System32\\evil.dll',
    'D:/games/evil.dll',
    '//server/share/x',
  ]) {
    assert.equal(isUnsafeArchiveEntry(entry), true, entry);
  }
});

test('a double dot inside a name is not traversal', () => {
  for (const entry of ['About/About..xml', '..hidden/file.txt', 'a..b/c']) {
    assert.equal(isUnsafeArchiveEntry(entry), false, entry);
  }
});

test('the first offending entry is reported', () => {
  assert.equal(firstUnsafeArchiveEntry(['ok/a', '../b', '/c']), '../b');
  assert.equal(firstUnsafeArchiveEntry(['ok/a', 'ok/b']), null);
});
