import path from 'node:path';
import type { GameInstance } from '../src/types/mods';

/** Case-insensitive "is this path inside that folder" check. */
export function isInsideFolder(target: string, folder: string): boolean {
  if (!target || !folder) return false;
  const norm = (value: string) =>
    path.resolve(value).replace(/[\/]+$/, '').toLowerCase();
  const child = norm(target);
  const parent = norm(folder);
  return child === parent || child.startsWith(parent + path.sep);
}

function adoptedRimSortId(modsFolderPath: string): string {
  return `rimsort-${Buffer.from(modsFolderPath.toLowerCase())
    .toString('base64url')
    .slice(0, 40)}`;
}

export interface RimSortInstanceView {
  name: string;
  localFolder: string;
  configFolder?: string;
}

/**
 * True when an instance keeps its own files inside this manager's folder.
 *
 * An isolated instance keeps its Mods folder there. A shared instance points
 * its Mods folder at one installed library, so its own folder is found from
 * ModsConfig.xml, which always sits in <instancesFolder>/<name>/SaveData/Config.
 * Without this check a shared instance loaded from disk never reaches the list.
 */
function livesInFolder(instance: GameInstance, folder: string): boolean {
  if (isInsideFolder(instance.modsFolderPath, folder)) return true;
  return Boolean(
    instance.modsConfigPath && isInsideFolder(instance.modsConfigPath, folder)
  );
}

/**
 * The instances a given manager tab should list, without touching disk.
 *
 * RimSort owns its own entries, so they are adopted as-is. Everything else
 * stays with the manager whose folder it lives in, so the RIMU tab never shows
 * RimSort's instances and vice versa.
 */
export function pickBackendInstances(params: {
  own: GameInstance[];
  folder: string;
  backend: 'standalone' | 'rimsort' | 'rimpy';
  rimSortEntries?: RimSortInstanceView[];
  now?: string;
}): GameInstance[] {
  const { own, folder, backend, rimSortEntries = [] } = params;
  const inFolder = own.filter((instance) => livesInFolder(instance, folder));
  if (backend !== 'rimsort') return inFolder;

  const seen = new Set(own.map((instance) => instance.modsFolderPath.toLowerCase()));
  const adopted: GameInstance[] = [];
  for (const entry of rimSortEntries) {
    if (!entry.localFolder) continue;
    if (seen.has(entry.localFolder.toLowerCase())) continue;
    seen.add(entry.localFolder.toLowerCase());
    const configDir =
      entry.configFolder ||
      path.join(path.dirname(entry.localFolder), 'SaveData', 'Config');
    const now = params.now ?? new Date().toISOString();
    adopted.push({
      id: adoptedRimSortId(entry.localFolder),
      name: entry.name,
      modsFolderPath: entry.localFolder,
      modsConfigPath: path.join(configDir, 'ModsConfig.xml'),
      description: 'Managed by RimSort',
      createdAt: now,
      updatedAt: now,
    });
  }
  return [...inFolder, ...adopted];
}

