import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export function isConfinedChild(baseDir: string, childName: string): string | null {
  if (!childName || childName.includes('/') || childName.includes('\\')) {
    return null;
  }
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, childName);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Steam Workshop mods ship `About/PublishedFileId.txt` (some also put it at the
 * mod root). Reading it lets us match installed mods to Workshop IDs instead of
 * guessing from folder names.
 */
export async function readPublishedFileId(
  modDir: string
): Promise<string | undefined> {
  const candidates = [
    path.join(modDir, 'About', 'PublishedFileId.txt'),
    path.join(modDir, 'PublishedFileId.txt'),
  ];
  for (const candidate of candidates) {
    try {
      const raw = (await fsp.readFile(candidate, 'utf-8')).trim();
      if (/^\d{5,12}$/.test(raw)) {
        return raw;
      }
    } catch {
      // try the next location
    }
  }
  return undefined;
}

/**
 * Finds a Workshop mod that is already present in a mods folder.
 *
 * Matches the numeric Workshop-ID folder used by our own downloads, and
 * `About/PublishedFileId.txt` for copies Steam installed under real names like
 * `Harmony`. Used to skip re-downloading dependencies that already exist.
 */
export async function findInstalledWorkshopMod(
  modsFolderPath: string,
  workshopId: string
): Promise<{ folder: string; modDir: string } | null> {
  const cleanId = workshopId.trim();
  if (!/^\d{5,12}$/.test(cleanId)) return null;

  const direct = isConfinedChild(modsFolderPath, cleanId);
  if (direct && fs.existsSync(path.join(direct, 'About', 'About.xml'))) {
    return { folder: cleanId, modDir: direct };
  }

  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(modsFolderPath, { withFileTypes: true });
  } catch {
    return null;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const modDir = path.join(modsFolderPath, entry.name);
    if (!fs.existsSync(path.join(modDir, 'About', 'About.xml'))) continue;
    if ((await readPublishedFileId(modDir)) === cleanId) {
      return { folder: entry.name, modDir };
    }
  }

  return null;
}

/** Display name from About/About.xml, for log/queue labels. */
export async function readModDisplayName(
  modDir: string,
  fallback: string
): Promise<string> {
  try {
    const xml = await fsp.readFile(path.join(modDir, 'About', 'About.xml'), 'utf-8');
    const match = xml.match(/<name>([\s\S]*?)<\/name>/i);
    if (!match) return fallback;
    const name = match[1]
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim();
    return name || fallback;
  } catch {
    return fallback;
  }
}
