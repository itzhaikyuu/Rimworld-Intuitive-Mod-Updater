import { isThemeId } from '../src/types/mods';
import type { InstanceBackendMode, StoredAppConfig } from './config';
import { DEFAULT_REGISTRY_REPO, normalizeRepoSlug } from './registryUrls';

/**
 * Pure config validation/merge logic.
 *
 * Kept separate from `config.ts` so it can be unit tested without booting
 * Electron (`config.ts` imports `app` from 'electron').
 */

const VALID_LANGUAGES: ReadonlySet<string> = new Set([
  'en',
  'zh',
  'ru',
  'es',
  'de',
  'ja',
]);

const VALID_BACKENDS: ReadonlySet<InstanceBackendMode> = new Set([
  'auto',
  'rimsort',
  'rimpy',
  'standalone',
]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readTrimmedString(
  source: Record<string, unknown>,
  key: string
): string | null {
  const value = source[key];
  return typeof value === 'string' ? value.trim() : null;
}

export function mergeStoredConfig(
  parsed: unknown,
  defaults: StoredAppConfig
): StoredAppConfig {
  const source = asRecord(parsed);

  const nonEmptyString = (key: string, fallback: string): string => {
    const value = readTrimmedString(source, key);
    return value ? value : fallback;
  };

  const boolean = (key: string, fallback: boolean): boolean => {
    const value = source[key];
    return typeof value === 'boolean' ? value : fallback;
  };

  const versionLocks: Record<string, string> = {};
  const rawLocks = asRecord(source.modVersionLocks);
  for (const [key, value] of Object.entries(rawLocks)) {
    const id = key.trim().toLowerCase();
    if (!id) continue;
    if (typeof value !== 'string') continue;
    const version = value.trim();
    if (version) versionLocks[id] = version;
  }

  // Only the intervals the Settings menu offers are accepted; anything else
  // falls back to the default so a hand-edited file cannot start a tight loop.
  const rawInterval = source.modUpdateCheckMinutes;
  const modUpdateCheckMinutes =
    typeof rawInterval === 'number' && Number.isFinite(rawInterval)
      ? [0, 10, 30, 60].includes(rawInterval)
        ? rawInterval
        : defaults.modUpdateCheckMinutes
      : defaults.modUpdateCheckMinutes;

  const theme = source.theme;
  const backend = source.instanceBackend;
  const language = source.language;

  return {
    modsFolderPath: nonEmptyString('modsFolderPath', defaults.modsFolderPath),
    modsConfigPath: readTrimmedString(source, 'modsConfigPath') ?? '',
    rimWorldExePath: readTrimmedString(source, 'rimWorldExePath') ?? '',
    steamCmdPath: nonEmptyString('steamCmdPath', defaults.steamCmdPath),
    steamCmdFastMode: boolean(
      'steamCmdFastMode',
      defaults.steamCmdFastMode ?? false
    ),
    theme: isThemeId(theme) ? theme : defaults.theme,
    githubToken:
      typeof source.githubToken === 'string' ? source.githubToken : '',
    backupUpdatedMods: boolean('backupUpdatedMods', true),
    // Only the counts Settings offers are accepted, so a hand-edited file
    // cannot make the clean action delete more than the user chose.
    backupRetention:
      typeof source.backupRetention === 'number' &&
      [0, 2, 3, 5].includes(source.backupRetention)
        ? source.backupRetention
        : (defaults.backupRetention ?? 0),
    autoDownloadDependencies: boolean('autoDownloadDependencies', true),
    autoUpdateMods: boolean('autoUpdateMods', false),
    modUpdateCheckMinutes,
    instanceMode: boolean('instanceMode', false),
    activeInstanceId: readTrimmedString(source, 'activeInstanceId') ?? '',
    instancesFolder: nonEmptyString('instancesFolder', defaults.instancesFolder),
    instanceBackend: VALID_BACKENDS.has(backend as InstanceBackendMode)
      ? (backend as InstanceBackendMode)
      : 'auto',
    // A config from when RimPy was an instance backend keeps syncing, so those
    // users do not lose the behaviour they had.
    syncRimPyConfig: boolean('syncRimPyConfig', backend === 'rimpy'),
    autoProvisionInstances: boolean('autoProvisionInstances', true),
    hasCompletedSetup: boolean('hasCompletedSetup', false),
    showCollabProjects: boolean('showCollabProjects', false),
    sorterImportPromptSeen: boolean('sorterImportPromptSeen', false),
    language:
      typeof language === 'string' && VALID_LANGUAGES.has(language)
        ? (language as StoredAppConfig['language'])
        : (defaults.language ?? 'en'),
    modVersionLocks: versionLocks,
    hideOlderVersionWarnings: boolean(
      'hideOlderVersionWarnings',
      defaults.hideOlderVersionWarnings ?? false
    ),
    hideLogErrorBanner: boolean(
      'hideLogErrorBanner',
      defaults.hideLogErrorBanner ?? false
    ),
    // A usable slug or the built-in list: an invalid entry would only fail on
    // every read, so it falls back rather than breaking Shared modpacks.
    sharedPacksRepo:
      normalizeRepoSlug(readTrimmedString(source, 'sharedPacksRepo')) ??
      normalizeRepoSlug(defaults.sharedPacksRepo) ??
      DEFAULT_REGISTRY_REPO,
    // Linux runtime settings; other platforms ignore them.
    linuxRuntime:
      source.linuxRuntime === 'proton' || source.linuxRuntime === 'wine'
        ? source.linuxRuntime
        : 'native',
    linuxProtonPrefix: readTrimmedString(source, 'linuxProtonPrefix') ?? '',
    linuxWinePrefix: readTrimmedString(source, 'linuxWinePrefix') ?? '',
    linuxRuntimeCommand: readTrimmedString(source, 'linuxRuntimeCommand') ?? '',
  };
}
