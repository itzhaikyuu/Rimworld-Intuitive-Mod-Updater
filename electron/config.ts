import { app } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export type ThemeId =
  | 'dark'
  | 'light'
  | 'fallout-pipboy'
  | 'fallout-vaulttec'
  | 'fallout-mojave'
  | 'skyrim-nord'
  | 'skyrim-daedric'
  | 'rimworld-rim'
  | 'rimworld-archotech';

export type InstanceBackendMode = 'auto' | 'rimsort' | 'rimpy' | 'standalone';

export interface StoredAppConfig {
  modsFolderPath: string;
  modsConfigPath: string;
  steamCmdPath: string;
  theme: ThemeId;
  githubToken: string;
  backupUpdatedMods: boolean;
  autoDownloadDependencies: boolean;
  instanceMode: boolean;
  activeInstanceId: string;
  instancesFolder: string;
  instanceBackend: InstanceBackendMode;
  autoProvisionInstances: boolean;
  hasCompletedSetup: boolean;
  showCollabProjects?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
}

export interface PublicAppConfig {
  modsFolderPath: string;
  modsConfigPath: string;
  steamCmdPath: string;
  theme: ThemeId;
  backupUpdatedMods: boolean;
  autoDownloadDependencies: boolean;
  hasGithubToken: boolean;
  githubTokenMasked: string;
  instanceMode: boolean;
  activeInstanceId: string;
  instancesFolder: string;
  instanceBackend: InstanceBackendMode;
  autoProvisionInstances: boolean;
  hasCompletedSetup: boolean;
  showCollabProjects?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
}

const VALID_THEMES = new Set<ThemeId>([
  'dark',
  'light',
  'fallout-pipboy',
  'fallout-vaulttec',
  'fallout-mojave',
  'skyrim-nord',
  'skyrim-daedric',
  'rimworld-rim',
  'rimworld-archotech',
]);

export function getUserDataDir(): string {
  return app.getPath('userData');
}

export function getConfigFilePath(): string {
  return path.join(getUserDataDir(), 'config.json');
}

export function detectDefaultModsFolder(): string {
  const steamCandidates = [
    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\Mods',
    'C:\\Program Files\\Steam\\steamapps\\common\\RimWorld\\Mods',
    'D:\\SteamLibrary\\steamapps\\common\\RimWorld\\Mods',
    'E:\\SteamLibrary\\steamapps\\common\\RimWorld\\Mods',
    'F:\\SteamLibrary\\steamapps\\common\\RimWorld\\Mods',
  ];

  for (const candidate of steamCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parentRimWorld = path.dirname(candidate);
    if (fs.existsSync(path.join(parentRimWorld, 'RimWorldWin64.exe'))) {
      return candidate;
    }
  }

  return path.join(getUserDataDir(), 'RimWorld', 'Mods');
}

export function getDefaultInstancesFolder(): string {
  try {
    return path.join(app.getPath('documents'), 'RimWorld Mod Updater', 'Instances');
  } catch {
    return path.join(getUserDataDir(), 'instances');
  }
}

export function getDefaultConfig(): StoredAppConfig {
  return {
    modsFolderPath: detectDefaultModsFolder(),
    modsConfigPath: '',
    steamCmdPath: 'C:\\steamcmd\\steamcmd.exe',
    theme: 'dark',
    githubToken: '',
    backupUpdatedMods: true,
    autoDownloadDependencies: true,
    instanceMode: false,
    activeInstanceId: '',
    instancesFolder: getDefaultInstancesFolder(),
    instanceBackend: 'auto',
    autoProvisionInstances: true,
    hasCompletedSetup: false,
  };
}

export async function ensureDir(dirPath: string): Promise<void> {
  await fsp.mkdir(dirPath, { recursive: true });
}

