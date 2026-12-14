import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeStoredConfig } from '../electron/configMerge';
import type { StoredAppConfig } from '../electron/config';
import { DEFAULT_REGISTRY_REPO } from '../src/utils/registryLinks';

function makeDefaults(): StoredAppConfig {
  return {
    modsFolderPath: 'C:\\Games\\RimWorld\\Mods',
    modsConfigPath: '',
    rimWorldExePath: '',
    steamCmdPath: 'C:\\steamcmd\\steamcmd.exe',
    theme: 'dark',
    githubToken: '',
    backupUpdatedMods: true,
    autoDownloadDependencies: true,
    autoUpdateMods: false,
    modUpdateCheckMinutes: 10,
    instanceMode: false,
    activeInstanceId: '',
    instancesFolder: 'C:\\Users\\me\\Documents\\RIMU\\Instances',
    instanceBackend: 'auto',
    autoProvisionInstances: true,
    hasCompletedSetup: false,
    showCollabProjects: false,
    language: 'en',
  };
}

test('an empty shared list falls back to the built-in repo', () => {
  const defaults = makeDefaults();
  defaults.sharedPacksRepo = DEFAULT_REGISTRY_REPO;

  const empty = mergeStoredConfig({ sharedPacksRepo: '' }, defaults);
  assert.equal(empty.sharedPacksRepo, DEFAULT_REGISTRY_REPO);

  const invalid = mergeStoredConfig({ sharedPacksRepo: 'not a repo' }, defaults);
  assert.equal(invalid.sharedPacksRepo, DEFAULT_REGISTRY_REPO);

  const custom = mergeStoredConfig({ sharedPacksRepo: 'someone/their-list' }, defaults);
  assert.equal(custom.sharedPacksRepo, 'someone/their-list');

  const url = mergeStoredConfig(
    { sharedPacksRepo: 'https://github.com/someone/their-list' },
    defaults
  );
  assert.equal(url.sharedPacksRepo, 'someone/their-list');
});

test('mergeStoredConfig preserves valid user settings', () => {
  const merged = mergeStoredConfig(
    {
      modsFolderPath: 'D:\\RimWorld\\Mods',
      modsConfigPath: ' D:\\Config\\ModsConfig.xml ',
      steamCmdPath: 'D:\\steamcmd\\steamcmd.exe',
      theme: 'fallout-pipboy',
      githubToken: ' ghp_example ',
      backupUpdatedMods: false,
      autoDownloadDependencies: false,
      instanceMode: true,
      activeInstanceId: 'my-instance',
      instancesFolder: 'E:\\Instances',
      instanceBackend: 'rimpy',
      autoProvisionInstances: false,
      hasCompletedSetup: true,
      showCollabProjects: true,
      language: 'ja',
    },
    makeDefaults()
  );

  assert.equal(merged.modsFolderPath, 'D:\\RimWorld\\Mods');
  assert.equal(merged.modsConfigPath, 'D:\\Config\\ModsConfig.xml');
  assert.equal(merged.theme, 'fallout-pipboy');
  assert.equal(merged.githubToken, ' ghp_example ');
  assert.equal(merged.backupUpdatedMods, false);
  assert.equal(merged.autoDownloadDependencies, false);
  assert.equal(merged.instanceMode, true);
  assert.equal(merged.activeInstanceId, 'my-instance');
  assert.equal(merged.instanceBackend, 'rimpy');
  assert.equal(merged.autoProvisionInstances, false);
  assert.equal(merged.hasCompletedSetup, true);
  assert.equal(merged.showCollabProjects, true);
  assert.equal(merged.language, 'ja');
});

test('mergeStoredConfig falls back for invalid or missing values', () => {
  const merged = mergeStoredConfig(
    {
      modsFolderPath: '   ',
      theme: 'not-a-theme',
      instanceBackend: 'not-a-backend',
      language: 'klingon',
      backupUpdatedMods: 'yes',
      githubToken: 42,
      modsConfigPath: null,
      activeInstanceId: 7,
    },
    makeDefaults()
  );

  assert.equal(merged.modsFolderPath, 'C:\\Games\\RimWorld\\Mods');
  assert.equal(merged.theme, 'dark');
  assert.equal(merged.instanceBackend, 'auto');
  assert.equal(merged.language, 'en');
  assert.equal(merged.backupUpdatedMods, true);
  assert.equal(merged.githubToken, '');
  assert.equal(merged.modsConfigPath, '');
  assert.equal(merged.activeInstanceId, '');
});

test('mergeStoredConfig tolerates non-object JSON payloads', () => {
  for (const parsed of [null, undefined, [], 'nope', 12]) {
    const merged = mergeStoredConfig(parsed, makeDefaults());
    assert.equal(merged.modsFolderPath, 'C:\\Games\\RimWorld\\Mods');
    assert.equal(merged.theme, 'dark');
    assert.equal(merged.instanceBackend, 'auto');
  }
});

test('keeps RimPy sync on for configs from when RimPy managed instances', () => {
  const merged = mergeStoredConfig({ instanceBackend: 'rimpy' }, makeDefaults());
  assert.equal(merged.syncRimPyConfig, true);
});

test('RimPy sync follows the saved flag otherwise', () => {
  assert.equal(
    mergeStoredConfig({ syncRimPyConfig: true }, makeDefaults()).syncRimPyConfig,
    true
  );
  assert.equal(
    mergeStoredConfig(
      { instanceBackend: 'rimsort', syncRimPyConfig: false },
      makeDefaults()
    ).syncRimPyConfig,
    false
  );
  // A fresh config has no reason to touch RimPy's files.
  assert.equal(
    mergeStoredConfig({}, makeDefaults()).syncRimPyConfig,
    false
  );
});

test('backup retention only accepts the counts Settings offers', () => {
  assert.equal(
    mergeStoredConfig({ backupRetention: 3 }, makeDefaults()).backupRetention,
    3
  );
  assert.equal(
    mergeStoredConfig({ backupRetention: 0 }, makeDefaults()).backupRetention,
    0
  );
  // A hand-edited file must not be able to delete more than was chosen.
  assert.equal(
    mergeStoredConfig({ backupRetention: 99 }, makeDefaults()).backupRetention,
    0
  );
  assert.equal(
    mergeStoredConfig({}, makeDefaults()).backupRetention,
    0
  );
});
