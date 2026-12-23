import fs from 'node:fs';
import path from 'node:path';

/**
 * Translates a saved Windows path into the matching Linux path.
 *
 * A user who moves from Windows can copy their RIMU folders over:
 *   %APPDATA%\RIMU                          -> ~/.config/RIMU
 *   Documents\RIMU                          -> ~/Documents/RIMU
 *   AppData\LocalLow\Ludeon Studios\...     -> ~/.config/unity3d/Ludeon Studios/...
 *   ...\steamapps\common\RimWorld           -> the Steam library found on this PC
 *
 * config.json and instances.json still hold the old `C:\...` paths after that
 * copy, so this module maps them to the folders that exist here. Only paths
 * with an obvious meaning are mapped; anything else is left alone.
 */

export interface LinuxPathContext {
  home: string;
  /** `~/Documents` on this machine (it can be localized). */
  documentsDir?: string;
  /** RIMU's own settings folder on this machine. */
  userDataDir?: string;
  /** The RimWorld install found on this machine, when there is one. */
  gameFolder?: string;
  /** RimWorld's own data folder on this machine (Config, Saves, ModsConfig.xml). */
  saveDataDir?: string;
  /** RIMU's instances folder on this machine (`~/Documents/RIMU/Instances`). */
  instancesFolder?: string;
}

const RIMU_SAVE_DATA_DIR = 'rimworld by ludeon studios';

/** True for `C:\...`, `C:/...` and UNC paths such as `\\server\share`. */
export function isWindowsStylePath(value: string | undefined | null): boolean {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return false;
  return /^[A-Za-z]:([\\/]|$)/.test(trimmed) || /^\\\\[^\\]+\\/.test(trimmed);
}

function joinFrom(base: string, segments: string[]): string {
  // These results are Linux paths, whatever machine runs the code.
  return segments.length > 0 ? path.posix.join(base, ...segments) : base;
}

function lowerSegments(segments: string[]): string[] {
  return segments.map((segment) => segment.trim().toLowerCase());
}

function startsWith(lower: string[], expected: string[]): boolean {
  if (lower.length < expected.length) return false;
  return expected.every((segment, index) => lower[index] === segment);
}

/**
 * Maps one saved Windows path to Linux. Returns null when the path is not a
 * Windows path or has no known Linux equivalent.
 */
export function remapWindowsPathToLinux(
  raw: string | undefined | null,
  ctx: LinuxPathContext
): string | null {
  if (!isWindowsStylePath(raw)) return null;
  const trimmed = raw!.trim();

  // Drop the drive or the UNC share root, then work on plain segments.
  const body = trimmed.replace(/^[A-Za-z]:/, '').replace(/^\\\\[^\\]+\\[^\\]+/, '');
  const parts = body.split(/[\\/]+/).filter(Boolean);
  if (parts.length === 0) return null;
  const lower = lowerSegments(parts);
  const documentsDir = ctx.documentsDir ?? path.posix.join(ctx.home, 'Documents');

  // C:\Users\<name>\...
  if (lower[0] === 'users' && parts.length >= 3) {
    const rest = parts.slice(2);
    const restLower = lower.slice(2);

    // AppData\LocalLow\Ludeon Studios\RimWorld by Ludeon Studios\...
    if (startsWith(restLower, ['appdata', 'locallow', 'ludeon studios', RIMU_SAVE_DATA_DIR])) {
      if (restLower.length === 4) return ctx.saveDataDir ?? null;
      if (!ctx.saveDataDir) return null;
      return joinFrom(ctx.saveDataDir, rest.slice(4));
    }

    // AppData\Roaming\RIMU\... and the old folder name.
    if (startsWith(restLower, ['appdata', 'roaming']) && restLower.length >= 3) {
      const appFolder = restLower[2];
      if (appFolder === 'rimu' || appFolder === 'rimworld-mod-updater') {
        if (!ctx.userDataDir) return null;
        return joinFrom(ctx.userDataDir, rest.slice(3));
      }
    }

    // Documents\RIMU\... and the old folder name.
    if (startsWith(restLower, ['documents'])) {
      const inner = rest.slice(1);
      const innerLower = lower.slice(3);
      if (innerLower[0] === 'rimworld mod updater') {
        return joinFrom(documentsDir, ['RIMU', ...inner.slice(1)]);
      }
      return joinFrom(documentsDir, inner);
    }

    // GOG games kept under the user folder.
    if (restLower[0] === 'gog games') {
      return joinFrom(ctx.home, rest);
    }

    // Anything else inside the Windows user folder lives at the same place
    // under the Linux home folder.
    return joinFrom(ctx.home, rest);
  }

  // ...\steamapps\common\RimWorld\...
  const steamapps = lower.indexOf('steamapps');
  if (
    steamapps >= 0 &&
    lower[steamapps + 1] === 'common' &&
    lower[steamapps + 2] === 'rimworld'
  ) {
    if (!ctx.gameFolder) return null;
    return joinFrom(ctx.gameFolder, parts.slice(steamapps + 3));
  }

  // GOG's default folder on a Windows drive: C:\GOG Games\RimWorld\...
  if (lower[0] === 'gog games' && lower[1] === 'rimworld') {
    if (!ctx.gameFolder) return null;
    return joinFrom(ctx.gameFolder, parts.slice(2));
  }

  // An RIMU instance kept on another Windows drive:
  // D:\RIMU\Instances\Pack\Mods -> <instancesFolder>/Pack/Mods
  const instancesIndex = lower.indexOf('instances');
  if (instancesIndex >= 0 && ctx.instancesFolder) {
    return joinFrom(ctx.instancesFolder, parts.slice(instancesIndex + 1));
  }

  return null;
}

