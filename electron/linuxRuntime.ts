import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSteamLibraryFolders } from './steamPaths';

/**
 * How RIMU runs a game on Linux.
 *
 * `native` is the default: the Linux build of RimWorld starts directly.
 * `proton` and `wine` support the Windows build of the game: RIMU finds the
 * Windows executable, reads the game's Config and Saves folders inside the
 * prefix, and starts the game through Proton or Wine.
 */
export type LinuxGameRuntime = 'native' | 'proton' | 'wine';

export interface LinuxRuntimeConfig {
  linuxRuntime?: LinuxGameRuntime;
  /** Proton prefix folder (`.../compatdata/294100/pfx`); blank = auto-detect. */
  linuxProtonPrefix?: string;
  /** Wine prefix folder; blank = `~/.wine`. */
  linuxWinePrefix?: string;
  /** Proton or Wine program; blank = find Proton in Steam or use `wine`. */
  linuxRuntimeCommand?: string;
}

export const RIMWORLD_STEAM_APP_ID = '294100';

/** RimWorld's data folder name under LocalLow on Windows (and in prefixes). */
const RIMWORLD_LOCALLOW = ['Ludeon Studios', 'RimWorld by Ludeon Studios'];

/** Path rules for the platform a path belongs to, not the host running the code. */
function pathFor(target: string): typeof path.posix {
  return /^[A-Za-z]:([\\/]|$)/.test(target) || target.startsWith('\\\\')
    ? path.win32
    : path.posix;
}

export function normalizeLinuxRuntime(value: unknown): LinuxGameRuntime {
  return value === 'proton' || value === 'wine' ? value : 'native';
}

/** True when the Windows build of the game runs through Proton or Wine. */
export function usesWindowsGameRuntime(cfg: LinuxRuntimeConfig, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'linux' && normalizeLinuxRuntime(cfg.linuxRuntime) !== 'native';
}

/**
 * Why a launch cannot work: a Windows .exe started directly on Linux fails with
 * EACCES. Returns the message to show, or null when the launch can go ahead.
 */
export function nativeRuntimeExeError(
  cfg: LinuxRuntimeConfig,
  exePath: string,
  platform: NodeJS.Platform = process.platform
): string | null {
  if (platform !== 'linux') return null;
  if (normalizeLinuxRuntime(cfg.linuxRuntime) !== 'native') return null;
  if (!/\.exe$/i.test(exePath.trim())) return null;
  return 'This is the Windows version of RimWorld (.exe). On Linux it needs Proton or Wine. Open Settings, then Paths, then Linux game runtime, and choose Proton or Wine.';
}

/** The native Linux game data folder (`~/.config/unity3d/...`). */
export function nativeLinuxGameDataDir(home: string = os.homedir()): string {
  return path.posix.join(home, '.config', 'unity3d', ...RIMWORLD_LOCALLOW);
}

/** Candidate Proton prefix paths in Steam libraries, in library order. */
export function protonPrefixCandidates(libraries: string[]): string[] {
  return libraries.map((library) =>
    pathFor(library).join(library, 'steamapps', 'compatdata', RIMWORLD_STEAM_APP_ID, 'pfx')
  );
}

/** The first Proton prefix in the Steam libraries that Steam has created. */
export function detectProtonPrefix(libraries: string[]): string {
  for (const candidate of protonPrefixCandidates(libraries)) {
    try {
      if (fs.statSync(pathFor(candidate).join(candidate, 'drive_c')).isDirectory()) {
        return candidate;
      }
    } catch {
      // try the next library
    }
  }
  return '';
}

/** The Proton prefix RIMU uses: the saved one, a detected one, or the default path. */
export function resolveProtonPrefix(
  configured: string | undefined,
  libraries: string[],
  home: string = os.homedir()
): string {
  const trimmed = (configured ?? '').trim();
  if (trimmed) return trimmed;
  const detected = detectProtonPrefix(libraries);
  if (detected) return detected;
  const firstLibrary = libraries[0] || pathFor(home).join(home, '.local', 'share', 'Steam');
  return pathFor(firstLibrary).join(
    firstLibrary,
    'steamapps',
    'compatdata',
    RIMWORLD_STEAM_APP_ID,
    'pfx'
  );
}

export function resolveWinePrefix(
  configured: string | undefined,
  home: string = os.homedir()
): string {
  const trimmed = (configured ?? '').trim();
  return trimmed || pathFor(home).join(home, '.wine');
}

