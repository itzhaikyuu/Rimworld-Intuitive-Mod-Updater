import fs from 'node:fs';
import { getRimWorldGameCandidates } from './steamPaths';
import { resolveInstanceBackend, type InstanceBackend } from './instanceBackend';
import { findRimWorldExe } from './rimWorldExe';
import { getActiveGameDataDir } from './linuxRuntime';
import { detectInstalledGameVersionSync } from './gameVersion';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { GameInstance } from '../src/types/mods';
import {
  ensureDir,
  getUserDataDir,
  readConfig,
  writeConfig,
} from './config';
import { copyDirectoryContents } from './dirCopy';
import {
  loadBackendInstances,
  loadInstancesFromFolder,
  sanitizeFolderSegment,
  saveInstancesToFolder,
} from './instances';
import { normalizeSeedSources, seedInstanceSaveData } from './instanceSeed';
import { remapLegacyPathIfUsable } from './legacyNames';
import { readModAboutXml } from './mods';
import {
  resolveInstanceSaveDataDir,
  resolveScenariosSourceDir,
} from './pathRepair';
import {
  detectRimSort,
  readRimSortInstancesSnapshot,
  registerInstanceInRimSortSettings,
  type RimSortDetectionResult,
  type RimSortRegistrationResult,
} from './rimsort';
import {
  updateRimPyConfigIni,
  type RimPySyncResult,
} from './rimpy';

export type { InstanceBackend };

export interface RimWorldDetectedPaths {
  gameFolder: string;
  workshopFolder: string;
  version: string;
}

export interface ProvisionInstanceInput {
  name: string;
  description?: string;
  packageIds?: string[];
  sourceModsFolder?: string;
  copySourceMods?: boolean;
  /** 'shared' points the instance at a shared library and copies nothing. */
  modsMode?: 'isolated' | 'shared';
  /**
   * The installed library a shared instance points at, so several instances can
   * sit on one Mods folder. Empty means the game's Mods folder from Settings.
   */
  sharedModsFolder?: string;
  backend?: 'auto' | InstanceBackend;
  setActive?: boolean;
  activateInstanceMode?: boolean;
}

export interface ProvisionInstanceResult {
  instance: GameInstance;
  instances: GameInstance[];
  activeInstanceId: string;
  backend: InstanceBackend;
  instanceRoot: string;
  modsDir: string;
  configDir: string;
  savesDir: string;
  modsConfigPath: string;
  rimWorldVersion: string;
  activeModCount: number;
  rimsortDetection: RimSortDetectionResult;
  rimsortRegistration?: RimSortRegistrationResult;
  warning?: string;
}

const DEFAULT_RIMWORLD_VERSION = '1.5.4297';

/** The real version the game has installed, never a guessed older line. */
function fallbackGameVersion(): string {
  return detectInstalledGameVersionSync() || DEFAULT_RIMWORLD_VERSION;
}

const KNOWN_EXPANSION_IDS = new Set([
  'ludeon.rimworld.royalty',
  'ludeon.rimworld.ideology',
  'ludeon.rimworld.biotech',
  'ludeon.rimworld.anomaly',
]);

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getStandardRimWorldGameCandidates(): string[] {
  return getRimWorldGameCandidates(process.platform, process.env, os.homedir());
}

function readRimSortTemplatePaths(settingsJsonPath: string): {
  gameFolder: string;
  workshopFolder: string;
} {
  try {
    if (!fs.existsSync(settingsJsonPath)) {
      return { gameFolder: '', workshopFolder: '' };
    }
    const raw = fs.readFileSync(settingsJsonPath, 'utf-8');
    const parsed = JSON.parse(raw) as {
      instances?: Record<string, { game_folder?: unknown; workshop_folder?: unknown }>;
    };
    const instances = parsed?.instances;
    if (!instances || typeof instances !== 'object') {
      return { gameFolder: '', workshopFolder: '' };
    }
    const template = instances.Default ?? Object.values(instances)[0];
    return {
      gameFolder:
        typeof template?.game_folder === 'string' ? template.game_folder.trim() : '',
      workshopFolder:
        typeof template?.workshop_folder === 'string'
          ? template.workshop_folder.trim()
          : '',
    };
  } catch {
    return { gameFolder: '', workshopFolder: '' };
  }
}

