import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  isRimSortInstanceFolder,
  parseSaveDataFolder,
  resolveRimSortModsFolder,
} from '../electron/sorterPaths';

test('reads the save folder RimSort passes to the game', () => {
  assert.equal(
    parseSaveDataFolder(
      '-savedatafolder=C:\\Games\\RimWorld\\SaveData -other'
    ),
    'C:\\Games\\RimWorld\\SaveData'
  );
  assert.equal(
    parseSaveDataFolder('-savedatafolder="C:\\My Games\\SaveData"'),
    'C:\\My Games\\SaveData'
  );
  // RimSort stores run_args as an array in newer versions.
  assert.equal(
    parseSaveDataFolder([
      '--something',
      '-savedatafolder=C:\\Instances\\Fallout\\SaveData',
    ]),
    'C:\\Instances\\Fallout\\SaveData'
  );
  assert.equal(parseSaveDataFolder(['-other-arg']), '');
  assert.equal(parseSaveDataFolder(undefined), '');
  assert.equal(parseSaveDataFolder(''), '');
});

test('treats RimSort local_folder as the Mods folder it usually is', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rimu-sorter-'));
  const mods = path.join(root, 'Mods');
  await fs.mkdir(mods, { recursive: true });
  await fs.mkdir(path.join(mods, 'SomeMod'), { recursive: true });

  assert.equal(resolveRimSortModsFolder(mods), mods);

  // Some entries point at the instance root instead of the Mods folder.
  const nested = await fs.mkdtemp(path.join(os.tmpdir(), 'rimu-sorter-'));
  await fs.mkdir(path.join(nested, 'Mods', 'OtherMod'), { recursive: true });
  assert.equal(
    resolveRimSortModsFolder(nested),
    path.join(nested, 'Mods')
  );

  const empty = await fs.mkdtemp(path.join(os.tmpdir(), 'rimu-sorter-'));
  assert.equal(resolveRimSortModsFolder(empty), empty);
  assert.equal(resolveRimSortModsFolder(''), '');
});

test('only deletes folders that are RimSort instances', () => {
  const dataDir = path.join('C:', 'Users', 'someone', 'AppData', 'Local', 'RimSort');

  assert.equal(
    isRimSortInstanceFolder(
      dataDir,
      path.join(dataDir, 'instances', 'Fallout-The-Deep-Strip-1.7')
    ),
    true
  );
  // The instances folder itself, and anything outside it, is refused.
  assert.equal(isRimSortInstanceFolder(dataDir, path.join(dataDir, 'instances')), false);
  assert.equal(isRimSortInstanceFolder(dataDir, dataDir), false);
  assert.equal(
    isRimSortInstanceFolder(
      dataDir,
      path.join('C:', 'Users', 'someone', 'Documents', 'RIMU', 'Instances', 'Fallout')
    ),
    false
  );
  // A nested path inside an instance is not the instance folder itself.
  assert.equal(
    isRimSortInstanceFolder(
      dataDir,
      path.join(dataDir, 'instances', 'Fallout-The-Deep-Strip-1.7', 'Mods')
    ),
    false
  );
  assert.equal(isRimSortInstanceFolder('', ''), false);
});
