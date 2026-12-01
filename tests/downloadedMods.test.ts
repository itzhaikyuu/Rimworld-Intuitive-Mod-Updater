import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { enableDownloadedWorkshopMods } from '../electron/downloadedMods';

const WORKSHOP_ID = '2009463077';

function tempModsFolder(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-downloaded-'));
}

function writeMod(params: {
  modsFolder: string;
  folder: string;
  packageId: string;
  workshopId?: string;
  name?: string;
}): void {
  const modDir = path.join(params.modsFolder, params.folder);
  fs.mkdirSync(path.join(modDir, 'About'), { recursive: true });
  fs.writeFileSync(
    path.join(modDir, 'About', 'About.xml'),
    `<ModMetaData><name>${params.name ?? 'Harmony'}</name><packageId>${params.packageId}</packageId></ModMetaData>`,
    'utf-8'
  );
  if (params.workshopId) {
    fs.writeFileSync(
      path.join(modDir, 'About', 'PublishedFileId.txt'),
      params.workshopId,
      'utf-8'
    );
  }
}

function writeModsConfig(configPath: string, active: string[] = []): void {
  fs.writeFileSync(
    configPath,
    `<?xml version="1.0" encoding="utf-8"?>
<ModsConfigData>
  <version>1.5.4104 rev435</version>
  <activeMods>
${active.map((id) => `    <li>${id}</li>`).join('\n')}
  </activeMods>
  <knownExpansions />
</ModsConfigData>`,
    'utf-8'
  );
}

test('a downloaded mod folder is switched on in the load order', async () => {
  const modsFolder = tempModsFolder();
  writeMod({ modsFolder, folder: WORKSHOP_ID, packageId: 'brrainz.harmony', workshopId: WORKSHOP_ID });
  const configPath = path.join(modsFolder, 'ModsConfig.xml');
  writeModsConfig(configPath, ['ludeon.rimworld']);

  const result = await enableDownloadedWorkshopMods({
    modsFolderPath: modsFolder,
    modsConfigPath: configPath,
    workshopIds: [WORKSHOP_ID],
  });

  assert.deepEqual(result.enabled, ['brrainz.harmony']);
  assert.deepEqual(result.failed, []);
  assert.equal(result.configMissing, false);

  const xml = fs.readFileSync(configPath, 'utf-8');
  assert.match(xml, /<li>brrainz\.harmony<\/li>/);
  // The rest of the load order keeps its position.
  assert.ok(xml.indexOf('ludeon.rimworld') < xml.indexOf('brrainz.harmony'));
  // No temp file left behind.
  assert.equal(fs.existsSync(`${configPath}.rimu.tmp`), false);
});

test('a mod installed by Steam under its own name is still found', async () => {
  const modsFolder = tempModsFolder();
  writeMod({ modsFolder, folder: 'Harmony', packageId: 'brrainz.harmony', workshopId: WORKSHOP_ID });
  const configPath = path.join(modsFolder, 'ModsConfig.xml');
  writeModsConfig(configPath);

  const result = await enableDownloadedWorkshopMods({
    modsFolderPath: modsFolder,
    modsConfigPath: configPath,
    workshopIds: [WORKSHOP_ID],
  });

  assert.deepEqual(result.enabled, ['brrainz.harmony']);
  assert.match(fs.readFileSync(configPath, 'utf-8'), /brrainz\.harmony/);
});

test('an already-enabled mod is reported but does not rewrite the file', async () => {
  const modsFolder = tempModsFolder();
  writeMod({ modsFolder, folder: WORKSHOP_ID, packageId: 'brrainz.harmony', workshopId: WORKSHOP_ID });
  const configPath = path.join(modsFolder, 'ModsConfig.xml');
  writeModsConfig(configPath, ['brrainz.harmony']);
  const before = fs.statSync(configPath).mtimeMs;

  const result = await enableDownloadedWorkshopMods({
    modsFolderPath: modsFolder,
    modsConfigPath: configPath,
    workshopIds: [WORKSHOP_ID],
  });

  assert.deepEqual(result.enabled, ['brrainz.harmony']);
  assert.equal(fs.statSync(configPath).mtimeMs, before);
});

test('a missing ModsConfig.xml is reported instead of thrown', async () => {
  const modsFolder = tempModsFolder();
  writeMod({ modsFolder, folder: WORKSHOP_ID, packageId: 'brrainz.harmony', workshopId: WORKSHOP_ID });

  const result = await enableDownloadedWorkshopMods({
    modsFolderPath: modsFolder,
    modsConfigPath: path.join(modsFolder, 'ModsConfig.xml'),
    workshopIds: [WORKSHOP_ID],
  });

  assert.equal(result.configMissing, true);
  assert.deepEqual(result.enabled, []);
  assert.equal(result.failed.length, 1);
});

test('unknown ids are reported and one bad mod never blocks the rest', async () => {
  const modsFolder = tempModsFolder();
  writeMod({ modsFolder, folder: WORKSHOP_ID, packageId: 'brrainz.harmony', workshopId: WORKSHOP_ID });
  // A folder with no About.xml at all.
  fs.mkdirSync(path.join(modsFolder, '3000000000'));
  const configPath = path.join(modsFolder, 'ModsConfig.xml');
  writeModsConfig(configPath);

  const result = await enableDownloadedWorkshopMods({
    modsFolderPath: modsFolder,
    modsConfigPath: configPath,
    workshopIds: ['3000000000', 'not-an-id', WORKSHOP_ID, WORKSHOP_ID],
  });

  assert.deepEqual(result.enabled, ['brrainz.harmony']);
  assert.deepEqual(
    result.failed.map((f) => f.workshopId),
    ['3000000000']
  );
});

test('a Mods folder that does not exist is reported, not an exception', async () => {
  const result = await enableDownloadedWorkshopMods({
    modsFolderPath: path.join(os.tmpdir(), 'rimu-does-not-exist-xyz'),
    modsConfigPath: path.join(os.tmpdir(), 'ModsConfig.xml'),
    workshopIds: [WORKSHOP_ID],
  });

  assert.deepEqual(result.enabled, []);
  assert.equal(result.failed.length, 1);
});

test('a finished download batch is appended in order and leaves the rest alone', async () => {
  const modsFolder = tempModsFolder();
  writeMod({
    modsFolder,
    folder: '3498575851',
    packageId: 'AOBA.Framework',
    workshopId: '3498575851',
    name: 'Fortified Features Framework',
  });
  writeMod({
    modsFolder,
    folder: '3819799478',
    packageId: 'Aoba.DeadManSwitch.Core',
    workshopId: '3819799478',
    name: "The Dead Man's Switch",
  });
  const configPath = path.join(modsFolder, 'ModsConfig.xml');
  writeModsConfig(configPath, ['brrainz.harmony', 'ludeon.rimworld']);

  const result = await enableDownloadedWorkshopMods({
    modsFolderPath: modsFolder,
    modsConfigPath: configPath,
    workshopIds: ['3498575851', '3819799478'],
  });

  assert.deepEqual(result.enabled, ['AOBA.Framework', 'Aoba.DeadManSwitch.Core']);
  assert.deepEqual(result.failed, []);

  const active = [
    ...fs.readFileSync(configPath, 'utf-8').matchAll(/<li>([^<]+)<\/li>/g),
  ].map((m) => m[1]);
  // The existing order survives and the batch lands after it, in batch order.
  assert.deepEqual(active, [
    'brrainz.harmony',
    'ludeon.rimworld',
    'aoba.framework',
    'aoba.deadmanswitch.core',
  ]);
});