export async function detectRimWorldPaths(hints?: {
  modsFolderPath?: string;
  rimSortSettingsPath?: string;
}): Promise<RimWorldDetectedPaths> {
  const rimSortPaths = hints?.rimSortSettingsPath
    ? readRimSortTemplatePaths(hints.rimSortSettingsPath)
    : { gameFolder: '', workshopFolder: '' };

  const gameCandidates: string[] = [];
  if (rimSortPaths.gameFolder) {
    gameCandidates.push(rimSortPaths.gameFolder);
  }
  if (hints?.modsFolderPath) {
    const parent = path.dirname(path.resolve(hints.modsFolderPath));
    gameCandidates.push(parent);
  }
  gameCandidates.push(...getStandardRimWorldGameCandidates());

  let gameFolder = '';
  let version = fallbackGameVersion();

  for (const candidate of gameCandidates) {
    if (!candidate) continue;
    try {
      const versionFile = path.join(candidate, 'Version.txt');
      if (fs.existsSync(versionFile) && fs.statSync(versionFile).isFile()) {
        gameFolder = candidate;
        const rawVer = (await fsp.readFile(versionFile, 'utf-8')).trim();
        if (rawVer) {
          version = rawVer.split(/\r?\n/)[0].trim() || fallbackGameVersion();
        }
        break;
      }
      if (findRimWorldExe(candidate)) {
        gameFolder = candidate;
        break;
      }
    } catch {
      // ignore inaccessible paths
    }
  }

  let workshopFolder = rimSortPaths.workshopFolder;
  if (!workshopFolder && gameFolder) {
    // <steamapps>/common/RimWorld -> <steamapps>/workshop/content/294100
    const steamappsDir = path.resolve(gameFolder, '..', '..');
    const candidateWorkshop = path.join(steamappsDir, 'workshop', 'content', '294100');
    if (fs.existsSync(candidateWorkshop)) {
      workshopFolder = candidateWorkshop;
    }
  }

  return {
    gameFolder,
    workshopFolder,
    version,
  };
}

export function buildModsConfigXml(params: {
  version: string;
  packageIds: string[];
  knownExpansions?: string[];
}): string {
  const version = params.version.trim() || fallbackGameVersion();
  const seen = new Set<string>(['ludeon.rimworld']);
  const activeMods: string[] = ['ludeon.rimworld'];

  for (const rawId of params.packageIds) {
    const normalized = rawId.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    activeMods.push(normalized);
  }

  const expansionSet = new Set<string>();
  for (const modId of activeMods) {
    if (KNOWN_EXPANSION_IDS.has(modId)) {
      expansionSet.add(modId);
    }
  }
  for (const rawExp of params.knownExpansions ?? []) {
    const normalized = rawExp.trim().toLowerCase();
    if (normalized) {
      expansionSet.add(normalized);
    }
  }

  const activeModsLines = activeMods
    .map((id) => `    <li>${escapeXml(id)}</li>`)
    .join('\n');

  const expansionLines = Array.from(expansionSet)
    .map((id) => `    <li>${escapeXml(id)}</li>`)
    .join('\n');

  const knownExpansionsBlock = expansionLines
    ? `  <knownExpansions>\n${expansionLines}\n  </knownExpansions>`
    : '  <knownExpansions />';

  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<ModsConfigData>',
    `  <version>${escapeXml(version)}</version>`,
    '  <activeMods>',
    activeModsLines,
    '  </activeMods>',
    knownExpansionsBlock,
    '</ModsConfigData>',
    '',
  ].join('\n');
}

