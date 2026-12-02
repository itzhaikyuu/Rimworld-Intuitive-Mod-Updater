import test from 'node:test';
import assert from 'node:assert/strict';
import { getInstallerArgs } from '../electron/installerArgs';

test('Windows updates show the installer wizard and relaunch the app', () => {
  const args = getInstallerArgs('win32');
  assert.deepEqual(args, ['--updated', '--force-run']);
  // A silent run can exit 0 without installing anything, so it must not be used.
  assert.ok(!args.includes('/S'));
  assert.ok(args.includes('--force-run'));
});

test('other platforms only run the installer silently', () => {
  assert.deepEqual(getInstallerArgs('linux'), ['/S']);
  assert.deepEqual(getInstallerArgs('darwin'), ['/S']);
});
