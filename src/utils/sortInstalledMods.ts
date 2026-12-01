import type { DownloadedMod } from '../types/mods';

export type InstalledSortKey =
  | 'loadOrder'
  | 'name'
  | 'author'
  | 'packageId'
  | 'folder'
  | 'version'
  | 'workshopId'
  | 'installed';

/** Fields offered in the Installed Mods sort menu, in menu order. */
export const INSTALLED_SORT_FIELDS: { key: InstalledSortKey; label: string }[] = [
  { key: 'loadOrder', label: 'Load order' },
  { key: 'name', label: 'Name' },
  { key: 'author', label: 'Author(s)' },
  { key: 'packageId', label: 'PackageId' },
  { key: 'folder', label: 'Folder' },
  { key: 'version', label: 'Version' },
  { key: 'workshopId', label: 'PublishedFileId' },
  { key: 'installed', label: 'Install date' },
];

// "2" before "10", and case-insensitive, so mod names sort the way people read
// them instead of by raw character codes.
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function sortValueOf(mod: DownloadedMod, key: InstalledSortKey): string {
  switch (key) {
    case 'name':
      return mod.name;
    case 'author':
      return mod.author;
    case 'packageId':
      return mod.packageId;
    case 'folder':
      return mod.folder;
    case 'version':
      return mod.version;
    case 'workshopId':
      return mod.workshopId ?? '';
    case 'installed':
      return mod.installedAt;
    default:
      return '';
  }
}

/**
 * Sorts the Installed Mods list by one field. "loadOrder" keeps the
 * ModsConfig.xml order (and only reverses it), everything else sorts by text
 * with mods that have no value always last.
 */
export function sortModsByKey(
  mods: DownloadedMod[],
  key: InstalledSortKey,
  ascending: boolean
): DownloadedMod[] {
  if (key === 'loadOrder') {
    const copy = [...mods];
    return ascending ? copy : copy.reverse();
  }

  return [...mods].sort((a, b) => {
    const aValue = sortValueOf(a, key);
    const bValue = sortValueOf(b, key);
    if (!aValue && !bValue) return 0;
    if (!aValue) return 1;
    if (!bValue) return -1;
    const comparison = collator.compare(aValue, bValue);
    return ascending ? comparison : -comparison;
  });
}

/**
 * Orders the Installed Mods list the way ModsConfig.xml loads mods: active mods
 * in load-order position first, then everything else alphabetically by name.
 */
/** 1-based load-order positions keyed by lowercase package id. */
export function loadOrderRanks(activeOrder: string[]): Map<string, number> {
  const ranks = new Map<string, number>();
  activeOrder.forEach((id, index) => {
    const key = id.trim().toLowerCase();
    if (key && !ranks.has(key)) ranks.set(key, index + 1);
  });
  return ranks;
}

export function sortModsForDisplay(
  mods: DownloadedMod[],
  activeOrder: string[]
): DownloadedMod[] {
  const rank = loadOrderRanks(activeOrder);
  const rankOf = (mod: DownloadedMod) =>
    rank.get(mod.packageId.trim().toLowerCase());

  return [...mods].sort((a, b) => {
    const rankA = rankOf(a);
    const rankB = rankOf(b);
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}
