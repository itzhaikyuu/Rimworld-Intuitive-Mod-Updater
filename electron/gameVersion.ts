import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getRimWorldGameCandidates } from './steamPaths';
import { getActiveGameDataDir } from './linuxRuntime';

/**
 * The installed RimWorld version when it can be read without Electron.
 *
 * RIMU writes `<version>` into ModsConfig.xml. When that version is missing or
 * wrong, a newer game (1.7 and later) treats the mod list as stale and resets
 * it. This reads the real version from the game's own files, never a guessed
 * constant, so the value RIMU writes matches the game that will read it.
 */

function defaultRimWorldSaveDataDir(): string {
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(
      process.env.USERPROFILE || home,
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios'
    );
  }
  if (process.platform === 'darwin') {
    return path.join(
      home,
      'Library',
      'Application Support',
      'RimWorld'
    );
  }
  // Follows Proton/Wine: the Windows game keeps Config in its prefix.
  return getActiveGameDataDir('linux', home);
}

/** `<version>1.7.2610 rev1</version>` from the game's own ModsConfig.xml. */
export function rimWorldConfigVersion(): string {
  const candidates = [
    path.join(
      defaultRimWorldSaveDataDir(),
      'Config',
      'ModsConfig.xml'
    ),
  ];
  for (const candidate of candidates) {
    try {
      const xml = fs.readFileSync(candidate, 'utf-8');
      const match = xml.match(/<version>([\s\S]*?)<\/version>/i);
      const version = match?.[1]?.trim() ?? '';
      if (version) return version;
    } catch {
      // try the next source
    }
  }
  return '';
}

let cached: string | null = null;

/**
 * The version in the game's `Version.txt`, else the one already recorded in
 * its ModsConfig.xml. Empty when neither can be read.
 */
export function detectInstalledGameVersionSync(): string {
  if (cached !== null) return cached;
  for (const folder of getRimWorldGameCandidates()) {
    try {
      const versionFile = path.join(folder, 'Version.txt');
      if (!fs.existsSync(versionFile)) continue;
      const raw = fs.readFileSync(versionFile, 'utf-8').trim();
      const first = raw.split(/\r?\n/)[0]?.trim() ?? '';
      if (first) {
        cached = first;
        return cached;
      }
    } catch {
      // try the next candidate
    }
  }
  cached = rimWorldConfigVersion();
  return cached;
}

/** Test hook: forget the cached version. */
export function resetInstalledGameVersionCache(): void {
  cached = null;
}
