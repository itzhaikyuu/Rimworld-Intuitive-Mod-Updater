import test from 'node:test';
import assert from 'node:assert/strict';
import { backupNameSlug, parseBackupFileName } from '../electron/backupNames';

test('reads the instance id and timestamp from a new backup name', () => {
  const parsed = parseBackupFileName(
    'Fallout-The-Deep-Strip-1-7-2026-12-01T14-52-03-fallout-the-deep-strip-1-7-k3j2.zip'
  );
  assert.equal(parsed.name, 'Fallout The Deep Strip 1 7');
  assert.equal(parsed.instanceId, 'fallout-the-deep-strip-1-7-k3j2');
  assert.equal(parsed.createdAt, '2026-12-01T14:52:03Z');
});

test('older backups have no instance id and still parse', () => {
  const plain = parseBackupFileName('Default-2026-11-30T08-15-02.zip');
  assert.equal(plain.name, 'Default');
  assert.equal(plain.instanceId, '');
  assert.equal(plain.createdAt, '2026-11-30T08:15:02Z');

  // The PowerShell fallback appended a marker that is not an id.
  const fallback = parseBackupFileName('Default-2026-11-30T08-15-02-backup.zip');
  assert.equal(fallback.name, 'Default');
  assert.equal(fallback.instanceId, '');
});

test('the name slug matches what the instance folder is called', () => {
  assert.equal(
    backupNameSlug('Fallout-The-Deep-Strip-1-7-2026-12-01T14-52-03-fallout-the-deep-strip-1-7-k3j2.zip'),
    'fallout-the-deep-strip-1-7'
  );
  assert.equal(
    backupNameSlug('My-Instance-2026-11-30T08-15-02.zip'),
    'my-instance'
  );
});

test('a name that carries no timestamp still yields a usable label', () => {
  const parsed = parseBackupFileName('handmade.zip');
  assert.equal(parsed.name, 'handmade');
  assert.equal(parsed.instanceId, '');
  assert.equal(parsed.createdAt, '');
});
