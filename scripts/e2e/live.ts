import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { readConfig, writeConfig } from '../../electron/config';
import { createInstance, listInstances, resolveEffectivePaths } from '../../electron/instances';
import { provisionInstance } from '../../electron/instanceProvisioner';
import { downloadWorkshopModWithSteamCmd } from '../../electron/steamcmd';
import { enableDownloadedWorkshopMods } from '../../electron/downloadedMods';
import { scanModsFolder } from '../../electron/mods';
import { syncModsToGameFolder } from '../../electron/modsSync';
import { mirrorModsConfig } from '../../electron/modsConfigXml';

/**
 * Live run: a real SteamCMD download and a real RimWorld launch, with every
 * path that would touch the user's world redirected into the sandbox.
 */
export interface Check {
  id: string;
  ok: boolean;
  detail: string;
}

const HARMONY = '2009463077';

function write(filePath: string, contents: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, 'utf-8');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function killTree(pid: number): void {
  try {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {
    // best effort
  }
}

export async function run(sandboxRoot: string): Promise<{ checks: Check[] }> {
  const checks: Check[] = [];
  const check = (id: string, ok: boolean, detail = '') => {
    checks.push({ id, ok, detail });
    if (!ok) throw new Error(`${id}: ${detail}`);
  };
  try {
    await runInner(sandboxRoot, check);
  } catch (err) {
    // Keep every check recorded before the failure so the report is useful.
    checks.push({ id: 'aborted', ok: false, detail: String((err as Error)?.stack ?? err) });
  }
  return { checks };
}

async function runInner(
  sandboxRoot: string,
  check: (id: string, ok: boolean, detail?: string) => void
): Promise<void> {

  const exePath = process.env.RIMU_E2E_GAME_EXE ?? '';
  const steamCmdPath = process.env.RIMU_E2E_STEAMCMD ?? '';
  const liveMods = path.join(sandboxRoot, 'liveMods');
  const liveSaveData = path.join(sandboxRoot, 'liveSaveData');
  fs.mkdirSync(liveMods, { recursive: true });
  fs.mkdirSync(path.join(liveSaveData, 'Config'), { recursive: true });

  check('game-exe-present', fs.existsSync(exePath), exePath);
  check('steamcmd-present', fs.existsSync(steamCmdPath), steamCmdPath);

  const base = await readConfig();
  await writeConfig({
    ...base,
    modsFolderPath: liveMods,
    modsConfigPath: path.join(liveSaveData, 'Config', 'ModsConfig.xml'),
    rimWorldExePath: exePath,
    steamCmdPath,
    instancesFolder: path.join(sandboxRoot, 'instances'),
    instanceMode: false,
    activeInstanceId: '',
    backupUpdatedMods: false,
  });

  const provisioned = await provisionInstance({
    name: 'Live Download Test',
    sourceModsFolder: liveMods,
    copySourceMods: true,
    backend: 'standalone',
    setActive: true,
    activateInstanceMode: true,
  });
  check(
    'instance-created',
    fs.existsSync(provisioned.instanceRoot),
    provisioned.instanceRoot
  );
  check(
    'instance-has-own-config',
    fs.existsSync(provisioned.modsConfigPath),
    provisioned.modsConfigPath
  );

  const effective = await resolveEffectivePaths();
  check(
    'effective-paths-use-instance',
    effective.modsFolderPath === provisioned.modsDir,
    `${effective.modsFolderPath} vs ${provisioned.modsDir}`
  );

  const progress: string[] = [];
  const download = await downloadWorkshopModWithSteamCmd({
    queueItemId: 'e2e-live-harmony',
    workshopId: HARMONY,
    targetFolder: provisioned.modsDir,
    skipIfInstalled: false,
    onProgress: (event) => {
      if (event.logLine) progress.push(event.logLine);
      if (event.statusText) progress.push(`status: ${event.statusText}`);
    },
  });
  check(
    'download-succeeded',
    download.ok === true,
    `${JSON.stringify(download)} | last log: ${progress.slice(-3).join(' / ')}`
  );
  check(
    'download-reported-mod',
    Boolean(download.modName),
    String(download.modName)
  );
  check(
    'download-installed-path',
    Boolean(download.installedPath) && fs.existsSync(download.installedPath ?? ''),
    String(download.installedPath)
  );

  const instanceMods = fs.readdirSync(provisioned.modsDir);
  check('downloaded-folder-in-instance', instanceMods.length > 0, instanceMods.join(','));
  const modFolder = path.join(provisioned.modsDir, instanceMods[0]);
  check(
    'downloaded-mod-has-about',
    fs.existsSync(path.join(modFolder, 'About', 'About.xml')),
    modFolder
  );
  const publishedId = fs
    .readFileSync(path.join(modFolder, 'About', 'PublishedFileId.txt'), 'utf-8')
    .trim();
  check('downloaded-published-file-id', publishedId === HARMONY, publishedId);

  const enabled = await enableDownloadedWorkshopMods({
    modsFolderPath: provisioned.modsDir,
    modsConfigPath: provisioned.modsConfigPath,
    workshopIds: [HARMONY],
  });
  check(
    'download-enabled-in-instance-config',
    enabled.enabled.length === 1,
    JSON.stringify(enabled)
  );

  const scan = await scanModsFolder(provisioned.modsDir, provisioned.modsConfigPath, {
    exePath,
    fallbackModsFolderPath: provisioned.modsDir,
  });
  const scanned = scan.find((mod) => mod.workshopId === HARMONY);
  check('scan-sees-downloaded-mod', Boolean(scanned), scan.map((m) => m.folder).join(','));
  check('scan-marks-downloaded-enabled', scanned?.enabled === true, String(scanned?.enabled));

  // The launch sequence: copy instance mods into the game folder, mirror the
  // config. Both run against sandbox folders here, never the real install.
  const fakeGameMods = path.join(sandboxRoot, 'fakeGameMods');
  fs.mkdirSync(fakeGameMods, { recursive: true });
  const sync = await syncModsToGameFolder({
    sourceModsFolder: provisioned.modsDir,
    gameModsFolder: fakeGameMods,
  });
  check('launch-sync-copied-mod', sync.copied === 1, JSON.stringify(sync));
  check(
    'launch-sync-file-present',
    fs.existsSync(path.join(fakeGameMods, instanceMods[0], 'About', 'About.xml')),
    fakeGameMods
  );

  const mirrorTarget = path.join(sandboxRoot, 'mirror/Config/ModsConfig.xml');
  const mirrored = await mirrorModsConfig(provisioned.modsConfigPath, mirrorTarget);
  check('launch-config-mirrored', mirrored === true, mirrorTarget);

  // Real game launch with an isolated save-data folder.
  const playerLog = path.join(liveSaveData, 'Player.log');
  fs.rmSync(playerLog, { force: true });
  const child = spawn(exePath, [`-savedatafolder=${liveSaveData}`], {
    cwd: path.dirname(exePath),
    detached: true,
    stdio: 'ignore',
  });
  check('game-process-started', Boolean(child.pid), String(child.pid));

  // Unity writes Player.log to LocalLow whatever -savedatafolder says, so boot
  // evidence is the game creating its own config inside the redirected folder
  // (or a Player.log appearing there on newer builds).
  const bootMarker = path.join(liveSaveData, 'Config', 'ModsConfig.xml');
  let booted = false;
  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await sleep(2000);
      if (fs.existsSync(playerLog) && fs.statSync(playerLog).size > 500) {
        booted = true;
        break;
      }
      if (fs.existsSync(bootMarker) && fs.statSync(bootMarker).size > 0) {
        booted = true;
        break;
      }
    }
  } finally {
    // The game must never outlive the test, even when a check fails.
    if (child.pid) killTree(child.pid);
    await sleep(3000);
  }
  check(
    'game-booted-with-isolated-save-data',
    booted,
    `config written=${fs.existsSync(bootMarker)} | save data=${fs.readdirSync(liveSaveData).join(',')}`
  );
  check(
    'game-read-config-from-sandbox',
    fs.existsSync(path.join(liveSaveData, 'Config')) &&
      fs.readdirSync(path.join(liveSaveData, 'Config')).length > 0,
    fs.readdirSync(liveSaveData).join(',')
  );
  const listed = await listInstances();
  check(
    'sandbox-instances-only',
    listed.instances.every((instance) =>
      instance.modsFolderPath.toLowerCase().startsWith(sandboxRoot.toLowerCase())
    ),
    JSON.stringify(listed.instances.map((instance) => instance.modsFolderPath))
  );
}
