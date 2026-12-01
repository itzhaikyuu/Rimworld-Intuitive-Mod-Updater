import fs from 'node:fs';
import path from 'node:path';

/**
 * Path helpers shared by the RimSort reader and the sorter import.
 *
 * No Electron imports, so they can be unit tested (and so `rimsort.ts` stays
 * loadable without the app shell).
 */

/**
 * Reads the `-savedatafolder=` argument RimSort passes to the game.
 * RimSort stores this as either a string or an array of arguments.
 */
export function parseSaveDataFolder(runArgs: unknown): string {
  const parts = Array.isArray(runArgs)
    ? runArgs.filter((part): part is string => typeof part === 'string')
    : typeof runArgs === 'string'
      ? [runArgs]
      : [];
  for (const part of parts) {
    const match = part.match(/-savedatafolder=(?:"([^"]+)"|(\S+))/i);
    const value = (match?.[1] ?? match?.[2] ?? '').trim();
    if (value) return value;
  }
  return '';
}

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

/**
 * True only for a direct child of RimSort's `instances` folder.
 *
 * The delete action refuses anything else, so a bad path (another app's
 * folder, the game install, a RIMU instance) can never be removed from here.
 */
export function isRimSortInstanceFolder(
  rimSortDataDir: string,
  target: string
): boolean {
  if (!rimSortDataDir || !target) return false;
  const instancesDir = path.join(path.resolve(rimSortDataDir), 'instances');
  const resolved = path.resolve(target);
  if (resolved.toLowerCase() === instancesDir.toLowerCase()) return false;
  return (
    path.dirname(resolved).toLowerCase() === instancesDir.toLowerCase()
  );
}

/**
 * RimSort's `local_folder` is the Mods folder itself, but some entries point at
 * the instance root, so accept both shapes.
 */
export function resolveRimSortModsFolder(localFolder: string): string {
  if (!localFolder) return '';
  if (path.basename(localFolder).toLowerCase() === 'mods') return localFolder;
  const nested = path.join(localFolder, 'Mods');
  return isDirectory(nested) ? nested : localFolder;
}
