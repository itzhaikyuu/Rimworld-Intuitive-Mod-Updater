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

const EXE_NAMES_LOWER = new Set(
  RIMWORLD_EXE_NAMES.map((name) => name.toLowerCase())
);

export function isRimWorldExeName(name: string): boolean {
  return EXE_NAMES_LOWER.has(name.trim().toLowerCase());
}

/** The executable inside a game folder, or '' when neither name is there. */
export function findRimWorldExe(dir: string): string {
  if (!dir) return '';
  return (
    RIMWORLD_EXE_NAMES.map((name) => path.join(dir, name)).find((candidate) => {
      try {
        return fs.statSync(candidate).isFile();
      } catch {
        return false;
      }
    }) ?? ''
  );
}