export async function collectPackageIdsFromModsFolder(
  modsDir: string
): Promise<string[]> {
  if (!fs.existsSync(modsDir)) return [];
  const entries = await fsp.readdir(modsDir, { withFileTypes: true });
  const packageIds: string[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.')) continue;
    const modDir = path.join(modsDir, entry.name);
    const about = await readModAboutXml(modDir, entry.name);
    if (about?.packageId) {
      packageIds.push(about.packageId.trim().toLowerCase());
    }
  }

  return packageIds;
}

/**
 * Whether `child` is `parent` itself or sits below it. Windows paths ignore
 * case, so the comparison does too, and both separators are accepted because
 * a typed path can use either one.
 */
function isSameOrInside(parent: string, child: string): boolean {
  const normalize = (value: string) =>
    path
      .resolve(value)
      .replace(/[\\/]+$/, '')
      .toLowerCase()
      .replace(/\\/g, '/');
  const parentPath = normalize(parent);
  const childPath = normalize(child);
  return childPath === parentPath || childPath.startsWith(`${parentPath}/`);
}

async function copyModsBetweenFolders(
  sourceDir: string,
  targetModsDir: string,
  onProgress?: (done: number, total: number, current: string) => void
): Promise<{ copied: number; skipped: number }> {
  if (!fs.existsSync(sourceDir)) return { copied: 0, skipped: 0 };
  const resolvedSrc = path.resolve(sourceDir);
  const resolvedDest = path.resolve(targetModsDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) {
    return { copied: 0, skipped: 0 };
  }

  const entries = (await fsp.readdir(resolvedSrc, { withFileTypes: true })).filter(
    (entry) =>
      entry.isDirectory() &&
      !entry.name.startsWith('.') &&
      fs.existsSync(path.join(resolvedSrc, entry.name, 'About', 'About.xml'))
  );

  // A second instance sharing the same library should not duplicate mods that
  // are already there: the packageId is what RimWorld loads, not the folder.
  const existing = new Set(await collectPackageIdsFromModsFolder(resolvedDest));
  let copied = 0;
  let skipped = 0;

  for (const entry of entries) {
    const srcMod = path.join(resolvedSrc, entry.name);
    const destMod = path.join(resolvedDest, entry.name);
    const about = await readModAboutXml(srcMod, entry.name);
    const packageId = about?.packageId?.trim().toLowerCase() ?? '';
    if (
      (packageId && existing.has(packageId)) ||
      (!packageId && fs.existsSync(destMod))
    ) {
      skipped += 1;
      onProgress?.(copied + skipped, entries.length, entry.name);
      continue;
    }
    await fsp.cp(srcMod, destMod, {
      recursive: true,
      force: true,
      dereference: true,
    });
    if (packageId) existing.add(packageId);
    copied += 1;
    onProgress?.(copied + skipped, entries.length, entry.name);
  }

  return { copied, skipped };
}

