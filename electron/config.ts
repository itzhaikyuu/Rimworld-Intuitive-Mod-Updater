import { app } from 'electron';
import { findRimWorldExe } from './rimWorldExe';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  rimWorldDataDirForPlatform,
  sanitizeWindowsPathFields,
  type LinuxPathContext,
} from './windowsPaths';
import { mergeStoredConfig } from './configMerge';
import { DEFAULT_REGISTRY_REPO, normalizeRepoSlug } from './registryUrls';
import { getRimWorldGameCandidates } from './steamPaths';
import { getNonSteamRimWorldCandidates, isRimWorldInstall } from './gameInstallPaths';
import {
  gameDataDirForConfig,
  normalizeLinuxRuntime,
  setActiveLinuxRuntimeConfig,
  type LinuxGameRuntime,
} from './linuxRuntime';
import type { GameInstallDetection } from '../src/types/mods';

// The theme list lives in one place; this re-export keeps the main-process
// imports stable without keeping a second copy of the ids.
import type { ThemeId } from '../src/types/mods';
export type { ThemeId };

export type InstanceBackendMode = 'auto' | 'rimsort' | 'rimpy' | 'standalone';

export interface StoredAppConfig {
  modsFolderPath: string;
  modsConfigPath: string;
  rimWorldExePath: string;
  steamCmdPath: string;
  /**
   * Reuse one SteamCMD process for the session and keep its staging cache
   * between downloads instead of starting over for every item.
   *
   * Off by default: it changes how downloads are fetched, so it ships behind a
   * flag until it has been tried on a real queue.
   */
  steamCmdFastMode?: boolean;
  theme: ThemeId;
  githubToken: string;
  backupUpdatedMods: boolean;
  /** Backups kept per mod when old ones are cleaned; 0 keeps every one. */
  backupRetention?: number;
  autoDownloadDependencies: boolean;
  /** Check for mod updates at startup and queue them without asking. */
  autoUpdateMods: boolean;
  /** Minutes between automatic Workshop update checks; 0 turns them off. */
  modUpdateCheckMinutes: number;
  instanceMode: boolean;
  activeInstanceId: string;
  instancesFolder: string;
  instanceBackend: InstanceBackendMode;
  /**
   * Keep RimPy's config.ini pointing at the active instance, so it can still be
   * used as a sorter. RimPy owns no instances, so this is independent of
   * `instanceBackend`.
   */
  syncRimPyConfig?: boolean;
  autoProvisionInstances: boolean;
  hasCompletedSetup: boolean;
  showCollabProjects?: boolean;
  /** Set once the user has answered the one-time sorter import question. */
  sorterImportPromptSeen?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
  /** packageId (lowercase) -> version the user pinned; those mods skip updates. */
  modVersionLocks?: Record<string, string>;
  /** User accepted that one-line-behind mods may misbehave. */
  hideOlderVersionWarnings?: boolean;
  /** Hide the Installed Mods bar that reports errors from the last log. */
  hideLogErrorBanner?: boolean;
  /** GitHub `owner/repo` of the shared modpack list, empty when unset. */
  sharedPacksRepo?: string;
  /** Linux only: run the native game, or the Windows game via Proton/Wine. */
  linuxRuntime?: LinuxGameRuntime;
  /** Proton prefix folder; blank = auto-detect from the Steam libraries. */
  linuxProtonPrefix?: string;
  /** Wine prefix folder; blank = `~/.wine`. */
  linuxWinePrefix?: string;
  /** Proton/Wine program; blank = find Proton in Steam, or `wine`. */
  linuxRuntimeCommand?: string;
}

export interface PublicAppConfig {
  modsFolderPath: string;
  modsConfigPath: string;
  rimWorldExePath: string;
  steamCmdPath: string;
  theme: ThemeId;
  backupUpdatedMods: boolean;
  backupRetention: number;
  autoDownloadDependencies: boolean;
  autoUpdateMods: boolean;
  modUpdateCheckMinutes: number;
  hasGithubToken: boolean;
  githubTokenMasked: string;
  instanceMode: boolean;
  activeInstanceId: string;
  instancesFolder: string;
  instanceBackend: InstanceBackendMode;
  syncRimPyConfig: boolean;
  autoProvisionInstances: boolean;
  hasCompletedSetup: boolean;
  showCollabProjects?: boolean;
  /** Set once the user has answered the one-time sorter import question. */
  sorterImportPromptSeen?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
  modVersionLocks: Record<string, string>;
  hideOlderVersionWarnings: boolean;
  hideLogErrorBanner: boolean;
  /** GitHub `owner/repo` of the shared modpack list, empty when unset. */
  sharedPacksRepo: string;
  linuxRuntime: LinuxGameRuntime;
  linuxProtonPrefix: string;
  linuxWinePrefix: string;
  linuxRuntimeCommand: string;
}

