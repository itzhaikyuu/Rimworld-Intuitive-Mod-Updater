import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { installModFolder } from '../electron/installMod';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'rimu-install-'));
}

async function makeMod(modsFolder: string, name: string, marker: string) {
  const dir = path.join(modsFolder, name);
  await fs.mkdir(path.join(dir, 'About'), { recursive: true });
  await fs.writeFile(
    path.join(dir, 'About', 'About.xml'),
    `<ModMetaData><name>${marker}</name></ModMetaData>`,
    'utf8'
  );
  await fs.mkdir(path.join(dir, '1.6', 'Defs'), { recursive: true });
  await fs.writeFile(path.join(dir, '1.6', 'Defs', 'a.xml'), marker, 'utf8');
  return dir;
}

test('installs a prepared mod folder', async () => {
  const root = await tempRoot();
  const mods = path.join(root, 'Mods');
  const staging = await makeMod(root, 'staging', 'new');

  const { destDir } = await installModFolder({
    stagingModDir: staging,
    modsFolderPath: mods,
    modId: 'Some Mod',
    backupRoot: '',
  });

  assert.equal(destDir, path.join(mods, 'Some Mod'));
  assert.equal(
    await fs.readFile(path.join(destDir, '1.6', 'Defs', 'a.xml'), 'utf8'),
    'new'
  );
  // No staging leftovers are left next to the installed mod.
  assert.deepEqual(await fs.readdir(mods), ['Some Mod']);
  await fs.rm(root, { recursive: true, force: true });
});

test('replaces an existing mod without leaving old files behind', async () => {
  const root = await tempRoot();
  const mods = path.join(root, 'Mods');
  await makeMod(mods, 'Some Mod', 'old');
  await fs.writeFile(path.join(mods, 'Some Mod', '1.6', 'Defs', 'gone.xml'), 'old');
  const staging = await makeMod(root, 'staging', 'new');

  await installModFolder({
    stagingModDir: staging,
    modsFolderPath: mods,
    modId: 'Some Mod',
    backupRoot: '',
  });

  await assert.rejects(
    fs.stat(path.join(mods, 'Some Mod', '1.6', 'Defs', 'gone.xml'))
  );
  assert.equal(
    await fs.readFile(path.join(mods, 'Some Mod', '1.6', 'Defs', 'a.xml'), 'utf8'),
    'new'
  );
  await fs.rm(root, { recursive: true, force: true });
});

test('refuses an incomplete copy and keeps the installed mod', async () => {
  const root = await tempRoot();
  const mods = path.join(root, 'Mods');
  await makeMod(mods, 'Some Mod', 'old');

  // What a failed download or copy leaves behind: directories, no About.xml.
  const staging = path.join(root, 'staging');
  await fs.mkdir(path.join(staging, '1.6', 'Assemblies'), { recursive: true });

  await assert.rejects(
    installModFolder({
      stagingModDir: staging,
      modsFolderPath: mods,
      modId: 'Some Mod',
      backupRoot: '',
    }),
    /About\/About\.xml/
  );

  assert.equal(
    await fs.readFile(path.join(mods, 'Some Mod', '1.6', 'Defs', 'a.xml'), 'utf8'),
    'old'
  );
  assert.deepEqual(await fs.readdir(mods), ['Some Mod']);
  await fs.rm(root, { recursive: true, force: true });
});