export async function provisionInstance(
  input: ProvisionInstanceInput,
  options?: {
    onCopyProgress?: (done: number, total: number, current: string) => void;
  }
): Promise<ProvisionInstanceResult> {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Instance name cannot be empty.');
  }

  const cfg = await readConfig();
  const rimsortDetection = await detectRimSort();

  const requestedBackend = input.backend ?? cfg.instanceBackend ?? 'auto';
  const backend: InstanceBackend = resolveInstanceBackend(
    requestedBackend,
    rimsortDetection.present
  );

  const standaloneRoot =
    cfg.instancesFolder?.trim() || path.join(getUserDataDir(), 'instances');
  const instancesBaseDir =
    backend === 'rimsort' ? rimsortDetection.instancesDir : standaloneRoot;

  const safeFolder = sanitizeFolderSegment(name);
  const instanceRoot = path.join(instancesBaseDir, safeFolder);

  // A shared instance keeps its own SaveData but points at an installed
  // library, so nothing is copied and several instances can sit on one Mods
  // folder. SaveData still derives from modsConfigPath, which stays inside the
  // instance, so the launch and backup paths need no special case.
  const sharedMods = input.modsMode === 'shared';
  const configuredModsFolder = cfg.modsFolderPath?.trim() ?? '';
  const requestedLibrary = input.sharedModsFolder?.trim() ?? '';
  if (sharedMods && !configuredModsFolder && !requestedLibrary) {
    throw new Error(
      'Set your RimWorld Mods folder in Settings, or choose a library folder, before creating a shared instance.'
    );
  }
  if (requestedLibrary && !sharedMods) {
    throw new Error(
      'A library folder only applies to an instance that shares its mods.'
    );
  }
  let libraryFolder = '';
  if (requestedLibrary) {
    if (!path.isAbsolute(requestedLibrary)) {
      throw new Error('The library folder must be a full path, like D:\\RimWorld\\Mods.');
    }
    libraryFolder = path.resolve(requestedLibrary);
    // The library is scanned by the game as a Mods folder, so the instance's
    // own SaveData must never end up inside it, and the library must not be a
    // folder above the instance either.
    if (isSameOrInside(instanceRoot, libraryFolder)) {
      throw new Error(
        'Choose a library folder outside this instance\u2019s own folder.'
      );
    }
    if (isSameOrInside(libraryFolder, instanceRoot)) {
      throw new Error(
        'The library folder cannot hold the instance folder itself. Pick the Mods folder to share.'
      );
    }
  }
  const modsDir = sharedMods
    ? libraryFolder || path.resolve(configuredModsFolder)
    : path.join(instanceRoot, 'Mods');
  const saveDataDir = path.join(instanceRoot, 'SaveData');
  const configDir = path.join(saveDataDir, 'Config');
  const savesDir = path.join(saveDataDir, 'Saves');
  const modsConfigPath = path.join(configDir, 'ModsConfig.xml');

  await ensureDir(modsDir);
  await ensureDir(configDir);
  await ensureDir(savesDir);

  // An instance gets its own SaveData folder, so without this RimWorld would
  // start it on default settings and with no custom scenarios. The user's
  // current game data is the source: the active instance when there is one,
  // otherwise the game's own save-data folder. ModsConfig.xml is written
  // below and is never taken from the source.
  const existingInstances = await loadInstancesFromFolder(cfg.instancesFolder);
  const activeForSeed =
    existingInstances.find((inst) => inst.id === cfg.activeInstanceId) ?? null;
  const configuredConfigDir = cfg.modsConfigPath?.trim()
    ? path.dirname(path.resolve(cfg.modsConfigPath))
    : '';
  const seedSources = normalizeSeedSources(
    [
      activeForSeed ? resolveInstanceSaveDataDir(activeForSeed) : '',
      configuredConfigDir ? path.dirname(configuredConfigDir) : '',
      getDefaultRimWorldSaveDataDir(),
    ],
    saveDataDir
  );
  await seedInstanceSaveData({
    sourceSaveDataDirs: seedSources,
    configDir,
    scenariosDir: path.join(saveDataDir, 'Scenarios'),
  }).catch(() => ({ configFiles: 0, scenarios: 0 }));

  if (!sharedMods && input.copySourceMods && input.sourceModsFolder) {
    await copyModsBetweenFolders(
      input.sourceModsFolder,
      modsDir,
      options?.onCopyProgress
    );
  }

  const scannedPackageIds = await collectPackageIdsFromModsFolder(modsDir);
  const combinedPackageIds = [
    ...(input.packageIds ?? []),
    ...scannedPackageIds,
  ];

  const rimWorldPaths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath,
    rimSortSettingsPath: rimsortDetection.settingsJsonPath,
  });

  const modsConfigXml = buildModsConfigXml({
    version: rimWorldPaths.version,
    packageIds: combinedPackageIds,
  });
  await fsp.writeFile(modsConfigPath, modsConfigXml, 'utf-8');

  let rimsortRegistration: RimSortRegistrationResult | undefined;
  let warning: string | undefined;

  if (backend === 'rimsort') {
    rimsortRegistration = await registerInstanceInRimSortSettings({
      instanceName: name,
      instanceRoot,
      modsDir,
      configDir,
      saveDataDir,
      gameFolder: rimWorldPaths.gameFolder,
      workshopFolder: rimWorldPaths.workshopFolder,
      setActive: input.setActive,
      dataDir: rimsortDetection.dataDir,
    });
    if (rimsortRegistration.warning) {
      warning = rimsortRegistration.warning;
    }
  }

  // RimPy is a sorter, not an instance owner: it gets pointed at whatever
  // instance is active whenever the user asked for that, whichever backend
  // created the instance.
  if (backend === 'rimpy' || cfg.syncRimPyConfig) {
    const rimpySync = await updateRimPyConfigIni({
      modsDir,
      configDir,
      gameFolder: rimWorldPaths.gameFolder,
    });
    if (rimpySync.warning) {
      warning = rimpySync.warning;
    }
  }

  // Keep the app's instances.json synchronized so InstancesView and ModsFolderBar work seamlessly
  const now = new Date().toISOString();
  // Matching on the Mods folder is what makes re-provisioning idempotent, but
  // shared instances all point at the same folder, so only their name can
  // identify them.
  const existingMatch = existingInstances.find(
    (inst) =>
      inst.name.toLowerCase() === name.toLowerCase() ||
      (!sharedMods &&
        !inst.sharedMods &&
        path.resolve(inst.modsFolderPath).toLowerCase() ===
          path.resolve(modsDir).toLowerCase())
  );

  let targetInstance: GameInstance;
  let nextInstances: GameInstance[];

  if (existingMatch) {
    targetInstance = {
      ...existingMatch,
      name,
      modsFolderPath: modsDir,
      modsConfigPath,
      sharedMods: sharedMods || undefined,
      description:
        input.description?.trim() ?? existingMatch.description,
      updatedAt: now,
    };
    nextInstances = existingInstances.map((inst) =>
      inst.id === existingMatch.id ? targetInstance : inst
    );
  } else {
    const id = `${safeFolder.toLowerCase()}-${Date.now().toString(36)}`;
    targetInstance = {
      id,
      name,
      modsFolderPath: modsDir,
      modsConfigPath,
      sharedMods: sharedMods || undefined,
      description:
        input.description?.trim() ||
        (backend === 'rimsort'
          ? 'Auto-provisioned RimSort instance'
          : 'Auto-provisioned standalone instance'),
      createdAt: now,
      updatedAt: now,
    };
    nextInstances = [...existingInstances, targetInstance];
  }

  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);

  const shouldActivate =
    input.setActive !== false ||
    !cfg.activeInstanceId ||
    existingInstances.length === 0;
  const nextActiveId = shouldActivate ? targetInstance.id : cfg.activeInstanceId;
  const nextInstanceMode =
    input.activateInstanceMode === true ? true : cfg.instanceMode;

  if (
    nextActiveId !== cfg.activeInstanceId ||
    nextInstanceMode !== cfg.instanceMode
  ) {
    await writeConfig({
      ...cfg,
      activeInstanceId: nextActiveId,
      instanceMode: nextInstanceMode,
    });
  }

  const uniqueModCount = new Set(
    ['ludeon.rimworld', ...combinedPackageIds.map((id) => id.trim().toLowerCase()).filter(Boolean)]
  ).size;

  return {
    instance: targetInstance,
    instances: nextInstances,
    activeInstanceId: nextActiveId,
    backend,
    instanceRoot,
    modsDir,
    configDir,
    savesDir,
    modsConfigPath,
    rimWorldVersion: rimWorldPaths.version,
    activeModCount: uniqueModCount,
    rimsortDetection,
    rimsortRegistration,
    warning,
  };
}

