import type { DiskScannedMod } from '../types/mods';

/**
 * Builds the set of keys that identify an installed mod.
 *
 * Workshop IDs come from `About/PublishedFileId.txt`; folder names are kept as
 * a fallback for mods whose folder is the numeric Workshop ID. Matching by
 * folder alone fails for almost every mod, because Steam installs them under
 * their real name (`Harmony`), not `2009463077`.
 */
export function collectInstalledWorkshopKeys(
  mods: Array<Pick<DiskScannedMod, 'folder' | 'workshopId'>>
): Set<string> {
  const keys = new Set<string>();
  for (const mod of mods) {
    if (mod.folder) keys.add(mod.folder.trim());
    if (mod.workshopId) keys.add(mod.workshopId.trim());
  }
  keys.delete('');
  return keys;
}

export interface MissingDependencyInput {
  dependencyIds: readonly string[];
  installed: ReadonlySet<string>;
  queued: Iterable<string>;
}

/**
 * Returns the dependency IDs that are neither installed nor already queued,
 * de-duplicated and in the original order.
 */
export function findMissingDependencyIds({
  dependencyIds,
  installed,
  queued,
}: MissingDependencyInput): string[] {
  const queuedIds = new Set(queued);
  const seen = new Set<string>();
  const missing: string[] = [];

  for (const rawId of dependencyIds) {
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (installed.has(id) || queuedIds.has(id)) continue;
    missing.push(id);
  }

  return missing;
}
