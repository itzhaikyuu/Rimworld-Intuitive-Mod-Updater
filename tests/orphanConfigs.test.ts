import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';
import {
  findOrphanConfigs,
  normalizeConfigKey,
  quarantineConfigFiles,
  readConfigFileNames,
} from '../electron/orphanConfigs';

const ids = ['author.coolmod', 'ludeon.rimworld', 'erdelf.humanoidalienraces'];
const names = ['Cool Mod', 'Humanoid Alien Races'];

test('an exact packageId keeps its config file', () => {
  assert.deepEqual(findOrphanConfigs(['author.coolmod.xml'], ids, names), []);
});

test('the last packageId segment keeps a file named after the mod', () => {
  assert.deepEqual(findOrphanConfigs(['CoolMod.xml'], ids, names), []);
});

test('a display name match keeps the file', () => {
  assert.deepEqual(
    findOrphanConfigs(['Humanoid Alien Races.xml'], ids, names),
    []
  );
});

test('system config files are never reported', () => {
  assert.deepEqual(
    findOrphanConfigs(['ModsConfig.xml', 'Prefs.xml', 'KeyPrefs.xml', 'notes.txt'], ids, names),
    []
  );
});

test('an unrelated config file is reported', () => {
  assert.deepEqual(
    findOrphanConfigs(['CompletelyUnknownMod.xml'], ids, names),
    ['CompletelyUnknownMod.xml']
  );
});

test('overlap shorter than six characters does not count as a match', () => {
  // "Cool" is four characters: too short to claim CoolMod.xml for coolmod2.
  assert.deepEqual(findOrphanConfigs(['Cool.xml'], ['x.coolmod2'], []), ['Cool.xml']);
  // Six characters do match.
  assert.deepEqual(findOrphanConfigs(['CoolMod.xml'], ['x.coolmod2'], []), []);
});

test('normalizeConfigKey strips noise but keeps dots', () => {
  assert.equal(normalizeConfigKey(' Some_Mod-Name.XML '), 'somemodname');
  assert.equal(normalizeConfigKey('author.mod'), 'author.mod');
});

test('quarantine moves files and refuses path separators', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-orphan-'));
  try {
    const configDir = path.join(root, 'Config');
    const quarantineDir = path.join(root, 'quarantine');
    await fsp.mkdir(configDir, { recursive: true });
    await fsp.writeFile(path.join(configDir, 'OldMod.xml'), '<x/>');

    assert.deepEqual(await readConfigFileNames(configDir), ['OldMod.xml']);

    const res = await quarantineConfigFiles(configDir, ['OldMod.xml'], quarantineDir);
    assert.deepEqual(res.moved, ['OldMod.xml']);
    assert.equal(res.error, undefined);
    assert.deepEqual(await readConfigFileNames(configDir), []);
    assert.deepEqual(await readConfigFileNames(quarantineDir), ['OldMod.xml']);

    const refused = await quarantineConfigFiles(
      configDir,
      ['../escape.xml'],
      quarantineDir
    );
    assert.deepEqual(refused.moved, []);
    assert.ok(refused.error);
  } finally {
    await fsp.rm(root, { recursive: true, force: true });
  }
});