export async function syncInstanceToRimSort(
  instanceId: string
): Promise<RimSortRegistrationResult> {
  const cfg = await readConfig();
  const instances = (await loadBackendInstances(cfg)).instances;
  const inst = instances.find((i) => i.id === instanceId);
  if (!inst) {
    throw new Error('Instance not found.');
  }

  const rimsortDetection = await detectRimSort();
  const modsDir = path.resolve(inst.modsFolderPath);
  const instanceRoot = path.dirname(modsDir);
  const saveDataDir = path.join(instanceRoot, 'SaveData');
  const configDir = inst.modsConfigPath
    ? path.dirname(path.resolve(inst.modsConfigPath))
    : path.join(saveDataDir, 'Config');

  const rimWorldPaths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath,
    rimSortSettingsPath: rimsortDetection.settingsJsonPath,
  });

  return registerInstanceInRimSortSettings({
    instanceName: inst.name,
    instanceRoot,
    modsDir,
    configDir,
    saveDataDir,
    gameFolder: rimWorldPaths.gameFolder,
    workshopFolder: rimWorldPaths.workshopFolder,
    setActive: inst.id === cfg.activeInstanceId,
    dataDir: rimsortDetection.dataDir,
  });
}

export async function syncInstanceToRimPy(
  instanceId: string
): Promise<RimPySyncResult> {
  const cfg = await readConfig();
  const instances = (await loadBackendInstances(cfg)).instances;
  const inst = instances.find((i) => i.id === instanceId);
  if (!inst) {
    throw new Error('Instance not found.');
  }

  const modsDir = path.resolve(inst.modsFolderPath);
  const instanceRoot = path.dirname(modsDir);
  const configDir = inst.modsConfigPath
    ? path.dirname(path.resolve(inst.modsConfigPath))
    : path.join(instanceRoot, 'SaveData', 'Config');

  const rimWorldPaths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath,
  });

  return updateRimPyConfigIni({
    modsDir,
    configDir,
    gameFolder: rimWorldPaths.gameFolder,
  });
}

