import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { installModFolder } from './installMod';

/**
 * Reading and restoring the copies RIMU makes before a mod is replaced.
 *
 * `installModFolder` writes each backup to `<backupRoot>/<modId>-<timestamp>`
 * and backups are the only undo an updated mod has, so this module is the read
 * side: what exists, when it was taken, and how much space it takes.
 */

export interface ModBackupEntry {
  /** Folder name inside the backup root. */
  name: string;
  /** Folder name the backup was taken from, inside the Mods folder. */
  modId: string;
  /** ISO timestamp taken from the folder name; '' when it cannot be parsed. */
  takenAt: string;
}

/**
 * `SomeMod-2026-01-02T03-04-05-678Z` → mod id plus ISO date.
 *
 * The timestamp uses `-` instead of `:` and `.`, so the split has to be made on
 * the last 25 characters rather than on the first dash: mod ids contain dashes
 * of their own.
 */
export function parseBackupFolderName(
  name: string
): { modId: string; takenAt: string } | null {
  const match = name.match(
    /^(.+)-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)$/
  );
  if (!match) return null;
  const [, modId, stamp] = match;
  const iso = stamp
    .replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, 'T$1:$2:$3.$4Z')
    .replace(/^(\d{4})-(\d{2})-(\d{2})T/, '$1-$2-$3T');
  return { modId, takenAt: iso };
}

/**
 * Every backup RIMU has taken, newest first.
 *
 * Folders that do not parse as a RIMU backup are skipped rather than shown:
 * the backup root is a plain folder the user can put anything in, and listing
 * unrelated folders as restorable mods would be a trap.
 */
export async function listModBackups(
  backupRoot: string
): Promise<ModBackupEntry[]> {
  let entries;
  try {
    entries = await fsp.readdir(backupRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  const backups: ModBackupEntry[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const parsed = parseBackupFolderName(entry.name);
    if (!parsed) continue;
    const dir = path.join(backupRoot, entry.name);
    if (!fs.existsSync(path.join(dir, 'About', 'About.xml'))) continue;
    // Sizes are deliberately not measured here: a backup of a large mod can be
    // hundreds of MB, and walking every backup just to list them would make the
    // dialog slow for exactly the users who update often.
    backups.push({
      name: entry.name,
      modId: parsed.modId,
      takenAt: parsed.takenAt,
    });
  }
  return backups.sort((a, b) => b.takenAt.localeCompare(a.takenAt));
}

/**
 * Puts a backup back as the mod's folder.
 *
 * The copy goes through `installModFolder`, so the version being replaced is
 * itself backed up first: restoring is undoable like an update is, and a
 * half-copied restore can never leave the Mods folder without the mod.
 */
export async function restoreModBackup(params: {
  backupRoot: string;
  backupName: string;
  modsFolderPath: string;
}): Promise<{ destDir: string; previousVersionBackup?: string }> {
  const { backupRoot, backupName, modsFolderPath } = params;
  const parsed = parseBackupFolderName(backupName);
  if (!parsed) {
    throw new Error('That folder is not a RIMU mod backup.');
  }
  const source = path.join(backupRoot, backupName);
  const aboutPath = path.join(source, 'About', 'About.xml');
  if (!fs.existsSync(aboutPath)) {
    throw new Error('That backup has no About/About.xml, so it cannot be restored as a mod.');
  }

  // installModFolder renames the staged copy into place, so stage on the same
  // volume as the Mods folder to keep the final step a rename.
  const staging = path.join(modsFolderPath, `.rimu-restore-${Date.now()}`);
  await fsp.mkdir(modsFolderPath, { recursive: true });
  try {
    await fsp.cp(source, staging, { recursive: true, force: true });
    const result = await installModFolder({
      stagingModDir: staging,
      modsFolderPath,
      modId: parsed.modId,
      backupRoot,
    });
    return { destDir: result.destDir, previousVersionBackup: result.backedUpPath };
  } finally {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}
