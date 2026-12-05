import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { copyMissingDirectoryContents } from './dirCopy';

/**
 * Seed data for a new instance.
 *
 * A fresh instance gets its own `SaveData` folder and RimWorld reads it through
 * `-savedatafolder`, so anything missing there falls back to the game's
 * defaults. Audio volume, language, UI scale and keybindings live in
 * `Config/Prefs.xml` (and `Config/KeyPrefs.xml`), and custom scenarios live in
 * `Scenarios/`, so both are carried over from the user's current game data.
 *
 * Sources are tried in order and each file is taken from the first one that has
 * it, so an instance whose own `SaveData` is still empty falls through to the
 * game's folder instead of copying nothing. Only files that are missing are
 * copied: an instance that already has its own settings is never overwritten,
 * which makes this safe as a startup repair.
 */

/** Settings files a new instance inherits from the user's current game data. */
export const SEEDED_CONFIG_FILES = ['Prefs.xml', 'KeyPrefs.xml'];

/**
 * The usable source folders, resolved and de-duplicated, in preference order.
 * `skipDir` is dropped so an instance is never used as its own source.
 */
export function normalizeSeedSources(
  candidates: Array<string | undefined | null>,
  skipDir = ''
): string[] {
  const skip = skipDir ? path.resolve(skipDir).toLowerCase() : '';
  const seen = new Set<string>();
  const sources: string[] = [];
  for (const candidate of candidates) {
    const dir = candidate?.trim();
    if (!dir) continue;
    let resolved: string;
    try {
      resolved = path.resolve(dir);
      if (!fs.statSync(resolved).isDirectory()) continue;
    } catch {
      // Unreachable (unplugged drive, locked profile); try the next one.
      continue;
    }
    const key = resolved.toLowerCase();
    if (key === skip || seen.has(key)) continue;
    seen.add(key);
    sources.push(resolved);
  }
  return sources;
}

export interface SeedInstanceResult {
  configFiles: number;
  scenarios: number;
}

/**
 * RimWorld rewrites `Prefs.xml` while it runs, so a copy taken mid-write can be
 * a truncated fragment. A fragment would look like a real settings file to the
 * new instance and would never be repaired afterwards, so anything that does
 * not look like a finished XML document is skipped instead.
 */
function looksComplete(raw: string): boolean {
  const trimmed = raw.trimEnd();
  return trimmed.length > 0 && trimmed.endsWith('>');
}

export async function seedInstanceSaveData(params: {
  /** Save-data folders to copy from, most preferred first. */
  sourceSaveDataDirs: string[];
  configDir: string;
  scenariosDir: string;
}): Promise<SeedInstanceResult> {
  const result: SeedInstanceResult = { configFiles: 0, scenarios: 0 };

  for (const name of SEEDED_CONFIG_FILES) {
    const dest = path.join(params.configDir, name);
    if (fs.existsSync(dest)) continue;
    for (const sourceDir of params.sourceSaveDataDirs) {
      const src = path.join(sourceDir, 'Config', name);
      try {
        if (!fs.statSync(src).isFile()) continue;
        const contents = await fsp.readFile(src, 'utf-8');
        if (!looksComplete(contents)) continue;
        await fsp.mkdir(path.dirname(dest), { recursive: true });
        await fsp.writeFile(dest, contents, 'utf-8');
        result.configFiles += 1;
        break;
      } catch {
        // A locked or unreadable file is skipped; the next source still counts.
      }
    }
  }

  for (const sourceDir of params.sourceSaveDataDirs) {
    const scenarios = path.join(sourceDir, 'Scenarios');
    if (!fs.existsSync(scenarios)) continue;
    const copied = await copyMissingDirectoryContents(
      scenarios,
      params.scenariosDir
    ).catch(() => 0);
    if (copied > 0) {
      result.scenarios = copied;
      break;
    }
  }

  return result;
}
