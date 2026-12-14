import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pickBackendInstances } from '../electron/instancesView';
import type { GameInstance } from '../src/types/mods';

const rimuFolder = 'C:\\Users\\me\\Documents\\RIMU\\Instances';
const rimSortFolder = 'C:\\Users\\me\\AppData\\Roaming\\RimSort\\instances';

function instance(name: string, modsFolderPath: string): GameInstance {
  return {
    id: `id-${name}`,
    name,
    modsFolderPath,
    modsConfigPath: path.join(path.dirname(modsFolderPath), 'SaveData', 'Config', 'ModsConfig.xml'),
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const rimuInstance = instance('Colony', path.join(rimuFolder, 'Colony', 'Mods'));
const rimSortInstance = instance('Nordic', path.join(rimSortFolder, 'Nordic', 'Mods'));

test('RIMU and RimPy list only instances in RIMU folders', () => {
  for (const backend of ['standalone', 'rimpy'] as const) {
    const list = pickBackendInstances({
      own: [rimuInstance, rimSortInstance],
      folder: rimuFolder,
      backend,
    });
    assert.deepEqual(
      list.map((item) => item.name),
      ['Colony']
    );
  }
});

test('a shared instance is listed by the folder that holds its SaveData', () => {
  const shared: GameInstance = {
    id: 'id-shared',
    name: 'Shared',
    // The installed library: not inside the instances folder.
    modsFolderPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\Mods',
    modsConfigPath: path.join(
      rimuFolder,
      'Shared',
      'SaveData',
      'Config',
      'ModsConfig.xml'
    ),
    sharedMods: true,
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const list = pickBackendInstances({
    own: [shared, rimuInstance],
    folder: rimuFolder,
    backend: 'standalone',
  });
  assert.deepEqual(
    list.map((item) => item.name),
    ['Shared', 'Colony']
  );
});

test('RimSort lists its own folder and adopts RimSort instances RIMU has not seen', () => {
  const list = pickBackendInstances({
    own: [rimuInstance, rimSortInstance],
    folder: rimSortFolder,
    backend: 'rimsort',
    rimSortEntries: [
      { name: 'Nordic', localFolder: rimSortInstance.modsFolderPath },
      {
        name: 'Medieval',
        localFolder: path.join(rimSortFolder, 'Medieval', 'Mods'),
        configFolder: path.join(rimSortFolder, 'Medieval', 'Config'),
      },
    ],
    now: '2026-02-02T00:00:00.000Z',
  });

  assert.deepEqual(
    list.map((item) => item.name),
    ['Nordic', 'Medieval']
  );
  const adopted = list[1];
  assert.equal(
    adopted.modsConfigPath,
    path.join(rimSortFolder, 'Medieval', 'Config', 'ModsConfig.xml')
  );
  // Stable ids keep the active instance selectable across refreshes.
  const again = pickBackendInstances({
    own: [],
    folder: rimSortFolder,
    backend: 'rimsort',
    rimSortEntries: [{ name: 'Medieval', localFolder: adopted.modsFolderPath }],
  });
  assert.equal(again[0].id, adopted.id);
});

test('RimSort does not duplicate an instance RIMU already tracks by path', () => {
  const list = pickBackendInstances({
    own: [rimSortInstance],
    folder: rimSortFolder,
    backend: 'rimsort',
    rimSortEntries: [
      // Same folder, different case/spelling from RimSort's own settings.
      { name: 'Nordic', localFolder: rimSortInstance.modsFolderPath.toUpperCase() },
    ],
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].id, rimSortInstance.id);
});

test('Missing RimSort entries leave an empty RimSort tab rather than RIMU instances', () => {
  const list = pickBackendInstances({
    own: [rimuInstance],
    folder: rimSortFolder,
    backend: 'rimsort',
    rimSortEntries: [],
  });
  assert.deepEqual(list, []);
});
