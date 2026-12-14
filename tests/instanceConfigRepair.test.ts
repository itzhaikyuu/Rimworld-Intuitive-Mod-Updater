import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildInstanceConfigXml,
  planInstanceConfigRepair,
} from '../electron/instanceConfigPath';

function tempInstancesFolder(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-instance-config-'));
}

function modsConfig(instanceRoot: string): string {
  return path.join(instanceRoot, 'SaveData', 'Config', 'ModsConfig.xml');
}

function seedInstance(instancesFolder: string, name: string): string {
  const modsDir = path.join(instancesFolder, name, 'Mods');
  fs.mkdirSync(modsDir, { recursive: true });
  return modsDir;
}

test('a config inside another RIMU instance is moved back to its own folder', () => {
  const instancesFolder = tempInstancesFolder();
  const modsDir = seedInstance(instancesFolder, 'Fallout');
  const otherRoot = path.join(instancesFolder, 'Fallout-RimWorld');
  const otherConfig = modsConfig(otherRoot);
  fs.mkdirSync(path.dirname(otherConfig), { recursive: true });
  fs.writeFileSync(otherConfig, '<activeMods></activeMods>', 'utf-8');

  const plan = planInstanceConfigRepair(
    { modsFolderPath: modsDir, modsConfigPath: otherConfig },
    instancesFolder
  );

  assert.deepEqual(plan, {
    modsConfigPath: modsConfig(path.join(instancesFolder, 'Fallout')),
    templateFrom: otherConfig,
  });
});

test('a wrong config that no longer exists is repointed without a copy', () => {
  const instancesFolder = tempInstancesFolder();
  const modsDir = seedInstance(instancesFolder, 'Colony');
  const ownConfig = modsConfig(path.join(instancesFolder, 'Colony'));
  fs.mkdirSync(path.dirname(ownConfig), { recursive: true });
  fs.writeFileSync(ownConfig, '<activeMods></activeMods>', 'utf-8');

  const plan = planInstanceConfigRepair(
    {
      modsFolderPath: modsDir,
      modsConfigPath: path.join(instancesFolder, 'Gone', 'SaveData', 'Config', 'ModsConfig.xml'),
    },
    instancesFolder
  );

  assert.deepEqual(plan, { modsConfigPath: ownConfig, templateFrom: null });
});

test('an empty config is filled in when the instance already has one', () => {
  const instancesFolder = tempInstancesFolder();
  const modsDir = seedInstance(instancesFolder, 'Colony');
  const ownConfig = modsConfig(path.join(instancesFolder, 'Colony'));
  fs.mkdirSync(path.dirname(ownConfig), { recursive: true });
  fs.writeFileSync(ownConfig, '<activeMods></activeMods>', 'utf-8');

  assert.deepEqual(
    planInstanceConfigRepair({ modsFolderPath: modsDir, modsConfigPath: '' }, instancesFolder),
    { modsConfigPath: ownConfig, templateFrom: null }
  );
});

test('the repaired file keeps its own list, never another instance\'s mods', () => {
  const template = `<?xml version="1.0" encoding="utf-8"?>
<ModsConfigData>
  <version>1.6.2610 rev1</version>
  <activeMods>
    <li>ludeon.rimworld</li>
    <li>brrainz.harmony</li>
  </activeMods>
  <knownExpansions>
    <li>ludeon.rimworld.royalty</li>
  </knownExpansions>
</ModsConfigData>`;

  const xml = buildInstanceConfigXml(template, ['ludeon.rimworld', 'fcp.radiation']);
  assert.ok(xml);
  assert.match(xml, /<li>fcp\.radiation<\/li>/);
  assert.doesNotMatch(xml, /brrainz\.harmony/);
  // The surrounding XML, including the expansions, is kept.
  assert.match(xml, /<knownExpansions>/);
  assert.match(xml, /1\.6\.2610 rev1/);
});

test('an empty list removes every enabled mod', () => {
  const xml = buildInstanceConfigXml(
    '<ModsConfigData><activeMods><li>a.b</li></activeMods></ModsConfigData>',
    []
  );
  assert.ok(xml);
  assert.doesNotMatch(xml, /<li>/);
});

test('a file without an activeMods list is not used', () => {
  assert.equal(buildInstanceConfigXml('<ModsConfigData/>', ['a.b']), null);
});

test('correct, empty and shared setups are left alone', () => {
  const instancesFolder = tempInstancesFolder();
  const modsDir = seedInstance(instancesFolder, 'Colony');
  const ownConfig = modsConfig(path.join(instancesFolder, 'Colony'));

  assert.equal(
    planInstanceConfigRepair(
      { modsFolderPath: modsDir, modsConfigPath: ownConfig },
      instancesFolder
    ),
    null
  );

  // No config anywhere yet: the game's own config is the right answer.
  assert.equal(
    planInstanceConfigRepair({ modsFolderPath: modsDir, modsConfigPath: '' }, instancesFolder),
    null
  );

  // An instance that uses the game's Mods folder keeps the game's config.
  const gameMods = path.join(tempInstancesFolder(), 'RimWorld', 'Mods');
  fs.mkdirSync(gameMods, { recursive: true });
  assert.equal(
    planInstanceConfigRepair(
      { modsFolderPath: gameMods, modsConfigPath: ownConfig },
      instancesFolder
    ),
    null
  );
});
