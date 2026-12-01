import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parseAboutXml } from './aboutParse';
import { getRimSortDataDir } from './rimsort';

/** Game packages in the order RimWorld loads them. */
export const GAME_PACKAGE_ORDER = [
  'ludeon.rimworld',
  'ludeon.rimworld.royalty',
  'ludeon.rimworld.ideology',
  'ludeon.rimworld.biotech',
  'ludeon.rimworld.anomaly',
  'ludeon.rimworld.odyssey',
];

export interface DetectedGamePackage {
  folder: string;
  packageId: string;
  name: string;
  version: string;
  supportedVersions: string[];
  author: string;
  isCore: boolean;
}

function rimSortGameFolders(): string[] {
  try {
    const settings = JSON.parse(
      fs.readFileSync(path.join(getRimSortDataDir(), 'settings.json'), 'utf-8')
    ) as { instances?: Record<string, { game_folder?: unknown }> };
    const instances = settings?.instances;
    if (!instances || typeof instances !== 'object') return [];
    return Object.values(instances)
      .map((instance) =>
        typeof instance?.game_folder === 'string' ? instance.game_folder : ''
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

function isGameFolder(candidate: string): boolean {
  return (
    Boolean(candidate) &&
    fs.existsSync(path.join(candidate, 'Data', 'Core', 'About', 'About.xml'))
  );
}

/**
 * Finds the RimWorld install. The configured executable wins; the Mods folder
 * and RimSort's per-instance game folders are fallbacks.
 */
export function findRimWorldGameFolder(
  configuredExePath?: string,
  fallbackModsFolderPath?: string
): string | null {
  const candidates: string[] = [];
  const exe = configuredExePath?.trim();
  if (exe) candidates.push(path.dirname(exe));
  const modsFolder = fallbackModsFolderPath?.trim();
  if (modsFolder) candidates.push(path.dirname(modsFolder));
  candidates.push(...rimSortGameFolders());

  for (const candidate of candidates) {
    if (!candidate) continue;
    const resolved = path.resolve(candidate);
    if (isGameFolder(resolved)) return resolved;
  }
  return null;
}

/** Reads Core and the installed DLCs from `<game>/Data/<Package>/About`. */
export async function detectGamePackages(
  gameFolder: string | null
): Promise<DetectedGamePackage[]> {
  if (!gameFolder) return [];
  const dataDir = path.join(gameFolder, 'Data');
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(dataDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const found: DetectedGamePackage[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const aboutPath = path.join(dataDir, entry.name, 'About', 'About.xml');
    if (!fs.existsSync(aboutPath)) continue;
    try {
      const xml = await fsp.readFile(aboutPath, 'utf-8');
      const parsed = parseAboutXml(xml, entry.name);
      const packageId = parsed.packageId.trim().toLowerCase();
      const order = GAME_PACKAGE_ORDER.indexOf(packageId);
      if (order < 0) continue;
      found.push({
        folder: `Data/${entry.name}`,
        packageId,
        name: parsed.name,
        version: parsed.version,
        supportedVersions: parsed.supportedVersions,
        author: parsed.author,
        isCore: order === 0,
      });
    } catch {
      // Skip a package whose About.xml cannot be read.
    }
  }

  return found.sort(
    (a, b) =>
      GAME_PACKAGE_ORDER.indexOf(a.packageId) -
      GAME_PACKAGE_ORDER.indexOf(b.packageId)
  );
}