export function getUserDataDir(): string {
  // Lets a test (or a portable run) point RIMU at an isolated profile so a
  // first-launch run never touches the real one.
  const override = process.env.RIMU_USER_DATA?.trim();
  if (override) return path.resolve(override);
  return app.getPath('userData');
}

export function getConfigFilePath(): string {
  return path.join(getUserDataDir(), 'config.json');
}

/**
 * First RimWorld install found in the user's own Steam libraries. Nothing is
 * assumed about drive letters or install locations.
 */
export function detectDefaultRimWorldGameFolder(): string {
  // Startup-safe: only Steam's small library files are read. A candidate counts
  // only when it really holds the game, so a leftover Steam folder with no
  // install in it is never reported as detected. The registry/GOG probe lives
  // in `detectGameInstall` because it spawns processes.
  for (const candidate of getRimWorldGameCandidates()) {
    if (isRimWorldInstall(candidate)) return candidate;
  }
  return '';
}

/**
 * Finds the game for a user-facing "auto-detect" action: Steam libraries plus
 * the registry/GOG probe. Async because that probe runs `reg`; never call it
 * from the startup path.
 */
export async function detectGameInstall(): Promise<GameInstallDetection | null> {
  const candidates = [
    ...getRimWorldGameCandidates(),
    ...(await getNonSteamRimWorldCandidates()),
  ];
  const gameFolder = candidates.find(isRimWorldInstall);
  if (!gameFolder) return null;
  return {
    gameFolder,
    modsFolderPath: path.join(gameFolder, 'Mods'),
    exePath: rimWorldExeIn(gameFolder),
  };
}

function rimWorldExeIn(gameFolder: string): string {
  if (process.platform === 'darwin') {
    return path.join(gameFolder, 'Contents', 'MacOS', 'RimWorld');
  }
  if (process.platform === 'win32') {
    // 1.6: RimWorldWin64.exe, 1.7: RimWorld.exe
    return findRimWorldExe(gameFolder);
  }
  // Linux: a Proton/Wine install holds the Windows .exe, a native install
  // holds RimWorldLinux. Take whichever exists first.
  return findRimWorldExe(gameFolder) || path.join(gameFolder, 'RimWorldLinux');
}

export function detectDefaultModsFolder(): string {
  const gameFolder = detectDefaultRimWorldGameFolder();
  if (gameFolder) return path.join(gameFolder, 'Mods');
  return path.join(getUserDataDir(), 'RimWorld', 'Mods');
}

/**
 * Best guess at the game executable: the Mods folder lives inside the game
 * install, so its parent is the game root.
 */
export function detectDefaultRimWorldExe(): string {
  const gameFolder = detectDefaultRimWorldGameFolder();
  if (!gameFolder) return '';
  return rimWorldExeIn(gameFolder);
}

/** Uses the configured executable, falling back to the detected location. */
export function resolveRimWorldExePath(configured?: string): string {
  const trimmed = configured?.trim();
  if (trimmed) return trimmed;
  return detectDefaultRimWorldExe();
}

export function getDefaultInstancesFolder(): string {
  try {
    return path.join(app.getPath('documents'), 'RIMU', 'Instances');
  } catch {
    return path.join(getUserDataDir(), 'instances');
  }
}

export function getDefaultConfig(): StoredAppConfig {
  return {
    modsFolderPath: detectDefaultModsFolder(),
    modsConfigPath: '',
    rimWorldExePath: detectDefaultRimWorldExe(),
    // Empty means "find or install it for me"; no machine-specific path is
    // baked into a fresh config.
    steamCmdPath: '',
    steamCmdFastMode: false,
    theme: 'dark',
    githubToken: '',
    backupUpdatedMods: true,
    // Keeping every backup is the safe default: nothing is deleted until the
    // user asks for it in Settings.
    backupRetention: 0,
    autoDownloadDependencies: true,
    // Updating mods without being asked is never the default.
    autoUpdateMods: false,
    // A background check only reads Steam's metadata; ten minutes keeps a long
    // session's update list current without hammering the API.
    modUpdateCheckMinutes: 10,
    instanceMode: false,
    activeInstanceId: '',
    instancesFolder: getDefaultInstancesFolder(),
    instanceBackend: 'standalone',
    syncRimPyConfig: false,
    autoProvisionInstances: true,
    hasCompletedSetup: false,
    sorterImportPromptSeen: false,
    modVersionLocks: {},
    hideOlderVersionWarnings: false,
    hideLogErrorBanner: false,
    sharedPacksRepo: DEFAULT_REGISTRY_REPO,
    linuxRuntime: 'native',
    linuxProtonPrefix: '',
    linuxWinePrefix: '',
    linuxRuntimeCommand: '',
  };
}

