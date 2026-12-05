import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { parseBackupFolderName } from '../electron/modBackups';

test('backup folder names split on the timestamp, not the first dash', () => {
  const parsed = parseBackupFolderName('Some-Mod-Name-2026-01-02T03-04-05-678Z');
  assert.ok(parsed);
  assert.equal(parsed!.modId, 'Some-Mod-Name');
  assert.equal(parsed!.takenAt, '2026-01-02T03:04:05.678Z');
});

test('a folder that is not a RIMU backup is rejected', () => {
  assert.equal(parseBackupFolderName('SomeMod'), null);
  assert.equal(parseBackupFolderName('SomeMod-2026-01-02'), null);
  assert.equal(parseBackupFolderName(''), null);
});

test('the parsed timestamp sorts newest first as a string', () => {
  const older = parseBackupFolderName('A-2026-01-02T03-04-05-678Z');
  const newer = parseBackupFolderName('A-2026-02-02T03-04-05-678Z');
  assert.ok(older && newer);
  assert.ok(newer!.takenAt.localeCompare(older!.takenAt) > 0);
});

test('windows-style folder names keep their dots', () => {
  const parsed = parseBackupFolderName('ludeon.rimworld.mod-2026-03-04T05-06-07-890Z');
  assert.ok(parsed);
  assert.equal(path.basename(parsed!.modId), 'ludeon.rimworld.mod');
  assert.equal(parsed!.takenAt, '2026-03-04T05:06:07.890Z');
});
