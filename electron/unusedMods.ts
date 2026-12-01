import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import { readConfig } from './config';
import { loadInstancesFromFolder } from './instances';
import {
  collectPackageIdsFromModsFolder,
  detectRimWorldPaths,
} from './instanceProvisioner';
import { readModAboutXml } from './mods';

/**
 * The game only loads mods that physically exist in <game>/Mods, and RIMU's
 * instance sync is additive on purpose: copying is safe, deleting is not. The
 * cost is that the folder accumulates the union of every instance launched.
 *
 * These two functions reclaim that space *explicitly*: list what nothing uses,
 * then move exactly those folders aside on request. Nothing is ever deleted.
 */

export interface UnusedGameMod {
  folder: string;
  path: string;
  packageId: string;
  name: string;
}

export interface UnusedModsScan {
  gameModsFolder: string;
  mods: UnusedGameMod[];
  /** Mods kept because an instance, or the game itself, loads them. */
  keptCount: number;
}

async function resolveGameModsFolder(): Promise<string> {
  const cfg = await readConfig();
  const paths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath,
  }).catch(() => null);
  const folder = paths?.gameFolder
    ? path.join(paths.gameFolder, 'Mods')
    : cfg.modsFolderPath;
  if (folder && fs.existsSync(folder)) return folder;
  throw new Error(
    'RimWorld was not found, so there is no game Mods folder to clean up. Set it in Settings first.'
  );
}

/** Package ids every instance loads, plus the game's own DLC. */
async function collectUsedPackageIds(): Promise<Set<string>> {
  const cfg = await readConfig();
  const used = new Set<string>();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder).catch(
    () => []
  );
  for (const instance of instances) {
    for (const id of await collectPackageIdsFromModsFolder(
      instance.modsFolderPath
    )) {
      used.add(id.trim().toLowerCase());
    }
  }
  return used;
}

function normalize(value: string): string {
  return value.trim().replace(/\\/g, '/').toLowerCase();
}

export async function listUnusedGameMods(): Promise<UnusedModsScan> {
  const gameModsFolder = await resolveGameModsFolder();
  const used = await collectUsedPackageIds();

  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(gameModsFolder, { withFileTypes: true });
  } catch {
    return { gameModsFolder, mods: [], keptCount: 0 };
  }

  const mods: UnusedGameMod[] = [];
  let keptCount = 0;

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dir = path.join(gameModsFolder, entry.name);
    if (!fs.existsSync(path.join(dir, 'About', 'About.xml'))) continue;
    const about = await readModAboutXml(dir, entry.name);
    const packageId = (about?.packageId ?? '').trim().toLowerCase();
    // Official content is never touched, and an unreadable packageId cannot be
    // matched against instances, so it stays.
    if (!packageId || packageId.startsWith('ludeon.')) {
      keptCount += 1;
      continue;
    }
    if (used.has(packageId)) {
      keptCount += 1;
      continue;
    }
    mods.push({
      folder: entry.name,
      path: dir,
      packageId,
      name: about?.name || entry.name,
    });
  }

  mods.sort((a, b) => a.name.localeCompare(b.name));
  return { gameModsFolder, mods, keptCount };
}

export interface UnusedModsRemoval {
  gameModsFolder: string;
  trashFolder: string;
  moved: UnusedGameMod[];
  failed: { path: string; error: string }[];
}

/**
 * Moves the given folders out of <game>/Mods into RIMU's own `removed-mods`
 * folder. Every path is re-validated here, so a stale renderer list cannot
 * remove a mod that became active in the meantime.
 */
export async function removeUnusedGameMods(
  paths: string[]
): Promise<UnusedModsRemoval> {
  const scan = await listUnusedGameMods();
  const allowed = new Map(scan.mods.map((mod) => [normalize(mod.path), mod]));
  const trashFolder = path.join(
    app.getPath('userData'),
    'removed-mods',
    new Date().toISOString().replace(/[:.]/g, '-')
  );

  const moved: UnusedGameMod[] = [];
  const failed: { path: string; error: string }[] = [];

  for (const raw of paths) {
    const target = path.resolve(String(raw));
    const match = allowed.get(normalize(target));
    if (!match) {
      failed.push({
        path: target,
        error: 'Still used by an instance (or not a mod folder), so it was kept.',
      });
      continue;
    }
    try {
      await fsp.mkdir(trashFolder, { recursive: true });
      await fsp.rename(target, path.join(trashFolder, match.folder));
      moved.push(match);
    } catch (err) {
      failed.push({ path: target, error: (err as Error).message });
    }
  }

  return { gameModsFolder: scan.gameModsFolder, trashFolder, moved, failed };
}