export async function ensureDir(dirPath: string): Promise<void> {
  await fsp.mkdir(dirPath, { recursive: true });
}

export async function writeConfig(cfg: StoredAppConfig): Promise<void> {
  const userDataDir = getUserDataDir();
  await ensureDir(userDataDir);
  const configFile = getConfigFilePath();
  const tempFile = `${configFile}.tmp`;
  // Write to a temp file first so an interrupted write can never leave a
  // half-written config.json behind.
  await fsp.writeFile(tempFile, JSON.stringify(cfg, null, 2), 'utf-8');
  await fsp.rename(tempFile, configFile);
  setActiveLinuxRuntimeConfig(cfg);
}

function isErrnoException(err: unknown): err is NodeJS.ErrnoException {
  return err instanceof Error && 'code' in err;
}

async function quarantineCorruptConfig(configFile: string): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fsp.rename(configFile, `${configFile}.corrupt-${stamp}`);
}

async function ensureModsFolderQuietly(folderPath: string): Promise<void> {
  // Folder creation is a best-effort side effect of reading the config. It
  // must never cause the user's settings to be discarded (e.g. a disconnected
  // network drive would otherwise reset config.json to defaults).
  try {
    await ensureDir(folderPath);
  } catch (err) {
    console.warn(
      `[config] Could not create mods folder "${folderPath}":`,
      (err as Error).message
    );
  }
}

/**
 * The folders a saved Windows path can map to on this machine. Shared by the
 * config read and the startup import so both use the same targets.
 */
export function getRimWorldPathContext(
  cfg?: Pick<
    StoredAppConfig,
    'linuxRuntime' | 'linuxProtonPrefix' | 'linuxWinePrefix' | 'linuxRuntimeCommand'
  >
): LinuxPathContext {
  let documentsDir = '';
  try {
    documentsDir = app.getPath('documents');
  } catch {
    documentsDir = '';
  }
  const home = os.homedir();
  return {
    home,
    documentsDir: documentsDir || undefined,
    userDataDir: getUserDataDir(),
    gameFolder: detectDefaultRimWorldGameFolder(),
    // A Proton/Wine game keeps its file in the prefix, not in ~/.config.
    saveDataDir: cfg
      ? gameDataDirForConfig(cfg, { platform: process.platform, home })
      : rimWorldDataDirForPlatform(home, process.platform),
  };
}

/**
 * A saved config must never show Windows paths on Linux or macOS. Paths copied
 * from a Windows PC are mapped to this platform (or reset to the platform
 * default) on every read, even before the startup import writes them back.
 */
export function platformSafeConfig(cfg: StoredAppConfig): StoredAppConfig {
  if (process.platform === 'win32') return cfg;
  const defaults = getDefaultConfig();
  return sanitizeWindowsPathFields(cfg, getRimWorldPathContext(cfg), defaults).fields;
}

