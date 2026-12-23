import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Whether RimWorld is open right now.
 *
 * Auto-update uses this to stay away while the game runs: swapping mod files
 * under a colony that is already loading them helps nobody. The check is
 * best-effort. If the process list cannot be read, the answer is "not
 * running", because refusing every update on a locked-down machine would be
 * worse than the rare mid-session update.
 */

export const RIMWORLD_PROCESS_NAMES = [
  'RimWorld.exe',
  'RimWorldWin64.exe',
  'RimWorldWin.exe',
  'RimWorldLinux',
];

/** Does one `tasklist /FO CSV /NH` line describe a running RimWorld? */
export function isRimWorldTaskLine(line: string): boolean {
  const trimmed = (line ?? '').trim();
  if (!trimmed) return false;
  const first = trimmed.split(',')[0]?.replace(/^"|"$/g, '').trim().toLowerCase() ?? '';
  return RIMWORLD_PROCESS_NAMES.some((name) => name.toLowerCase() === first);
}

export async function isRimWorldRunning(
  platform: NodeJS.Platform = process.platform
): Promise<boolean> {
  try {
    if (platform === 'win32') {
      const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], {
        windowsHide: true,
        timeout: 4000,
        maxBuffer: 8 * 1024 * 1024,
      });
      return stdout.split(/\r?\n/).some(isRimWorldTaskLine);
    }

    const { stdout } = await execFileAsync('pgrep', ['-fa', 'RimWorld'], {
      timeout: 4000,
    });
    return stdout
      .split(/\r?\n/)
      .some((line) => /rimworld(linux|win64|win)?(\.exe)?\b/i.test(line));
  } catch {
    return false;
  }
}
