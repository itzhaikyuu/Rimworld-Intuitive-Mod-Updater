import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Config files left behind by mods that are no longer installed.
 *
 * RimWorld never deletes a mod's settings when the mod is removed or when a new
 * game version starts a fresh config folder, so `Config/` fills up with XML
 * files nothing reads. They are harmless on their own, which is exactly why
 * they are a bad thing to delete automatically: a re-subscribed mod expects its
 * old settings back. This module only finds them, and moving them aside is a
 * move, never a delete.
 */

/** Files RimWorld itself owns; they are never reported as leftovers. */
const SYSTEM_CONFIG_KEYS = new Set([
  'modsconfig',
  'prefs',
  'keyprefs',
  'hotkeys',
  'ideologyprefs',
]);

/** A short stem like "UI" would match everything, so overlap needs length. */
const MIN_OVERLAP = 6;

export function normalizeConfigKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\.xml$/i, '')
    .replace(/[\s_-]+/g, '');
}

function lastSegment(packageId: string): string {
  const parts = packageId.trim().toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function overlaps(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (Math.min(a.length, b.length) < MIN_OVERLAP) return false;
  return a.includes(b) || b.includes(a);
}

/**
 * Config file names that match no installed mod.
 *
 * Matching is deliberately forgiving in one direction and strict in the other:
 * a file is kept when anything about it could belong to an installed mod
 * (packageId, its last dot-segment, the display name, or a substring of at
 * least six characters), because a false positive here would hide a real
 * leftover while a false negative only leaves a file the user can delete
 * themselves.
 */
function collectKeys(knownPackageIds: string[], knownModNames: string[]) {
  const packageKeys = new Set<string>();
  const nameKeys = new Set<string>();
  for (const id of knownPackageIds) {
    const full = normalizeConfigKey(id);
    if (full) packageKeys.add(full);
    const segment = normalizeConfigKey(lastSegment(id));
    if (segment) packageKeys.add(segment);
  }
  for (const name of knownModNames) {
    const key = normalizeConfigKey(name);
    if (key) nameKeys.add(key);
  }
  return {
    packageKeys,
    nameKeys,
    packageList: [...packageKeys],
    nameList: [...nameKeys],
  };
}

export function findOrphanConfigs(
  files: string[],
  knownPackageIds: string[],
  knownModNames: string[]
): string[] {
  const { packageKeys, nameKeys, packageList, nameList } = collectKeys(
    knownPackageIds,
    knownModNames
  );

  const orphans: string[] = [];
  for (const file of files) {
    if (!/\.xml$/i.test(file)) continue;
    const stem = normalizeConfigKey(file);
    if (!stem || SYSTEM_CONFIG_KEYS.has(stem)) continue;
    if (packageKeys.has(stem) || nameKeys.has(stem)) continue;
    if (packageList.some((key) => overlaps(stem, key))) continue;
    if (nameList.some((key) => overlaps(stem, key))) continue;
    orphans.push(file);
  }
  return orphans.sort((a, b) => a.localeCompare(b));
}

/**
 * Config files that look like settings for one of the given mods, using the
 * same forgiving match as `findOrphanConfigs`. RimWorld itself owns the system
 * files (ModsConfig, Prefs, …); they are never included.
 */
export function selectModSettingsFiles(
  files: string[],
  knownPackageIds: string[],
  knownModNames: string[]
): string[] {
  const { packageKeys, nameKeys, packageList, nameList } = collectKeys(
    knownPackageIds,
    knownModNames
  );
  const matched: string[] = [];
  for (const file of files) {
    if (!/\.xml$/i.test(file)) continue;
    const stem = normalizeConfigKey(file);
    if (!stem || SYSTEM_CONFIG_KEYS.has(stem)) continue;
    if (packageKeys.has(stem) || nameKeys.has(stem)) {
      matched.push(file);
      continue;
    }
    if (packageList.some((key) => overlaps(stem, key))) matched.push(file);
    else if (nameList.some((key) => overlaps(stem, key))) matched.push(file);
  }
  return matched.sort((a, b) => a.localeCompare(b));
}

export async function readConfigFileNames(configDir: string): Promise<string[]> {
  try {
    const entries = await fsp.readdir(configDir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

/**
 * Moves the named config files into `quarantineDir`.
 *
 * Anything that could escape the config folder is refused, a missing file is
 * skipped rather than failing the batch, and the original names are kept so a
 * file can be put back by hand.
 */
export async function quarantineConfigFiles(
  configDir: string,
  fileNames: string[],
  quarantineDir: string
): Promise<{ moved: string[]; error?: string }> {
  const moved: string[] = [];
  try {
    await fsp.mkdir(quarantineDir, { recursive: true });
  } catch (err) {
    return { moved, error: (err as Error).message };
  }

  for (const name of fileNames) {
    if (
      !name ||
      name.startsWith('.') ||
      name.includes('/') ||
      name.includes('\\') ||
      path.basename(name) !== name
    ) {
      return { moved, error: `Refused a suspicious file name: ${name}` };
    }
    if (!/\.xml$/i.test(name)) continue;
    const source = path.join(configDir, name);
    if (!fs.existsSync(source)) continue;
    const target = path.join(quarantineDir, name);
    try {
      await fsp.mkdir(quarantineDir, { recursive: true });
      await fsp.rename(source, target);
      moved.push(name);
    } catch {
      // A cross-device move (or a name already in quarantine) falls back to a
      // copy, which is still a move for the user's purposes.
      try {
        await fsp.copyFile(source, target);
        await fsp.rm(source, { force: true });
        moved.push(name);
      } catch (err) {
        return { moved, error: (err as Error).message };
      }
    }
  }
  return { moved };
}
