import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeSeedSources,
  seedInstanceSaveData,
} from '../electron/instanceSeed';

function makeTree(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-seed-'));
  return path.join(dir, name);
}

test('settings files and scenarios are copied into an empty instance', async () => {
  const source = makeTree('source');
  const target = makeTree('instance');
  fs.mkdirSync(path.join(source, 'Config'), { recursive: true });
  fs.mkdirSync(path.join(source, 'Scenarios'), { recursive: true });
  fs.writeFileSync(path.join(source, 'Config', 'Prefs.xml'), '<Prefs/>');
  fs.writeFileSync(path.join(source, 'Config', 'KeyPrefs.xml'), '<KeyPrefs/>');
  fs.writeFileSync(path.join(source, 'Config', 'ModsConfig.xml'), '<ModsConfigData/>');
  fs.writeFileSync(path.join(source, 'Scenarios', 'Naked Brutality.rsc'), 'scenario');

  const result = await seedInstanceSaveData({
    sourceSaveDataDirs: [source],
    configDir: path.join(target, 'Config'),
    scenariosDir: path.join(target, 'Scenarios'),
  });

  assert.deepEqual(result, { configFiles: 2, scenarios: 1 });
  assert.equal(
    fs.readFileSync(path.join(target, 'Config', 'Prefs.xml'), 'utf8'),
    '<Prefs/>'
  );
  assert.equal(
    fs.readFileSync(path.join(target, 'Config', 'KeyPrefs.xml'), 'utf8'),
    '<KeyPrefs/>'
  );
  // The load order belongs to the instance and is written separately.
  assert.equal(fs.existsSync(path.join(target, 'Config', 'ModsConfig.xml')), false);
  assert.equal(
    fs.readFileSync(path.join(target, 'Scenarios', 'Naked Brutality.rsc'), 'utf8'),
    'scenario'
  );

  fs.rmSync(path.dirname(source), { recursive: true, force: true });
  fs.rmSync(path.dirname(target), { recursive: true, force: true });
});

test('each file falls back to a later source when the first lacks it', async () => {
  const empty = makeTree('empty-instance');
  const game = makeTree('game');
  const target = makeTree('new-instance');
  fs.mkdirSync(empty, { recursive: true });
  fs.mkdirSync(path.join(game, 'Config'), { recursive: true });
  fs.mkdirSync(path.join(game, 'Scenarios'), { recursive: true });
  fs.writeFileSync(path.join(game, 'Config', 'Prefs.xml'), '<Prefs game="1"/>');
  fs.writeFileSync(path.join(game, 'Scenarios', 'Custom.rsc'), 'scenario');

  const result = await seedInstanceSaveData({
    sourceSaveDataDirs: [empty, game],
    configDir: path.join(target, 'Config'),
    scenariosDir: path.join(target, 'Scenarios'),
  });

  assert.deepEqual(result, { configFiles: 1, scenarios: 1 });
  assert.equal(
    fs.readFileSync(path.join(target, 'Config', 'Prefs.xml'), 'utf8'),
    '<Prefs game="1"/>'
  );

  fs.rmSync(path.dirname(empty), { recursive: true, force: true });
  fs.rmSync(path.dirname(game), { recursive: true, force: true });
  fs.rmSync(path.dirname(target), { recursive: true, force: true });
});

test('existing settings and scenarios are never overwritten', async () => {
  const source = makeTree('source');
  const target = makeTree('instance');
  fs.mkdirSync(path.join(source, 'Config'), { recursive: true });
  fs.mkdirSync(path.join(source, 'Scenarios'), { recursive: true });
  fs.writeFileSync(path.join(source, 'Config', 'Prefs.xml'), '<Prefs source="1"/>');
  fs.writeFileSync(path.join(source, 'Scenarios', 'Shared.rsc'), 'source version');

  fs.mkdirSync(path.join(target, 'Config'), { recursive: true });
  fs.mkdirSync(path.join(target, 'Scenarios'), { recursive: true });
  fs.writeFileSync(path.join(target, 'Config', 'Prefs.xml'), '<Prefs source="target"/>');
  fs.writeFileSync(path.join(target, 'Scenarios', 'Shared.rsc'), 'target version');

  const result = await seedInstanceSaveData({
    sourceSaveDataDirs: [source],
    configDir: path.join(target, 'Config'),
    scenariosDir: path.join(target, 'Scenarios'),
  });

  assert.deepEqual(result, { configFiles: 0, scenarios: 0 });
  assert.equal(
    fs.readFileSync(path.join(target, 'Config', 'Prefs.xml'), 'utf8'),
    '<Prefs source="target"/>'
  );
  assert.equal(
    fs.readFileSync(path.join(target, 'Scenarios', 'Shared.rsc'), 'utf8'),
    'target version'
  );

  fs.rmSync(path.dirname(source), { recursive: true, force: true });
  fs.rmSync(path.dirname(target), { recursive: true, force: true });
});

test('a missing source folder copies nothing', async () => {
  const target = makeTree('instance');
  const result = await seedInstanceSaveData({
    sourceSaveDataDirs: [path.join(target, 'does-not-exist')],
    configDir: path.join(target, 'Config'),
    scenariosDir: path.join(target, 'Scenarios'),
  });
  assert.deepEqual(result, { configFiles: 0, scenarios: 0 });
  assert.equal(fs.existsSync(path.join(target, 'Config')), false);

  fs.rmSync(path.dirname(target), { recursive: true, force: true });
});

test('a settings file that is still being written is not copied', async () => {
  const halfWritten = makeTree('half-written');
  const game = makeTree('game');
  const target = makeTree('instance');
  fs.mkdirSync(path.join(halfWritten, 'Config'), { recursive: true });
  fs.mkdirSync(path.join(game, 'Config'), { recursive: true });
  fs.writeFileSync(path.join(halfWritten, 'Config', 'Prefs.xml'), '<Prefs><vol');
  fs.writeFileSync(path.join(game, 'Config', 'Prefs.xml'), '<Prefs/>');

  const result = await seedInstanceSaveData({
    sourceSaveDataDirs: [halfWritten, game],
    configDir: path.join(target, 'Config'),
    scenariosDir: path.join(target, 'Scenarios'),
  });

  assert.deepEqual(result, { configFiles: 1, scenarios: 0 });
  assert.equal(
    fs.readFileSync(path.join(target, 'Config', 'Prefs.xml'), 'utf8'),
    '<Prefs/>'
  );

  fs.rmSync(path.dirname(halfWritten), { recursive: true, force: true });
  fs.rmSync(path.dirname(game), { recursive: true, force: true });
  fs.rmSync(path.dirname(target), { recursive: true, force: true });
});

test('sources are resolved, de-duplicated and never the instance itself', () => {
  const instance = makeTree('instance');
  const game = makeTree('game');
  fs.mkdirSync(instance, { recursive: true });
  fs.mkdirSync(game, { recursive: true });

  assert.deepEqual(
    normalizeSeedSources(
      ['', undefined, null, path.join(instance, 'missing'), instance, game, game],
      instance
    ),
    [path.resolve(game)]
  );
  assert.deepEqual(normalizeSeedSources(['', undefined], instance), []);

  fs.rmSync(path.dirname(instance), { recursive: true, force: true });
  fs.rmSync(path.dirname(game), { recursive: true, force: true });
});