/**
 * RimWorld's data folder (Config, Saves, Logs) inside a Wine/Proton prefix.
 *
 * Looks for the existing folder under `drive_c/users` first, because Proton
 * names the user `steamuser` while Wine uses the Linux user name. Falls back
 * to `fallbackUser` when the game has not created the folder yet.
 */
export function windowsRimWorldDataDirInPrefix(
  prefix: string,
  fallbackUser: string
): string {
  const api = pathFor(prefix);
  const usersDir = api.join(prefix, 'drive_c', 'users');
  const candidates: string[] = [];
  try {
    for (const entry of fs.readdirSync(usersDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      candidates.push(entry.name);
    }
  } catch {
    // Prefix does not exist yet.
  }
  const dataDirFor = (user: string) =>
    api.join(usersDir, user, 'AppData', 'LocalLow', ...RIMWORLD_LOCALLOW);
  // Prefer the existing folder, with Proton's usual user first.
  candidates.sort((a, b) => {
    const rank = (name: string) => (name === 'steamuser' ? 0 : name === fallbackUser ? 1 : 2);
    return rank(a) - rank(b);
  });
  for (const user of candidates) {
    const candidate = dataDirFor(user);
    try {
      if (fs.statSync(candidate).isDirectory()) return candidate;
    } catch {
      // try the next user
    }
  }
  return dataDirFor(candidates[0] ?? fallbackUser ?? 'steamuser');
}

export interface GameDataDirOptions {
  platform?: NodeJS.Platform;
  home?: string;
  libraries?: string[];
}

/** The folder RimWorld keeps Config, Saves and Logs in on this platform. */
export function gameDataDirForConfig(
  cfg: LinuxRuntimeConfig,
  options: GameDataDirOptions = {}
): string {
  const platform = options.platform ?? process.platform;
  const home = options.home ?? os.homedir();
  if (platform === 'win32') {
    return path.win32.join(home, 'AppData', 'LocalLow', ...RIMWORLD_LOCALLOW);
  }
  if (platform === 'darwin') {
    return path.posix.join(home, 'Library', 'Application Support', 'RimWorld');
  }
  const runtime = normalizeLinuxRuntime(cfg.linuxRuntime);
  if (runtime === 'native') return nativeLinuxGameDataDir(home);
  const libraries =
    options.libraries ?? getSteamLibraryFolders('linux', process.env, home);
  if (runtime === 'proton') {
    const prefix = resolveProtonPrefix(cfg.linuxProtonPrefix, libraries, home);
    return windowsRimWorldDataDirInPrefix(prefix, 'steamuser');
  }
  const prefix = resolveWinePrefix(cfg.linuxWinePrefix, home);
  return windowsRimWorldDataDirInPrefix(prefix, pathFor(home).basename(home) || 'steamuser');
}

/** Turns a Linux path into the Windows path Wine/Proton sees through Z:. */
export function toWindowsPath(linuxPath: string): string {
  const trimmed = linuxPath.trim();
  if (!path.posix.isAbsolute(trimmed)) return trimmed;
  return `Z:${trimmed.replace(/\//g, '\\')}`;
}

/** The Steam root that holds a Proton prefix (`<root>/steamapps/compatdata/...`). */
export function steamRootFromPrefix(prefix: string): string {
  const api = pathFor(prefix);
  let current = api.resolve(prefix);
  while (true) {
    if (api.basename(current).toLowerCase() === 'steamapps') {
      return api.dirname(current);
    }
    const parent = api.dirname(current);
    if (parent === current) return '';
    current = parent;
  }
}

/** A Proton program inside the Steam libraries, when one is installed. */
export function findProtonCommand(libraries: string[]): string {
  const found: string[] = [];
  for (const library of libraries) {
    const api = pathFor(library);
    const commonDir = api.join(library, 'steamapps', 'common');
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(commonDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (!entry.name.toLowerCase().startsWith('proton')) continue;
      const proton = api.join(commonDir, entry.name, 'proton');
      try {
        if (fs.statSync(proton).isFile()) found.push(proton);
      } catch {
        // not a Proton folder
      }
    }
  }
  // Stable Proton builds first; Experimental is a last choice.
  found.sort((a, b) => {
    const experimental = (p: string) => {
      const api = pathFor(p);
      return api.basename(api.dirname(p)).toLowerCase().includes('experimental') ? 1 : 0;
    };
    return experimental(a) - experimental(b);
  });
  return found[0] ?? '';
}

export interface LinuxLaunchSpec {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export interface LinuxLaunchParams {
  cfg: LinuxRuntimeConfig;
  exePath: string;
  launchArgs: string[];
  libraries: string[];
  home?: string;
}

/**
 * Builds the program, arguments and environment to start the Windows game
 * through Wine or Proton. Throws a readable error when the runtime cannot be
 * found. Returns null for the native Linux runtime (start the exe directly).
 */
export function buildLinuxLaunchSpec(params: LinuxLaunchParams): LinuxLaunchSpec | null {
  const runtime = normalizeLinuxRuntime(params.cfg.linuxRuntime);
  if (runtime === 'native') return null;

  const exePath = params.exePath.trim();
  if (!exePath) throw new Error('Set the RimWorld executable path in Settings first.');
  if (!/\.exe$/i.test(exePath)) {
    throw new Error(
      'This executable is a Linux build. Set the Linux game runtime to Native Linux, or choose the game\'s Windows .exe in Settings.'
    );
  }

  const home = params.home ?? os.homedir();
  const commandOverride = (params.cfg.linuxRuntimeCommand ?? '').trim();
  // The Windows game reads Windows paths, so a Linux -savedatafolder path is
  // passed as its Z: drive path instead.
  const args = params.launchArgs.map((arg) =>
    arg.toLowerCase().startsWith('-savedatafolder=')
      ? `-savedatafolder=${toWindowsPath(arg.slice('-savedatafolder='.length))}`
      : arg
  );

  if (runtime === 'wine') {
    const prefix = resolveWinePrefix(params.cfg.linuxWinePrefix, home);
    return {
      command: commandOverride || 'wine',
      args: [exePath, ...args],
      env: { WINEPREFIX: prefix },
    };
  }

  const prefix = resolveProtonPrefix(params.cfg.linuxProtonPrefix, params.libraries, home);
  const proton = commandOverride || findProtonCommand(params.libraries);
  if (!proton) {
    throw new Error(
      'Proton was not found in your Steam libraries. Install Proton in Steam, or set the launcher command in Settings.'
    );
  }
  const steamRoot =
    steamRootFromPrefix(prefix) ||
    params.libraries[0] ||
    pathFor(home).join(home, '.local', 'share', 'Steam');
  return {
    command: proton,
    args: ['run', exePath, ...args],
    env: {
      STEAM_COMPAT_DATA_PATH: pathFor(prefix).dirname(prefix),
      STEAM_COMPAT_CLIENT_INSTALL_PATH: steamRoot,
    },
  };
}

/**
 * The runtime settings of the config last read or written. Sync helpers that
 * have no config argument (ModsConfig path, log path, save folder) read this,
 * so they follow the Proton/Wine prefix as soon as settings change.
 */
let activeConfig: LinuxRuntimeConfig = {};
let activeDirCache: { key: string; value: string } | null = null;

export function setActiveLinuxRuntimeConfig(cfg: LinuxRuntimeConfig): void {
  activeConfig = {
    linuxRuntime: normalizeLinuxRuntime(cfg.linuxRuntime),
    linuxProtonPrefix: (cfg.linuxProtonPrefix ?? '').trim(),
    linuxWinePrefix: (cfg.linuxWinePrefix ?? '').trim(),
    linuxRuntimeCommand: (cfg.linuxRuntimeCommand ?? '').trim(),
  };
  activeDirCache = null;
}

export function getActiveLinuxRuntimeConfig(): LinuxRuntimeConfig {
  return { ...activeConfig };
}

/** The active game data folder for this platform, following Proton/Wine. */
export function getActiveGameDataDir(
  platform: NodeJS.Platform = process.platform,
  home: string = os.homedir()
): string {
  const key = JSON.stringify([
    platform,
    home,
    activeConfig.linuxRuntime ?? 'native',
    activeConfig.linuxProtonPrefix ?? '',
    activeConfig.linuxWinePrefix ?? '',
  ]);
  if (activeDirCache && activeDirCache.key === key) return activeDirCache.value;
  const value = gameDataDirForConfig(activeConfig, { platform, home });
  activeDirCache = { key, value };
  return value;
}
