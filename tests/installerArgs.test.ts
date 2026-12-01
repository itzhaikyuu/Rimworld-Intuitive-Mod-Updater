import test from 'node:test';
import assert from 'node:assert/strict';
import { getInstallerArgs } from '../electron/installerArgs';

test('silent Windows updates ask the installer to relaunch the app', () => {
  const args = getInstallerArgs('win32');
  assert.deepEqual(args, ['--updated', '/S', '--force-run']);
  assert.ok(args.includes('/S'));
  assert.ok(args.includes('--force-run'));
});

test('other platforms only run the installer silently', () => {
  assert.deepEqual(getInstallerArgs('linux'), ['/S']);
  assert.deepEqual(getInstallerArgs('darwin'), ['/S']);
});