export function getDefaultRimWorldSaveDataDir(
  platform: NodeJS.Platform = process.platform
): string {
  if (platform === 'win32') {
    const userProfile = process.env.USERPROFILE || os.homedir();
    return path.join(
      userProfile,
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios'
    );
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'RimWorld');
  }
  // Follows Proton/Wine: the Windows game keeps Saves in its prefix.
  return getActiveGameDataDir('linux', os.homedir());
}

/** Description written by `migrateSingleInstallToInstance`; used to find past migrations. */
export const MIGRATED_INSTANCE_DESCRIPTION =
  'Migrated from single-install RimWorld setup';

const INSTANCE_DATA_BACKFILL_MARKER = '.instance-data-backfilled-v1';

/**
 * One-time repair for instances created before settings and scenarios were
 * seeded into new instances.
 *
 * Only missing files are copied, so an instance the user has already
 * configured keeps its own `Prefs.xml` and scenarios. The marker is written
 * only once a source folder was found, so a temporarily unreachable save folder
 * is retried on the next launch.
 */
export async function backfillInstanceConfigAndScenarios(): Promise<{
  instances: number;
  configFiles: number;
  scenarios: number;
}> {
  const none = { instances: 0, configFiles: 0, scenarios: 0 };
  const markerPath = path.join(getUserDataDir(), INSTANCE_DATA_BACKFILL_MARKER);
  if (fs.existsSync(markerPath)) return none;

  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  if (instances.length === 0) return none;

  const configuredConfigDir = cfg.modsConfigPath?.trim()
    ? path.dirname(path.resolve(cfg.modsConfigPath))
    : '';
  const activeInstance =
    instances.find((inst) => inst.id === cfg.activeInstanceId) ?? null;
  const sourceCandidates = [
    activeInstance ? resolveInstanceSaveDataDir(activeInstance) : '',
    configuredConfigDir ? path.dirname(configuredConfigDir) : '',
    getDefaultRimWorldSaveDataDir(),
  ];

  let instanceCount = 0;
  let configFiles = 0;
  let scenarios = 0;
  let reachedAnySource = false;

  for (const instance of instances) {
    const saveDataDir = resolveInstanceSaveDataDir(instance);
    const sourceSaveDataDirs = normalizeSeedSources(sourceCandidates, saveDataDir);
    if (sourceSaveDataDirs.length === 0) continue;
    reachedAnySource = true;

    const configDir = instance.modsConfigPath?.trim()
      ? path.dirname(path.resolve(instance.modsConfigPath))
      : path.join(saveDataDir, 'Config');

    const seeded = await seedInstanceSaveData({
      sourceSaveDataDirs,
      configDir,
      scenariosDir: path.join(saveDataDir, 'Scenarios'),
    }).catch(() => ({ configFiles: 0, scenarios: 0 }));

    if (seeded.configFiles + seeded.scenarios > 0) {
      instanceCount += 1;
      configFiles += seeded.configFiles;
      scenarios += seeded.scenarios;
    }
  }

  // No source folder was reachable right now; leave the repair pending so the
  // next launch retries instead of silently marking it done.
  if (!reachedAnySource) return none;

  try {
    await ensureDir(path.dirname(markerPath));
    await fsp.writeFile(markerPath, new Date().toISOString(), 'utf-8');
  } catch {
    // A failed marker write only means the (idempotent) repair runs again.
  }

  return { instances: instanceCount, configFiles, scenarios };
}

