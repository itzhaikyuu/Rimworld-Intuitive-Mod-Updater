import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { parseAboutXml } from './aboutParse';

/**
 * Radically compatible mod install strategy: RimWorld can only load mods that
 * physically exist in <game>/Mods, so copies are made into the real folder
 * instead of symlinks/junctions (no privileges, no broken links after game
 * updates, identical behaviour on Windows, macOS and Linux).
 *
 * The sync is strictly additive: it never moves, renames or deletes anything.
 * Which mods are enabled is controlled solely by ModsConfig.xml, so an
 * interrupted or unexpected app close cannot leave a mod "lost" somewhere.
 */
export interface ModSyncProgress {
  phase: 'scanning' | 'copying' | 'done';
  copied: number;
  total: number;
  current: string;
}

export interface ModSyncResult {
  copied: number;
  existed: number;
  failed: number;
  sourceModsFolder: string;
  gameModsFolder: string;
}

interface FolderMod {
  folder: string;
  packageId: string;
}

function normalizePackageId(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Reads each mod folder's packageId from About/About.xml. Folders without an
 * About file are not copied: they cannot be matched reliably and RimWorld will
 * not see them as mods anyway.
 */
async function listMods(root: string): Promise<FolderMod[]> {
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const mods: FolderMod[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const aboutPath = path.join(root, entry.name, 'About', 'About.xml');
    try {
      const xml = await fsp.readFile(aboutPath, 'utf8');
      mods.push({
        folder: entry.name,
        packageId: normalizePackageId(parseAboutXml(xml, entry.name).packageId),
      });
    } catch {
      // No About.xml: skip, it is not a loadable mod folder.
    }
  }
  return mods;
}

export async function syncModsToGameFolder(params: {
  sourceModsFolder: string;
  gameModsFolder: string;
  onProgress?: (event: ModSyncProgress) => void;
}): Promise<ModSyncResult> {
  const { sourceModsFolder, gameModsFolder, onProgress } = params;
  const report = (event: ModSyncProgress) => {
    try {
      onProgress?.(event);
    } catch {
      // Renderer went away mid-sync; copying must continue.
    }
  };

  report({ phase: 'scanning', copied: 0, total: 0, current: '' });

  const sourceMods = await listMods(sourceModsFolder);
  const gameMods = await listMods(gameModsFolder);
  const installedPackageIds = new Set(gameMods.map((mod) => mod.packageId));
  const installedFolders = new Set(gameMods.map((mod) => mod.folder.toLowerCase()));

  const missing = sourceMods.filter(
    (mod) =>
      !installedPackageIds.has(mod.packageId) &&
      !installedFolders.has(mod.folder.toLowerCase())
  );
  const existed = sourceMods.length - missing.length;

  await fsp.mkdir(gameModsFolder, { recursive: true });

  // Remove temp copies left behind by a previous interrupted run, so a crash
  // can never leave a half-copied mod where the game could see it.
  try {
    for (const entry of await fsp.readdir(gameModsFolder)) {
      if (entry.startsWith('.rimu-copy-')) {
        await fsp.rm(path.join(gameModsFolder, entry), {
          recursive: true,
          force: true,
        });
      }
    }
  } catch {
    // Cleanup is best effort.
  }

  let copied = 0;
  let failed = 0;
  for (const mod of missing) {
    const from = path.join(sourceModsFolder, mod.folder);
    const to = path.join(gameModsFolder, mod.folder);
    report({
      phase: 'copying',
      copied,
      total: missing.length,
      current: mod.folder,
    });
    try {
      if (fs.existsSync(to)) {
        failed += 1;
        continue;
      }
      // Copy to a temp folder first, then rename into place: an unexpected
      // close mid-copy can only leave a temp folder, never a broken mod.
      const temp = path.join(
        gameModsFolder,
        `.rimu-copy-${mod.folder}-${Date.now()}`
      );
      try {
        await fsp.cp(from, temp, {
          recursive: true,
          force: false,
          errorOnExist: true,
        });
        await fsp.rename(temp, to);
      } catch (err) {
        await fsp.rm(temp, { recursive: true, force: true }).catch(() => {});
        throw err;
      }
      copied += 1;
    } catch {
      failed += 1;
    }
  }

  report({ phase: 'done', copied, total: missing.length, current: '' });
  return { copied, existed, failed, sourceModsFolder, gameModsFolder };
}
