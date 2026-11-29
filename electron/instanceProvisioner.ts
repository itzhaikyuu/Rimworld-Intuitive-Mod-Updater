import fs from 'node:fs';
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
import {
  loadInstancesFromFolder,
  sanitizeFolderSegment,
  saveInstancesToFolder,
} from './instances';
import { readModAboutXml } from './mods';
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

export type InstanceBackend = 'rimsort' | 'rimpy' | 'standalone';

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
  if (process.platform === 'win32') {
    return [
      'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld',
      'C:\\Program Files\\Steam\\steamapps\\common\\RimWorld',
      'D:\\SteamLibrary\\steamapps\\common\\RimWorld',
      'E:\\SteamLibrary\\steamapps\\common\\RimWorld',
      'F:\\SteamLibrary\\steamapps\\common\\RimWorld',
    ];
  }
  if (process.platform === 'darwin') {
    return [
      path.join(
        os.homedir(),
        'Library',
        'Application Support',
        'Steam',
        'steamapps',
        'common',
        'RimWorld',
        'RimWorldMac.app'
      ),
      '/Applications/RimWorldMac.app',
    ];
  }
  return [
    path.join(
      os.homedir(),
      '.local',
      'share',
      'Steam',
      'steamapps',
      'common',
      'RimWorld'
    ),
    path.join(os.homedir(), '.steam', 'steam', 'steamapps', 'common', 'RimWorld'),
  ];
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
  let version = DEFAULT_RIMWORLD_VERSION;

  for (const candidate of gameCandidates) {
    if (!candidate) continue;
    try {
      const versionFile = path.join(candidate, 'Version.txt');
      if (fs.existsSync(versionFile) && fs.statSync(versionFile).isFile()) {
        gameFolder = candidate;
        const rawVer = (await fsp.readFile(versionFile, 'utf-8')).trim();
        if (rawVer) {
          version = rawVer.split(/\r?\n/)[0].trim() || DEFAULT_RIMWORLD_VERSION;
        }
        break;
      }
      const winExe = path.join(candidate, 'RimWorldWin64.exe');
      if (fs.existsSync(winExe)) {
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
  const version = params.version.trim() || DEFAULT_RIMWORLD_VERSION;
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

async function copyModsBetweenFolders(
  sourceDir: string,
  targetModsDir: string
): Promise<void> {
  if (!fs.existsSync(sourceDir)) return;
  const resolvedSrc = path.resolve(sourceDir);
  const resolvedDest = path.resolve(targetModsDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) return;

  const entries = await fsp.readdir(resolvedSrc, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.')) continue;
    const srcMod = path.join(resolvedSrc, entry.name);
    const destMod = path.join(resolvedDest, entry.name);
    if (!fs.existsSync(path.join(srcMod, 'About', 'About.xml'))) continue;
    await fsp.cp(srcMod, destMod, {
      recursive: true,
      force: true,
      dereference: true,
    });
  }
}

export async function provisionInstance(
  input: ProvisionInstanceInput
): Promise<ProvisionInstanceResult> {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Instance name cannot be empty.');
  }

  const cfg = await readConfig();
  const rimsortDetection = await detectRimSort();

  const requestedBackend = input.backend ?? cfg.instanceBackend ?? 'auto';
  const backend: InstanceBackend =
    requestedBackend === 'standalone'
      ? 'standalone'
      : requestedBackend === 'rimpy'
        ? 'rimpy'
        : requestedBackend === 'rimsort' || rimsortDetection.present
          ? 'rimsort'
          : 'standalone';

  const standaloneRoot =
    cfg.instancesFolder?.trim() || path.join(getUserDataDir(), 'instances');
  const instancesBaseDir =
    backend === 'rimsort' ? rimsortDetection.instancesDir : standaloneRoot;

  const safeFolder = sanitizeFolderSegment(name);
  const instanceRoot = path.join(instancesBaseDir, safeFolder);
  const modsDir = path.join(instanceRoot, 'Mods');
  const saveDataDir = path.join(instanceRoot, 'SaveData');
  const configDir = path.join(saveDataDir, 'Config');
  const savesDir = path.join(saveDataDir, 'Saves');
  const modsConfigPath = path.join(configDir, 'ModsConfig.xml');

  await ensureDir(modsDir);
  await ensureDir(configDir);
  await ensureDir(savesDir);

  if (input.copySourceMods && input.sourceModsFolder) {
    await copyModsBetweenFolders(input.sourceModsFolder, modsDir);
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
  } else if (backend === 'rimpy') {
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
  const existingInstances = await loadInstancesFromFolder(cfg.instancesFolder);
  const now = new Date().toISOString();
  const existingMatch = existingInstances.find(
    (inst) =>
      inst.name.toLowerCase() === name.toLowerCase() ||
      path.resolve(inst.modsFolderPath).toLowerCase() ===
        path.resolve(modsDir).toLowerCase()
  );

  let targetInstance: GameInstance;
  let nextInstances: GameInstance[];

  if (existingMatch) {
    targetInstance = {
      ...existingMatch,
      name,
      modsFolderPath: modsDir,
      modsConfigPath,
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
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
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
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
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
  return path.join(
    os.homedir(),
    '.config',
    'unity3d',
    'Ludeon Studios',
    'RimWorld by Ludeon Studios'
  );
}

async function copyDirectoryContents(
  srcDir: string,
  destDir: string
): Promise<number> {
  if (!fs.existsSync(srcDir)) return 0;
  const resolvedSrc = path.resolve(srcDir);
  const resolvedDest = path.resolve(destDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) return 0;

  await ensureDir(resolvedDest);
  const entries = await fsp.readdir(resolvedSrc, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(resolvedSrc, entry.name);
    const destPath = path.join(resolvedDest, entry.name);
    await fsp.cp(srcPath, destPath, { recursive: true, force: true });
    count += 1;
  }
  return count;
}

export interface MigrateSingleInstallInput {
  name?: string;
  existingInstanceId?: string;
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
}

export async function migrateSingleInstallToInstance(
  input: MigrateSingleInstallInput = {},
  onProgress?: (ev: MigrateProgressEvent) => void
): Promise<MigrateSingleInstallResult> {
  const cfg = await readConfig();
  let instanceName = input.name?.trim() || 'Migrated RimWorld';
  if (input.existingInstanceId) {
    const existingList = await loadInstancesFromFolder(cfg.instancesFolder);
    const match = existingList.find((i) => i.id === input.existingInstanceId);
    if (match) {
      instanceName = match.name;
    }
  }

  const defaultSaveDataDir = getDefaultRimWorldSaveDataDir();
  const sourceConfigDir = cfg.modsConfigPath
    ? path.dirname(path.resolve(cfg.modsConfigPath))
    : path.join(defaultSaveDataDir, 'Config');
  const sourceSavesDir = path.join(defaultSaveDataDir, 'Saves');

  onProgress?.({ percent: 15, label: `Preparing instance "${instanceName}"...` });

  const provisioned = await provisionInstance({
    name: instanceName,
    description: 'Migrated from single-install RimWorld setup',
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
  };
}

export async function importAndSyncFromRimSort(): Promise<{
  changed: boolean;
  instances: GameInstance[];
  activeInstanceId: string;
}> {
  const cfg = await readConfig();
  if (cfg.instanceBackend === 'standalone' || cfg.instanceBackend === 'rimpy') {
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
    const modsFolderPath = path.resolve(rsInst.localFolder);
    const modsConfigPath = rsInst.configFolder
      ? path.join(path.resolve(rsInst.configFolder), 'ModsConfig.xml')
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