export interface MigrateSingleInstallInput {
  name?: string;
  backend?: 'auto' | InstanceBackend;
}

export interface MigrateProgressEvent {
  percent: number;
  label: string;
}

export interface MigrateSingleInstallResult extends ProvisionInstanceResult {
  migratedModsCount: number;
  migratedConfigCount: number;
  migratedSavesCount: number;
  migratedScenariosCount: number;
}

export async function migrateSingleInstallToInstance(
  input: MigrateSingleInstallInput = {},
  onProgress?: (ev: MigrateProgressEvent) => void
): Promise<MigrateSingleInstallResult> {
  const cfg = await readConfig();
  const instanceName = input.name?.trim() || 'Migrated RimWorld';

  const defaultSaveDataDir = getDefaultRimWorldSaveDataDir();
  const sourceConfigDir = cfg.modsConfigPath
    ? path.dirname(path.resolve(cfg.modsConfigPath))
    : path.join(defaultSaveDataDir, 'Config');
  // Saves, scenarios, and config all sit in the same RimWorld save-data folder.
  // Use the folder the config really came from so a custom `-savedatafolder`
  // setup migrates its saves instead of silently copying nothing.
  const sourceSaveDataDir = path.dirname(sourceConfigDir);
  const sourceSavesDir = path.join(sourceSaveDataDir, 'Saves');

  onProgress?.({ percent: 15, label: `Preparing instance "${instanceName}"...` });

  const provisioned = await provisionInstance({
    name: instanceName,
    description: MIGRATED_INSTANCE_DESCRIPTION,
    sourceModsFolder: cfg.modsFolderPath,
    copySourceMods: false,
    backend: input.backend ?? cfg.instanceBackend,
    setActive: true,
    activateInstanceMode: true,
  });

  onProgress?.({ percent: 35, label: 'Copying Mods folder...' });
  await copyModsBetweenFolders(cfg.modsFolderPath, provisioned.modsDir);
  const migratedModsCount = (await collectPackageIdsFromModsFolder(provisioned.modsDir)).length;

  onProgress?.({ percent: 68, label: 'Copying Config & mod settings...' });
  const migratedConfigCount = await copyDirectoryContents(
    sourceConfigDir,
    provisioned.configDir
  );

  onProgress?.({ percent: 85, label: 'Copying Saves...' });
  const migratedSavesCount = await copyDirectoryContents(
    sourceSavesDir,
    provisioned.savesDir
  );

  onProgress?.({ percent: 90, label: 'Copying custom scenarios...' });
  const migratedScenariosCount = await copyDirectoryContents(
    resolveScenariosSourceDir(sourceSaveDataDir, defaultSaveDataDir),
    path.join(path.dirname(provisioned.configDir), 'Scenarios')
  );

  onProgress?.({ percent: 95, label: 'Finalizing ModsConfig.xml...' });
  if (!fs.existsSync(provisioned.modsConfigPath)) {
    const packageIds = await collectPackageIdsFromModsFolder(provisioned.modsDir);
    const xml = buildModsConfigXml({
      version: provisioned.rimWorldVersion,
      packageIds,
    });
    await fsp.writeFile(provisioned.modsConfigPath, xml, 'utf-8');
  }

  onProgress?.({ percent: 100, label: 'Migration complete!' });

  return {
    ...provisioned,
    migratedModsCount,
    migratedConfigCount,
    migratedSavesCount,
    migratedScenariosCount,
  };
}

