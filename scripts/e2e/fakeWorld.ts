import fs from 'node:fs';
import path from 'node:path';

/**
 * A fake RimWorld install for end-to-end runs.
 *
 * Everything lives under one temp folder: a game folder with Core + a DLC in
 * `Data`, a handful of mods in `Mods` (one Steam-named, one Workshop-ID-named,
 * one with no About.xml), a save-data folder holding ModsConfig.xml, a save and
 * a scenario, plus an empty instances folder. The executable is a stand-in file:
 * nothing here launches a game.
 */

export interface FakeWorld {
  root: string;
  gameDir: string;
  exePath: string;
  modsDir: string;
  dataDir: string;
  savedataDir: string;
  modsConfigPath: string;
  savesDir: string;
  scenariosDir: string;
  instancesDir: string;
}

function write(filePath: string, contents: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, 'utf-8');
}

function about(meta: {
  name: string;
  packageId: string;
  author?: string;
  version?: string;
  dependencies?: { packageId: string; displayName: string; workshopId?: string }[];
  supportedVersions?: string[];
}): string {
  const deps = (meta.dependencies ?? [])
    .map(
      (dep) =>
        `    <li>\n      <packageId>${dep.packageId}</packageId>\n      <displayName>${dep.displayName}</displayName>\n${
          dep.workshopId
            ? `      <steamWorkshopUrl>https://steamcommunity.com/sharedfiles/filedetails/?id=${dep.workshopId}</steamWorkshopUrl>\n`
            : ''
        }    </li>`
    )
    .join('\n');
  const versions = (meta.supportedVersions ?? ['1.5'])
    .map((version) => `    <li>${version}</li>`)
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<ModMetaData>
  <name>${meta.name}</name>
  <author>${meta.author ?? 'RIMU Sandbox'}</author>
  <packageId>${meta.packageId}</packageId>
  <modVersion>${meta.version ?? '1.0.0'}</modVersion>
  <supportedVersions>
${versions}
  </supportedVersions>
${
  meta.dependencies && meta.dependencies.length > 0
    ? `  <modDependencies>\n${deps}\n  </modDependencies>\n`
    : ''
}</ModMetaData>
`;
}

export const MODS_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<ModsConfigData>
  <version>1.5.4104 rev435</version>
  <activeMods>
    <li>ludeon.rimworld</li>
    <li>ludeon.rimworld.royalty</li>
    <li>jaxe.rimhud</li>
  </activeMods>
  <knownExpansions>
    <li>ludeon.rimworld.royalty</li>
  </knownExpansions>
</ModsConfigData>
`;

export function buildFakeWorld(root: string): FakeWorld {
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });

  const gameDir = path.join(root, 'RimWorld');
  const exePath = path.join(gameDir, 'RimWorldWin64.exe');
  write(exePath, 'not a real executable');
  write(path.join(gameDir, 'Version.txt'), '1.5.4104 rev435\n');

  // Core and a DLC live in Data, not in Mods — the scan has to pick them up.
  write(
    path.join(gameDir, 'Data/Core/About/About.xml'),
    about({ name: 'Core', packageId: 'ludeon.rimworld', author: 'Ludeon Studios' })
  );
  write(
    path.join(gameDir, 'Data/Royalty/About/About.xml'),
    about({
      name: 'Royalty',
      packageId: 'ludeon.rimworld.royalty',
      author: 'Ludeon Studios',
    })
  );

  const modsDir = path.join(gameDir, 'Mods');

  // Downloaded by RIMU: folder is the Workshop ID.
  write(
    path.join(modsDir, '1508850027/About/About.xml'),
    about({ name: 'RimHUD', packageId: 'jaxe.rimhud', author: 'Jaxe' })
  );
  write(path.join(modsDir, '1508850027/About/PublishedFileId.txt'), '1508850027');
  write(path.join(modsDir, '1508850027/Textures/hud.png'), 'fake texture');

  // Installed by Steam: folder is the mod's own name.
  write(
    path.join(modsDir, 'Harmony/About/About.xml'),
    about({
      name: 'Harmony',
      packageId: 'brrainz.harmony',
      author: 'Andreas Pardeike',
      dependencies: [
        { packageId: 'brrainz.harmony', displayName: 'Harmony' },
      ],
    })
  );
  write(path.join(modsDir, 'Harmony/About/PublishedFileId.txt'), '2009463077');

  // A local/git-style mod with a dependency, no Workshop id.
  write(
    path.join(modsDir, 'FCP-TestMod/About/About.xml'),
    about({
      name: 'FCP Test Mod',
      packageId: 'fcp.testmod',
      dependencies: [
        {
          packageId: 'brrainz.harmony',
          displayName: 'Harmony',
          workshopId: '2009463077',
        },
      ],
    })
  );

  // Broken on purpose: no About.xml at all.
  fs.mkdirSync(path.join(modsDir, 'BrokenMod/Textures'), { recursive: true });

  const savedataDir = path.join(root, 'SaveData');
  const modsConfigPath = path.join(savedataDir, 'Config/ModsConfig.xml');
  write(modsConfigPath, MODS_CONFIG_XML);
  write(path.join(savedataDir, 'Saves/colony.rws'), 'fake save');
  write(path.join(savedataDir, 'Scenarios/sandbox.rsc'), 'fake scenario');
  write(path.join(savedataDir, 'Config/Prefs.xml'), '<Prefs/>');

  const instancesDir = path.join(root, 'Instances');
  fs.mkdirSync(instancesDir, { recursive: true });

  return {
    root,
    gameDir,
    exePath,
    modsDir,
    dataDir: path.join(gameDir, 'Data'),
    savedataDir,
    modsConfigPath,
    savesDir: path.join(savedataDir, 'Saves'),
    scenariosDir: path.join(savedataDir, 'Scenarios'),
    instancesDir,
  };
}
