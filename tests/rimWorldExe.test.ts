import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findRimWorldExe, isRimWorldExeName } from '../electron/rimWorldExe';

async function gameFolder(exeName?: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rimu-exe-'));
  if (exeName) await fs.writeFile(path.join(dir, exeName), '', 'utf8');
  return dir;
}

test('accepts the 1.6 and 1.7 executable names', () => {
  assert.equal(isRimWorldExeName('RimWorldWin64.exe'), true);
  assert.equal(isRimWorldExeName('RimWorld.exe'), true);
  assert.equal(isRimWorldExeName('rimworld.exe'), true);
  assert.equal(isRimWorldExeName('RimWorldLinux'), false);
  assert.equal(isRimWorldExeName('steam_api64.dll'), false);
  assert.equal(isRimWorldExeName(''), false);
});

test('finds the executable in a 1.6 install', async () => {
  const dir = await gameFolder('RimWorldWin64.exe');
  assert.equal(findRimWorldExe(dir), path.join(dir, 'RimWorldWin64.exe'));
});

test('finds the executable in a 1.7 install', async () => {
  const dir = await gameFolder('RimWorld.exe');
  assert.equal(findRimWorldExe(dir), path.join(dir, 'RimWorld.exe'));
});

test('finds the native Linux executable on Linux and macOS', async () => {
  const dir = await gameFolder('RimWorldLinux');
  assert.equal(
    findRimWorldExe(dir, 'linux'),
    path.join(dir, 'RimWorldLinux')
  );
  assert.equal(findRimWorldExe(dir, 'win32'), '');
});

test('returns empty when the folder has no executable', async () => {
  const dir = await gameFolder();
  assert.equal(findRimWorldExe(dir), '');
  assert.equal(findRimWorldExe(''), '');
  assert.equal(findRimWorldExe(path.join(dir, 'missing')), '');
});
