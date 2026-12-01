import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

/** Folder name the app uses now. */
export const APP_FOLDER_NAME = 'RIMU';

/**
 * Folder names earlier builds created. `RimWorld Mod Updater` was the default
 * Documents instances folder; `rimworld-mod-updater` is Electron's old
 * user-data folder name.
 */
const LEGACY_NAME_SEGMENTS = ['rimworld mod updater', 'rimworld-mod-updater'];

/**
 * Rewrites any path segment that uses an old app name to `RIMU`, e.g.
 * `...\Documents\RimWorld Mod Updater\Instances\Pack` becomes
 * `...\Documents\RIMU\Instances\Pack`.
 *
 * Returns null when the path does not use an old name. Siblings such as
 * `RimWorld Mod Updater Backup` are matched on the whole segment and never
 * rewritten.
 */
export function remapLegacyNameSegments(
  value: string,
  replacement: string = APP_FOLDER_NAME
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(/[\\/]+/);
  let changed = false;
  const next = parts.map((segment) => {
    if (LEGACY_NAME_SEGMENTS.includes(segment.trim().toLowerCase())) {
      changed = true;
      return replacement;
    }
    return segment;
  });

  return changed ? next.join(path.sep) : null;
}

/**
 * Returns the RIMU-named equivalent of a saved path only when it is safe to
 * switch to it:
 *
 * - the RIMU path already exists (the folder was renamed or merged), or
 * - the old path is gone (it cannot come back), or
 * - there is nothing at either path.
 *
 * Returns null when the old path is still the only usable one, so a failed
 * folder move can never point the app at a folder that isn't there.
 */
export function remapLegacyPathIfUsable(value: string): string | null {
  const mapped = remapLegacyNameSegments(value);
  if (!mapped) return null;

  const resolvedValue = path.resolve(value);
  if (samePath(mapped, resolvedValue)) return null;
  if (fs.existsSync(mapped)) return mapped;
  if (!fs.existsSync(resolvedValue)) return mapped;
  return null;
}

export interface LegacyFolderPair {
  legacyRoot: string;
  newRoot: string;
}

export interface LegacyFolderMigrationResult {
  /** Old folder renamed to the new name. */
  renamed: string[];
  /** Both existed; missing entries were copied and the old folder kept. */
  merged: string[];
  /** Migration was already done for this pair. */
  skipped: string[];
  /** Could not rename or copy; old folder left untouched. */
  failed: string[];
}

const MERGE_MARKER = '.rimu-legacy-merge.json';

function samePath(a: string, b: string): boolean {
  const left = path.resolve(a);
  const right = path.resolve(b);
  if (process.platform === 'win32' || process.platform === 'darwin') {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}

/**
 * Migrates folders that still carry an old app name to their RIMU name.
 *
 * - Old folder only: it is renamed, so paths inside keep working once the app
 *   rewrites its saved paths.
 * - Both exist: missing entries are copied in without overwriting anything, the
 *   old folder is kept as a backup, and a marker stops the merge repeating.
 * - Nothing is ever deleted.
 */
export async function migrateLegacyNameFolders(
  pairs: LegacyFolderPair[]
): Promise<LegacyFolderMigrationResult> {
  const result: LegacyFolderMigrationResult = {
    renamed: [],
    merged: [],
    skipped: [],
    failed: [],
  };

  for (const pair of pairs) {
    const legacy = path.resolve(pair.legacyRoot);
    const target = path.resolve(pair.newRoot);
    if (samePath(legacy, target)) continue;
    if (!fs.existsSync(legacy)) continue;

    if (fs.existsSync(path.join(target, MERGE_MARKER))) {
      result.skipped.push(target);
      continue;
    }

    if (!fs.existsSync(target)) {
      try {
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await fsp.rename(legacy, target);
        result.renamed.push(target);
        continue;
      } catch {
        // Locked folder or another volume: fall back to a non-destructive copy.
      }
    }

    try {
      await fsp.mkdir(target, { recursive: true });
      await fsp.cp(legacy, target, {
        recursive: true,
        force: false,
        errorOnExist: false,
      });
      await fsp.writeFile(
        path.join(target, MERGE_MARKER),
        JSON.stringify(
          { from: legacy, to: target, at: new Date().toISOString() },
          null,
          2
        ),
        'utf-8'
      );
      result.merged.push(target);
    } catch {
      result.failed.push(target);
    }
  }

  return result;
}
