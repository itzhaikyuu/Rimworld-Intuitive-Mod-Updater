import fs from 'node:fs';
import path from 'node:path';

/**
 * RimWorld's executable was renamed more than once: old 32-bit builds ship
 * `RimWorldWin.exe`, 1.6 ships `RimWorldWin64.exe`, 1.7 ships `RimWorld.exe`.
 * All three are accepted everywhere so any install is detected the same way.
 */
export const RIMWORLD_EXE_NAMES = [
  'RimWorld.exe',
  'RimWorldWin64.exe',
  'RimWorldWin.exe',
];

/** The native Linux build ships a single launcher named `RimWorldLinux`. */
export const RIMWORLD_LINUX_EXE_NAMES = [
  'RimWorldLinux',
  'RimWorldLinux.x86_64',
];

const EXE_NAMES_LOWER = new Set(
  RIMWORLD_EXE_NAMES.map((name) => name.toLowerCase())
);

export function isRimWorldExeName(name: string): boolean {
  return EXE_NAMES_LOWER.has(name.trim().toLowerCase());
}

/** True for the native Linux launcher name. */
export function isRimWorldLinuxExeName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return RIMWORLD_LINUX_EXE_NAMES.some((entry) => entry.toLowerCase() === lower);
}

/**
 * The executable inside a game folder, or '' when none is there.
 *
 * On Linux and macOS the native launcher counts as well, so choosing the game
 * folder works the same on every platform. Pass a platform to keep a test
 * independent of the machine it runs on.
 */
export function findRimWorldExe(
  dir: string,
  platform: NodeJS.Platform = process.platform
): string {
  if (!dir) return '';
  const names =
    platform === 'win32'
      ? RIMWORLD_EXE_NAMES
      : [...RIMWORLD_EXE_NAMES, ...RIMWORLD_LINUX_EXE_NAMES];
  return (
    names.map((name) => path.join(dir, name)).find((candidate) => {
      try {
        return fs.statSync(candidate).isFile();
      } catch {
        return false;
      }
    }) ?? ''
  );
}