export async function writeConfig(cfg: StoredAppConfig): Promise<void> {
  const userDataDir = getUserDataDir();
  await ensureDir(userDataDir);
  await fsp.writeFile(getConfigFilePath(), JSON.stringify(cfg, null, 2), 'utf-8');
}

export async function readConfig(): Promise<StoredAppConfig> {
  const defaults = getDefaultConfig();
  const configFile = getConfigFilePath();

  try {
    const raw = await fsp.readFile(configFile, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredAppConfig>;
    const merged: StoredAppConfig = {
      modsFolderPath:
        typeof parsed.modsFolderPath === 'string' && parsed.modsFolderPath.trim()
          ? parsed.modsFolderPath.trim()
          : defaults.modsFolderPath,
      modsConfigPath:
        typeof parsed.modsConfigPath === 'string' ? parsed.modsConfigPath.trim() : '',
      steamCmdPath:
        typeof parsed.steamCmdPath === 'string' && parsed.steamCmdPath.trim()
          ? parsed.steamCmdPath.trim()
          : defaults.steamCmdPath,
      theme: VALID_THEMES.has(parsed.theme as ThemeId)
        ? (parsed.theme as ThemeId)
        : 'dark',
      githubToken: typeof parsed.githubToken === 'string' ? parsed.githubToken : '',
      backupUpdatedMods:
        typeof parsed.backupUpdatedMods === 'boolean'
          ? parsed.backupUpdatedMods
          : true,
      autoDownloadDependencies:
        typeof parsed.autoDownloadDependencies === 'boolean'
          ? parsed.autoDownloadDependencies
          : true,
      instanceMode:
        typeof parsed.instanceMode === 'boolean' ? parsed.instanceMode : false,
      activeInstanceId:
        typeof parsed.activeInstanceId === 'string'
          ? parsed.activeInstanceId.trim()
          : '',
      instancesFolder:
        typeof parsed.instancesFolder === 'string' && parsed.instancesFolder.trim()
          ? parsed.instancesFolder.trim()
          : defaults.instancesFolder,
      instanceBackend:
        parsed.instanceBackend === 'rimsort' ||
        parsed.instanceBackend === 'rimpy' ||
        parsed.instanceBackend === 'standalone' ||
        parsed.instanceBackend === 'auto'
          ? parsed.instanceBackend
          : 'auto',
      autoProvisionInstances:
        typeof parsed.autoProvisionInstances === 'boolean'
          ? parsed.autoProvisionInstances
          : true,
      hasCompletedSetup:
        typeof parsed.hasCompletedSetup === 'boolean'
          ? parsed.hasCompletedSetup
          : false,
      showCollabProjects:
        typeof parsed.showCollabProjects === 'boolean'
          ? parsed.showCollabProjects
          : false,
      language:
        typeof parsed.language === 'string' &&
        ['en', 'zh', 'ru', 'es', 'de', 'ja'].includes(parsed.language)
          ? parsed.language
          : 'en',
    };
    await ensureDir(merged.modsFolderPath);
    return merged;
  } catch {
    await ensureDir(defaults.modsFolderPath);
    await writeConfig(defaults);
    return defaults;
  }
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
    steamCmdPath: cfg.steamCmdPath,
    theme: cfg.theme,
    backupUpdatedMods: cfg.backupUpdatedMods,
    autoDownloadDependencies: cfg.autoDownloadDependencies,
    hasGithubToken: hasToken,
    githubTokenMasked: masked,
    instanceMode: cfg.instanceMode,
    activeInstanceId: cfg.activeInstanceId,
    instancesFolder: cfg.instancesFolder,
    instanceBackend: cfg.instanceBackend,
    autoProvisionInstances: cfg.autoProvisionInstances,
    hasCompletedSetup: cfg.hasCompletedSetup,
    showCollabProjects: cfg.showCollabProjects,
    language: cfg.language ?? 'en',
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
    const exePath = path.join(normalized, 'RimWorldWin64.exe');
    if (fs.existsSync(exePath)) {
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
