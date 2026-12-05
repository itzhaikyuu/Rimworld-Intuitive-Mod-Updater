import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  resolveInstanceSaveDataDir,
  resolveScenariosSourceDir,
} from '../electron/pathRepair';

const root = path.join(os.tmpdir(), 'rimu-path-repair-test');

test('the instance save data folder is derived from ModsConfig', () => {
  const modsConfigPath = path.join(
    root,
    'instances',
    'Pack',
    'SaveData',
    'Config',
    'ModsConfig.xml'
  );
  assert.equal(
    resolveInstanceSaveDataDir({
      modsFolderPath: path.join(root, 'instances', 'Pack', 'Mods'),
      modsConfigPath,
    }),
    path.join(root, 'instances', 'Pack', 'SaveData')
  );
});

test('instances without a ModsConfig fall back to the Mods layout', () => {
  assert.equal(
    resolveInstanceSaveDataDir({
      modsFolderPath: path.join(root, 'instances', 'Pack', 'Mods'),
    }),
    path.join(root, 'instances', 'Pack', 'SaveData')
  );
});

test('scenario source prefers the migrated save folder', () => {
  const customSaveData = path.join(root, 'CustomSaveData');
  const defaultSaveData = path.join(root, 'DefaultSaveData');
  fs.mkdirSync(path.join(customSaveData, 'Scenarios'), { recursive: true });
  fs.mkdirSync(path.join(defaultSaveData, 'Scenarios'), { recursive: true });

  assert.equal(
    resolveScenariosSourceDir(customSaveData, defaultSaveData),
    path.join(customSaveData, 'Scenarios')
  );

  fs.rmSync(customSaveData, { recursive: true, force: true });
  assert.equal(
    resolveScenariosSourceDir(customSaveData, defaultSaveData),
    path.join(defaultSaveData, 'Scenarios')
  );

  fs.rmSync(defaultSaveData, { recursive: true, force: true });
});
