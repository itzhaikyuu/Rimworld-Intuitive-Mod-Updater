import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { isInsideAnyRoot, normalizePathForCompare } from '../electron/pathGuard';

// Windows-style paths are compared case-insensitively and with backslashes;
// POSIX paths case-sensitively. Both are exercised through the flag rather than
// through process.platform, so the test says the same thing everywhere.
const WIN = true;
const POSIX = false;

test('a path inside a root is accepted', () => {
  const root = path.resolve('/opt/rimu/mods');
  const target = path.join(root, 'Some Mod', 'About');
  assert.equal(isInsideAnyRoot(target, [root], POSIX), true);
});

test('the root itself counts as inside', () => {
  const root = path.resolve('/opt/rimu/mods');
  assert.equal(isInsideAnyRoot(root, [root], POSIX), true);
});

test('a sibling folder sharing a prefix is refused', () => {
  const root = path.resolve('/opt/rimu/mods');
  const sibling = path.resolve('/opt/rimu/mods-backup/evil');
  assert.equal(isInsideAnyRoot(sibling, [root], POSIX), false);
});

test('a traversal out of the root is refused', () => {
  const root = path.resolve('/opt/rimu/mods');
  const escaped = path.resolve(root, '..', '..', 'etc', 'passwd');
  assert.equal(isInsideAnyRoot(escaped, [root], POSIX), false);
});

test('Windows paths are compared without regard to case', () => {
  assert.equal(
    isInsideAnyRoot('C:\\Users\\Me\\AppData\\RIMU\\x', ['c:\\users\\me\\appdata\\rimu'], WIN),
    true
  );
  assert.equal(
    normalizePathForCompare('C:\\Users\\Me\\RIMU', WIN),
    'c:\\users\\me\\rimu'
  );
});

test('POSIX paths keep their case', () => {
  assert.equal(
    isInsideAnyRoot('/home/me/rimu/x', ['/home/me/RIMU'], POSIX),
    false
  );
});

test('empty targets and roots are refused rather than treated as a match', () => {
  assert.equal(isInsideAnyRoot('', ['/opt/rimu'], POSIX), false);
  assert.equal(isInsideAnyRoot('   ', ['/opt/rimu'], POSIX), false);
  assert.equal(isInsideAnyRoot('/opt/rimu/x', ['', '  '], POSIX), false);
});

test('any one of several roots is enough', () => {
  const roots = ['/opt/rimu', '/games/RimWorld', '/home/me/.config/unity3d'];
  assert.equal(isInsideAnyRoot('/games/RimWorld/Mods/a', roots, POSIX), true);
  assert.equal(isInsideAnyRoot('/home/me/.config/unity3d/x', roots, POSIX), true);
  assert.equal(isInsideAnyRoot('/home/me/Downloads/a', roots, POSIX), false);
});