export async function readConfig(
  options: { sanitizePlatformPaths?: boolean } = {}
): Promise<StoredAppConfig> {
  const defaults = getDefaultConfig();
  const configFile = getConfigFilePath();

  let raw: string;
  try {
    raw = await fsp.readFile(configFile, 'utf-8');
  } catch (err) {
    if (isErrnoException(err) && err.code === 'ENOENT') {
      // Genuine first run (or the user deleted their config): seed defaults.
      await ensureModsFolderQuietly(defaults.modsFolderPath);
      await writeConfig(defaults).catch((writeErr) => {
        console.warn('[config] Could not create default config:', writeErr);
      });
      return defaults;
    }

    // The file exists but cannot be read right now (permissions, locked file,
    // I/O error). Return defaults in memory, but never overwrite the file:
    // the user's real settings may still be intact.
    console.warn('[config] Could not read config; using in-memory defaults:', err);
    return defaults;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    // Corrupt JSON: keep a copy for recovery instead of silently losing it.
    console.warn('[config] config.json is corrupt; quarantining it:', err);
    let quarantined = false;
    try {
      await quarantineCorruptConfig(configFile);
      quarantined = true;
    } catch (renameErr) {
      console.warn('[config] Could not quarantine corrupt config:', renameErr);
    }
    if (!quarantined && fs.existsSync(configFile)) {
      // Do not overwrite a file we failed to preserve.
      return defaults;
    }
    await ensureModsFolderQuietly(defaults.modsFolderPath);
    await writeConfig(defaults).catch((writeErr) => {
      console.warn('[config] Could not write default config:', writeErr);
    });
    return defaults;
  }

  const merged = mergeStoredConfig(parsed, defaults);
  // The Windows import reads the raw values so it can count and back them up.
  const safe =
    options.sanitizePlatformPaths === false
      ? merged
      : platformSafeConfig(merged);
  await ensureModsFolderQuietly(safe.modsFolderPath);
  setActiveLinuxRuntimeConfig(safe);
  return safe;
}

export function sanitizePublicConfig(cfg: StoredAppConfig): PublicAppConfig {
  const token = cfg.githubToken.trim();
  const hasToken = token.length > 0;
  const masked = hasToken
    ? token.length <= 8
      ? '•'.repeat(8)
      : `${token.slice(0, 4)}${'•'.repeat(Math.max(8, token.length - 8))}${token.slice(-4)}`
    : '';
  return {
    modsFolderPath: cfg.modsFolderPath,
    modsConfigPath: cfg.modsConfigPath,
    rimWorldExePath: resolveRimWorldExePath(cfg.rimWorldExePath),
    steamCmdPath: cfg.steamCmdPath,
    theme: cfg.theme,
    backupUpdatedMods: cfg.backupUpdatedMods,
    backupRetention: cfg.backupRetention ?? 0,
    autoDownloadDependencies: cfg.autoDownloadDependencies,
    autoUpdateMods: cfg.autoUpdateMods,
    modUpdateCheckMinutes: cfg.modUpdateCheckMinutes,
    hasGithubToken: hasToken,
    githubTokenMasked: masked,
    instanceMode: cfg.instanceMode,
    activeInstanceId: cfg.activeInstanceId,
    instancesFolder: cfg.instancesFolder,
    instanceBackend: cfg.instanceBackend,
    syncRimPyConfig: cfg.syncRimPyConfig ?? false,
    autoProvisionInstances: cfg.autoProvisionInstances,
    hasCompletedSetup: cfg.hasCompletedSetup,
    showCollabProjects: cfg.showCollabProjects,
    sorterImportPromptSeen: cfg.sorterImportPromptSeen ?? false,
    language: cfg.language ?? 'en',
    modVersionLocks: cfg.modVersionLocks ?? {},
    hideOlderVersionWarnings: cfg.hideOlderVersionWarnings ?? false,
    hideLogErrorBanner: cfg.hideLogErrorBanner ?? false,
    sharedPacksRepo:
      normalizeRepoSlug(cfg.sharedPacksRepo) ?? DEFAULT_REGISTRY_REPO,
    linuxRuntime: normalizeLinuxRuntime(cfg.linuxRuntime),
    linuxProtonPrefix: cfg.linuxProtonPrefix ?? '',
    linuxWinePrefix: cfg.linuxWinePrefix ?? '',
    linuxRuntimeCommand: cfg.linuxRuntimeCommand ?? '',
  };
}

export async function resolveRimWorldModsFolder(rawInput: string): Promise<{
  resolvedPath: string;
  autoResolvedFromExe: boolean;
  createdModsDir: boolean;
}> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Folder path cannot be empty.');
  }

  const normalized = path.resolve(trimmed);
  let exists = false;
  try {
    const stat = await fsp.stat(normalized);
    if (!stat.isDirectory()) {
      throw new Error('Selected path is not a directory.');
    }
    exists = true;
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code !== 'ENOENT') {
      throw err;
    }
  }

  let autoResolvedFromExe = false;
  let targetPath = normalized;

  if (exists) {
    if (findRimWorldExe(normalized)) {
      autoResolvedFromExe = true;
      targetPath = path.join(normalized, 'Mods');
    }
  }

  let createdModsDir = false;
  if (!fs.existsSync(targetPath)) {
    await ensureDir(targetPath);
    createdModsDir = true;
  }

  return {
    resolvedPath: targetPath,
    autoResolvedFromExe,
    createdModsDir,
  };
}
