import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  detectDefaultRimWorldGameFolder,
  getUserDataDir,
  readConfig,
} from './config';
import { resolveEffectivePaths } from './instances';
import { getDefaultRimWorldModsConfigPath } from './mods';
import { getDefaultRimWorldSaveDataDir } from './instanceProvisioner';

/**
 * Writes a plain-text reference of every folder RIMU uses or writes to, so a
 * user can always find their files (and their backups) without guessing — even
 * if the app was closed unexpectedly.
 */
export async function writePathsReference(): Promise<string> {
  const cfg = await readConfig();
  const effective = await resolveEffectivePaths(cfg);
  const gameFolder = detectDefaultRimWorldGameFolder();
  const gameMods = gameFolder ? path.join(gameFolder, 'Mods') : '(game not found)';
  const userData = getUserDataDir();
  const target = path.join(userData, 'paths.txt');

  const lines = [
    'RIMU paths reference',
    `Generated ${new Date().toISOString()}`,
    '',
    'RIMU never moves or deletes mod folders. Launching only copies mods that',
    "are missing from the game's Mods folder, and edits ModsConfig.xml with a",
    'backup written next to it first. Nothing is placed in hidden folders.',
    '',
    `App data folder:       ${userData}`,
    `Settings file:         ${path.join(userData, 'config.json')}`,
    `This file:             ${target}`,
    '',
    'Game (RimWorld install):',
    `  Install folder:      ${gameFolder || '(not found)'}`,
    `  Mods folder:         ${gameMods}`,
    `  ModsConfig.xml:      ${getDefaultRimWorldModsConfigPath()}`,
    `  Save data folder:    ${getDefaultRimWorldSaveDataDir()}`,
    '',
    'Active instance:',
    `  Mods folder:         ${effective.modsFolderPath}`,
    `  ModsConfig.xml:      ${effective.modsConfigPath}`,
    `  Instances folder:    ${cfg.instancesFolder}`,
    `  SteamCMD:            ${cfg.steamCmdPath || '(not set)'}`,
    '',
    'Backups written by RIMU:',
    `  Instance load order: ${effective.modsConfigPath}.rimu-backup`,
    `  Game load order:     ${getDefaultRimWorldModsConfigPath()}.rimu-backup`,
    '',
  ];

  await fsp.mkdir(userData, { recursive: true });
  await fsp.writeFile(target, lines.join('\n'), 'utf8');
  return target;
}
