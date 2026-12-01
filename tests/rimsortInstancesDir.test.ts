import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveRimSortInstancesDir } from '../electron/rimsort';

function withTempDataDir(
  run: (dataDir: string, settingsJsonPath: string) => Promise<void>
) {
  return async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-rimsort-'));
    const settingsJsonPath = path.join(dataDir, 'settings.json');
    try {
      await run(dataDir, settingsJsonPath);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  };
}

test(
  'reads the instances folder RimSort actually uses',
  withTempDataDir(async (dataDir, settingsJsonPath) => {
    // RimSort relocated to another drive: its instances are not under dataDir.
    const instancesDir = path.join(dataDir, 'elsewhere', 'instances');
    fs.mkdirSync(path.join(instancesDir, 'Pack'), { recursive: true });
    fs.mkdirSync(path.join(instancesDir, 'Second'), { recursive: true });
    fs.writeFileSync(
      settingsJsonPath,
      JSON.stringify({
        instances: {
          pack: { name: 'Pack', local_folder: path.join(instancesDir, 'Pack', 'Mods') },
          second: {
            name: 'Second',
            local_folder: path.join(instancesDir, 'Second', 'Mods'),
          },
        },
      })
    );

    assert.equal(
      await resolveRimSortInstancesDir(dataDir, settingsJsonPath),
      instancesDir
    );
  })
);

test(
  'falls back to the default folder when instances do not share one',
  withTempDataDir(async (dataDir, settingsJsonPath) => {
    // Instances in unrelated places: there is no single folder to report, so
    // the default is used rather than inventing one.
    fs.mkdirSync(path.join(dataDir, 'a'), { recursive: true });
    fs.mkdirSync(path.join(dataDir, 'b', 'nested'), { recursive: true });
    fs.writeFileSync(
      settingsJsonPath,
      JSON.stringify({
        instances: {
          one: { local_folder: path.join(dataDir, 'a', 'Mods') },
          two: { local_folder: path.join(dataDir, 'b', 'nested', 'Mods') },
        },
      })
    );

    assert.equal(
      await resolveRimSortInstancesDir(dataDir, settingsJsonPath),
      path.join(dataDir, 'instances')
    );
  })
);

test(
  'falls back when RimSort has never written settings.json',
  withTempDataDir(async (dataDir, settingsJsonPath) => {
    assert.equal(
      await resolveRimSortInstancesDir(dataDir, settingsJsonPath),
      path.join(dataDir, 'instances')
    );
  })
);
