import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installStagingModToModsFolder } from '../../electron/mods';
import { downloadWorkshopModWithSteamCmd } from '../../electron/steamcmd';

const HARMONY_ID = '2009463077';

async function main(): Promise<void> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-e2e-'));
  const userData =
    process.env.RIMU_TEST_USER_DATA ?? path.join(root, 'userData');
  const modsFolder = path.join(root, 'Mods');
  const staging = path.join(root, 'staging');

  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(modsFolder, { recursive: true });
  fs.mkdirSync(path.join(staging, 'About'), { recursive: true });
  fs.writeFileSync(
    path.join(staging, 'About', 'About.xml'),
    [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<ModMetaData>',
      '  <name>Harmony</name>',
      '  <author>brrainz</author>',
      '  <packageId>brrainz.harmony</packageId>',
      '  <supportedVersions><li>1.5</li></supportedVersions>',
      '</ModMetaData>',
    ].join('\n'),
    'utf-8'
  );
  fs.writeFileSync(
    path.join(staging, 'About', 'PublishedFileId.txt'),
    HARMONY_ID,
    'utf-8'
  );

  fs.writeFileSync(
    path.join(userData, 'config.json'),
    JSON.stringify(
      {
        modsFolderPath: modsFolder,
        modsConfigPath: '',
        steamCmdPath: path.join(root, 'missing-steamcmd.exe'),
        theme: 'dark',
        githubToken: '',
        backupUpdatedMods: false,
        autoDownloadDependencies: true,
        instanceMode: false,
        activeInstanceId: '',
        instancesFolder: path.join(root, 'instances'),
        instanceBackend: 'standalone',
        autoProvisionInstances: false,
        hasCompletedSetup: true,
      },
      null,
      2
    ),
    'utf-8'
  );

  // "First download": the real installer places the Workshop content in
  // Mods/<workshopId>, exactly as a completed SteamCMD run does.
  await installStagingModToModsFolder({
    stagingModDir: staging,
    modsFolderPath: modsFolder,
    modId: HARMONY_ID,
    backupUpdatedMods: false,
  });

  // "Second download": the dependency item a later mod queues for Harmony.
  const logs: string[] = [];
  const result = await downloadWorkshopModWithSteamCmd({
    queueItemId: 'q-harmony',
    workshopId: HARMONY_ID,
    targetFolder: modsFolder,
    skipIfInstalled: true,
    onProgress: (event) => {
      if (event.logLine) logs.push(event.logLine);
    },
  });

  const harmonyPresent = fs.existsSync(
    path.join(modsFolder, HARMONY_ID, 'About', 'About.xml')
  );

  process.stdout.write(
    `${JSON.stringify({ result, logs, harmonyPresent, modsFolder })}\n`
  );
}

main().catch((err: unknown) => {
  process.stderr.write(`${(err as Error).message}\n`);
  process.exit(1);
});
