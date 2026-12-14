import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Test run: `npm run dev:test`.
 *
 * Starts the app on a throwaway folder under the temp directory, so clicking
 * through it cannot change the real settings, instances or mods. Writes are
 * allowed on purpose: Storage deletions and a mod download must work.
 *
 * The seeded settings keep the real RimWorld install and SteamCMD path (read
 * only in practice) and point the mods folder and the instances folder at the
 * test folder. Every launch reuses the same folder; delete it when the test is
 * done.
 */

const testDir = path.join(os.tmpdir(), 'rimu-test-run');
fs.mkdirSync(testDir, { recursive: true });

const configPath = path.join(testDir, 'config.json');
const realConfigPath = path.join(
  process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'),
  'RIMU',
  'config.json'
);

if (!fs.existsSync(configPath)) {
  let real = {};
  try {
    real = JSON.parse(fs.readFileSync(realConfigPath, 'utf8'));
  } catch {
    // No real settings to copy: the seeded file below is enough.
  }
  const modsFolder = path.join(testDir, 'Mods');
  const instancesFolder = path.join(testDir, 'Instances');
  fs.mkdirSync(modsFolder, { recursive: true });
  fs.mkdirSync(instancesFolder, { recursive: true });
  const seeded = {
    ...real,
    // No GitHub token in a throwaway folder: the test does not need one, and a
    // copied key would sit in the temp directory.
    githubToken: '',
    modsFolderPath: modsFolder,
    modsConfigPath: '',
    instancesFolder,
    instanceMode: true,
    activeInstanceId: '',
    hasCompletedSetup: true,
    // The fast SteamCMD path is what this patch adds, so the test run has it on.
    steamCmdFastMode: true,
  };
  fs.writeFileSync(configPath, `${JSON.stringify(seeded, null, 2)}\n`);
  console.log(`[test] Seeded test settings in ${configPath}`);
}

console.log(`[test] Test folder: ${testDir}`);
console.log('[test] Delete this folder when the test is done.');

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const child = spawn(npm, ['run', 'dev'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, RIMU_TEST_USER_DATA: testDir },
});

child.on('close', (code) => {
  process.exit(code ?? 0);
});