export async function importAndSyncFromRimSort(): Promise<{
  changed: boolean;
  instances: GameInstance[];
  activeInstanceId: string;
}> {
  const cfg = await readConfig();
  // Only an explicit RimSort backend may register RimSort's own folders.
  // 'auto' means standalone now, so it must never pull paths that point into
  // RimSort's instance tree.
  if (cfg.instanceBackend !== 'rimsort') {
    const existing = await loadInstancesFromFolder(cfg.instancesFolder);
    return {
      changed: false,
      instances: existing,
      activeInstanceId: cfg.activeInstanceId,
    };
  }

  const snapshot = await readRimSortInstancesSnapshot();
  const existing = await loadInstancesFromFolder(cfg.instancesFolder);
  if (!snapshot) {
    return {
      changed: false,
      instances: existing,
      activeInstanceId: cfg.activeInstanceId,
    };
  }

  let changed = false;
  const nextInstances = [...existing];
  const now = new Date().toISOString();

  for (const rsInst of snapshot.instances) {
    // RimSort's own settings can still store the old folder name after RIMU
    // renamed the folder; import the RIMU path so the instance is usable.
    const localFolder =
      remapLegacyPathIfUsable(rsInst.localFolder) ?? rsInst.localFolder;
    const configFolder = rsInst.configFolder
      ? remapLegacyPathIfUsable(rsInst.configFolder) ?? rsInst.configFolder
      : '';
    const modsFolderPath = path.resolve(localFolder);
    const modsConfigPath = configFolder
      ? path.join(path.resolve(configFolder), 'ModsConfig.xml')
      : '';

    const matchIdx = nextInstances.findIndex(
      (i) =>
        i.name.toLowerCase() === rsInst.name.toLowerCase() ||
        path.resolve(i.modsFolderPath).toLowerCase() ===
          modsFolderPath.toLowerCase()
    );

    if (matchIdx === -1) {
      const safeSlug = sanitizeFolderSegment(rsInst.name);
      nextInstances.push({
        id: `${safeSlug.toLowerCase()}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: rsInst.name,
        modsFolderPath,
        modsConfigPath,
        description: 'Imported from RimSort',
        createdAt: now,
        updatedAt: now,
      });
      changed = true;
    }
  }

  if (changed) {
    await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
  }

  let nextActiveId = cfg.activeInstanceId;
  if (snapshot.currentInstance) {
    const activeMatch = nextInstances.find(
      (i) => i.name.toLowerCase() === snapshot.currentInstance.toLowerCase()
    );
    if (activeMatch && activeMatch.id !== cfg.activeInstanceId) {
      nextActiveId = activeMatch.id;
      changed = true;
      await writeConfig({
        ...cfg,
        activeInstanceId: nextActiveId,
        instanceMode: true,
      });
    }
  }

  return {
    changed,
    instances: nextInstances,
    activeInstanceId: nextActiveId,
  };
}