/**
 * RimWorld's own data folder for a platform. This is where the game keeps
 * Config (ModsConfig.xml), Saves and Prefs.xml.
 */
export function rimWorldDataDirForPlatform(
  home: string,
  platform: NodeJS.Platform
): string {
  if (platform === 'win32') {
    return path.win32.join(
      home,
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios'
    );
  }
  if (platform === 'darwin') {
    return path.posix.join(home, 'Library', 'Application Support', 'RimWorld');
  }
  return path.posix.join(
    home,
    '.config',
    'unity3d',
    'Ludeon Studios',
    'RimWorld by Ludeon Studios'
  );
}

/** The saved settings paths that can carry a Windows path after a copy. */
export interface SavedPathFields {
  modsFolderPath: string;
  modsConfigPath: string;
  rimWorldExePath: string;
  steamCmdPath: string;
  instancesFolder: string;
}

function fallbackForField(field: keyof SavedPathFields, defaults: SavedPathFields): string {
  if (field === 'modsConfigPath' || field === 'steamCmdPath') return '';
  return defaults[field];
}

/**
 * Replaces every Windows-style path with a path for this platform.
 *
 * A Windows path that has a matching folder here is mapped. One that has none
 * (for example an old game folder on `C:\Games\...`) is replaced by the
 * platform default, never kept: a Linux build must not show or save `C:\...`
 * paths. On Windows every value is returned unchanged.
 */
export function sanitizeWindowsPathFields<T extends SavedPathFields>(
  fields: T,
  ctx: LinuxPathContext,
  defaults: SavedPathFields,
  platform: NodeJS.Platform = process.platform
): { fields: T; changed: number } {
  if (platform === 'win32') return { fields, changed: 0 };

  const next: SavedPathFields = { ...fields };
  let changed = 0;
  const apply = (field: keyof SavedPathFields) => {
    const value = next[field];
    if (!isWindowsStylePath(value)) return;
    // A Windows steamcmd.exe cannot run here: clear it so RIMU finds or
    // fetches the Linux steamcmd.sh.
    const mapped =
      field === 'steamCmdPath'
        ? null
        : field === 'rimWorldExePath'
          ? mapWindowsGameExeToLinux(value, ctx)
          : remapWindowsPathToLinux(value, ctx);
    next[field] = mapped ?? fallbackForField(field, defaults);
    changed += 1;
  };
  (['instancesFolder', 'modsFolderPath', 'modsConfigPath', 'rimWorldExePath', 'steamCmdPath'] as const).forEach(
    apply
  );

  return { fields: { ...fields, ...next }, changed };
}

/**
 * Maps a `RimWorldWin64.exe` style executable path to the game executable of
 * this machine. Kept separate from the folder rules because the file name
 * differs on Linux (`RimWorldLinux`).
 */
export function mapWindowsGameExeToLinux(
  raw: string | undefined | null,
  ctx: LinuxPathContext
): string | null {
  if (!isWindowsStylePath(raw)) return null;
  if (!ctx.gameFolder) return null;
  const mapped = remapWindowsPathToLinux(raw, ctx);
  if (!mapped) return null;
  if (path.posix.dirname(mapped).toLowerCase() === ctx.gameFolder.toLowerCase()) {
    // A native Linux install has RimWorldLinux; a Proton/Wine install has the
    // Windows .exe. Pick the one that exists in the game folder.
    const candidates = [
      'RimWorldLinux',
      'RimWorld.exe',
      'RimWorldWin64.exe',
      'RimWorldWin.exe',
    ];
    for (const name of candidates) {
      const candidate = path.posix.join(ctx.gameFolder, name);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // try the next name
      }
    }
    return path.posix.join(ctx.gameFolder, 'RimWorldLinux');
  }
  return mapped;
}
