import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  getNonSteamRimWorldCandidates,
  isRimWorldInstall,
} from '../electron/gameInstallPaths';

async function gameFolder(coreAbout: boolean): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rimu-install-'));
  if (coreAbout) {
    const core = path.join(dir, 'Data', 'Core', 'About');
    await fs.mkdir(core, { recursive: true });
    await fs.writeFile(path.join(core, 'About.xml'), '<ModMetaData />', 'utf8');
  }
  return dir;
}

test('accepts a folder that holds Data/Core/About/About.xml', async () => {
  const dir = await gameFolder(true);
  assert.equal(isRimWorldInstall(dir), true);
  await fs.rm(dir, { recursive: true, force: true });
});

test('rejects a folder with no game data in it', async () => {
  const dir = await gameFolder(false);
  assert.equal(isRimWorldInstall(dir), false);
  assert.equal(isRimWorldInstall(''), false);
  assert.equal(isRimWorldInstall(path.join(dir, 'missing')), false);
  await fs.rm(dir, { recursive: true, force: true });
});

test('accepts the macOS app bundle layout', async () => {
  const dir = await gameFolder(false);
  const core = path.join(dir, 'Contents', 'Resources', 'Data', 'Core', 'About');
  await fs.mkdir(core, { recursive: true });
  await fs.writeFile(path.join(core, 'About.xml'), '<ModMetaData />', 'utf8');
  assert.equal(isRimWorldInstall(dir), true);
  await fs.rm(dir, { recursive: true, force: true });
});

test('offers Linux non-Steam candidates and none on macOS', async () => {
  const linux = await getNonSteamRimWorldCandidates('linux', {}, '/home/player');
  assert.equal(
    linux.some((entry) => entry.endsWith(path.posix.join('GOG Games', 'RimWorld'))),
    true
  );
  assert.equal(
    linux.some((entry) => entry.endsWith(path.posix.join('opt', 'RimWorld'))),
    true
  );
  assert.deepEqual(
    await getNonSteamRimWorldCandidates('darwin', {}, os.homedir()),
    []
  );
});
