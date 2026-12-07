import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  findTextureFile,
  readTexturePreview,
  scanTextureConflicts,
} from '../electron/textureConflicts';

/** A 1x1 transparent png, enough for the preview to carry real image bytes. */
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64'
);

async function makeMods(): Promise<string> {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rimu-textures-'));
  const mods = path.join(root, 'Mods');
  await fsp.mkdir(path.join(mods, 'A', 'Textures', 'Things'), { recursive: true });
  await fsp.mkdir(path.join(mods, 'B', 'Textures', 'Things'), { recursive: true });
  await fsp.writeFile(path.join(mods, 'A', 'Textures', 'Things', 'Gun.png'), 'a');
  await fsp.writeFile(path.join(mods, 'B', 'Textures', 'Things', 'gun.PNG'), 'b');
  await fsp.writeFile(path.join(mods, 'B', 'Textures', 'Things', 'Only.png'), 'c');
  // Textures outside a Textures folder are not loaded by the game.
  await fsp.writeFile(path.join(mods, 'A', 'Gun.png'), 'd');
  await fsp.writeFile(path.join(mods, 'A', 'About.xml'), '<ModMetaData />');
  return mods;
}

test('the same texture in two mods is a conflict, case and extension included', async () => {
  const mods = await makeMods();
  const report = await scanTextureConflicts({ modsFolderPath: mods });
  assert.equal(report.conflicts.length, 1);
  assert.equal(report.conflicts[0].path, 'things/gun.png');
  assert.deepEqual(report.conflicts[0].mods, ['A', 'B']);
  assert.equal(report.modsScanned, 2);
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});

test('a texture only one mod ships is not reported', async () => {
  const mods = await makeMods();
  const report = await scanTextureConflicts({ modsFolderPath: mods });
  assert.deepEqual(
    report.conflicts.map((c) => c.path),
    ['things/gun.png']
  );
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});

test('the texture budget reports a partial scan', async () => {
  const mods = await makeMods();
  const report = await scanTextureConflicts({ modsFolderPath: mods, maxTextures: 1 });
  assert.equal(report.truncated, true);
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});

test('a missing mods folder reports nothing instead of throwing', async () => {
  const report = await scanTextureConflicts({ modsFolderPath: 'Z:/nope' });
  assert.deepEqual(report.conflicts, []);
  assert.equal(report.modsScanned, 0);
});

test('a lowercased report path finds the file under its real spelling', async () => {
  const mods = await makeMods();
  const file = await findTextureFile(mods, 'A', 'things/gun.png');
  assert.ok(file);
  assert.equal(path.basename(file), 'Gun.png');
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});

test('a png preview is a data URL and an undrawable format stays imageless', async () => {
  const mods = await makeMods();
  await fsp.writeFile(
    path.join(mods, 'A', 'Textures', 'Things', 'Gun.png'),
    PNG_BYTES
  );
  await fsp.writeFile(
    path.join(mods, 'A', 'Textures', 'Things', 'Icon.dds'),
    'dds'
  );

  const png = await readTexturePreview({
    modsFolderPath: mods,
    folder: 'A',
    relativePath: 'things/gun.png',
  });
  assert.equal(png.missing, false);
  assert.equal(png.ext, 'png');
  assert.ok(png.dataUrl?.startsWith('data:image/png;base64,'));

  const dds = await readTexturePreview({
    modsFolderPath: mods,
    folder: 'A',
    relativePath: 'things/icon.dds',
  });
  assert.equal(dds.dataUrl, null);
  assert.equal(dds.ext, 'dds');
  assert.equal(dds.missing, false);
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});

test('a preview cannot read outside the mod Textures folder', async () => {
  const mods = await makeMods();
  const escape = await readTexturePreview({
    modsFolderPath: mods,
    folder: 'A',
    relativePath: '../About.xml',
  });
  assert.equal(escape.dataUrl, null);
  assert.equal(escape.missing, true);

  const badFolder = await readTexturePreview({
    modsFolderPath: mods,
    folder: '..',
    relativePath: 'About.xml',
  });
  assert.equal(badFolder.dataUrl, null);
  await fsp.rm(path.dirname(mods), { recursive: true, force: true });
});
