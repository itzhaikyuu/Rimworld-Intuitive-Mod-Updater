import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { detectGamePackages, findRimWorldGameFolder } from '../electron/dlc';

function makeGameFolder(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-dlc-'));
  const mk = (folder: string, packageId: string, name: string) => {
    const aboutDir = path.join(root, 'Data', folder, 'About');
    fs.mkdirSync(aboutDir, { recursive: true });
    fs.writeFileSync(
      path.join(aboutDir, 'About.xml'),
      `<ModMetaData><packageId>${packageId}</packageId><name>${name}</name><author>Ludeon Studios</author><modVersion>1.6.0</modVersion><supportedVersions><li>1.6</li></supportedVersions></ModMetaData>`,
      'utf8'
    );
  };
  mk('Core', 'Ludeon.RimWorld', 'Core');
  mk('Royalty', 'Ludeon.RimWorld.Royalty', 'RimWorld - Royalty');
  mk('Ideology', 'Ludeon.RimWorld.Ideology', 'RimWorld - Ideology');
  mk('NotAGamePackage', 'someone.else.mod', 'Not a DLC');
  fs.writeFileSync(path.join(root, 'RimWorldWin64.exe'), '', 'utf8');
  return root;
}

test('finds the game folder from the executable path', () => {
  const root = makeGameFolder();
  const found = findRimWorldGameFolder(path.join(root, 'RimWorldWin64.exe'));
  assert.equal(found, root);
  fs.rmSync(root, { recursive: true, force: true });
});

test('detects Core and DLCs in load order', async () => {
  const root = makeGameFolder();
  const packages = await detectGamePackages(root);
  assert.deepEqual(
    packages.map((pkg) => pkg.packageId),
    ['ludeon.rimworld', 'ludeon.rimworld.royalty', 'ludeon.rimworld.ideology']
  );
  assert.equal(packages[0].isCore, true);
  assert.equal(packages[1].isCore, false);
  assert.equal(packages[1].name, 'RimWorld - Royalty');
  assert.equal(packages[1].folder, 'Data/Royalty');
  fs.rmSync(root, { recursive: true, force: true });
});

test('returns nothing when the game folder is unknown', async () => {
  const previousLocalAppData = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-noappdata-'));
  try {
    assert.deepEqual(await detectGamePackages(null), []);
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-empty-'));
    assert.equal(
      findRimWorldGameFolder(undefined, path.join(empty, 'Mods')),
      null
    );
    fs.rmSync(empty, { recursive: true, force: true });
  } finally {
    if (previousLocalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previousLocalAppData;
  }
});
