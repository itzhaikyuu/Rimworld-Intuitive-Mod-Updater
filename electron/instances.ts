import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { GameInstance } from '../src/types/mods';
import {
  ensureDir,
  getUserDataDir,
  readConfig,
  resolveRimWorldModsFolder,
  type StoredAppConfig,
  writeConfig,
} from './config';
import { remapLegacyPathIfUsable } from './legacyNames';
import { pickBackendInstances } from './instancesView';
import {
  buildInstanceConfigXml,
  planInstanceConfigRepair,
} from './instanceConfigPath';
import { readLoadOrderHistory } from './loadOrderHistory';
import { readInstancesFile, writeInstancesFile } from './instancesFile';
import {
  findRimSortExecutable,
  getRimSortDataDir,
  readRimSortInstancesSnapshot,
  resolveRimSortInstancesDir,
  removeInstanceFromRimSortSettings,
} from './rimsort';

function getInstancesFilePath(instancesFolder: string): string {
  return path.join(instancesFolder, 'instances.json');
}

export function sanitizeFolderSegment(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `instance-${Date.now()}`;
}

export async function loadInstancesFromFolder(
  instancesFolder: string
): Promise<GameInstance[]> {
  // Read-only: a folder is only created once the user actually makes an
  // instance, so a first launch in single-install mode leaves no RIMU folder
  // behind in Documents. A damaged list is recovered, never dropped.
  const filePath = getInstancesFilePath(instancesFolder);
  if (!fs.existsSync(filePath)) {
    return [];
  }
  return readInstancesFile(filePath);
}

export async function saveInstancesToFolder(
  instancesFolder: string,
  instances: GameInstance[]
): Promise<void> {
  await ensureDir(instancesFolder);
  // Queued, atomic, and the previous good list is kept as instances.json.bak.
  await writeInstancesFile(getInstancesFilePath(instancesFolder), instances);
}

/**
 * Rewrites saved paths that still use an old app folder name (e.g.
 * `Documents\RimWorld Mod Updater\Instances`) to the RIMU name, after
 * `migrateLegacyNameFolders` moved the folder.
 *
 * A path is only rewritten when the RIMU location is usable, or when the old
 * location is gone for good, so a failed rename can never make instances
 * disappear.
 */
export async function repairLegacyNamePaths(): Promise<{
  repairedPaths: number;
}> {
  const cfg = await readConfig();

  let repairedPaths = 0;
  const nextCfg: StoredAppConfig = { ...cfg };

  const mappedInstancesFolder = remapLegacyPathIfUsable(cfg.instancesFolder);
  // Never switch to a folder without instances.json while the old folder still
  // has one; that would make every instance disappear from the app.
  const oldHasInstanceList = fs.existsSync(
    path.join(cfg.instancesFolder, 'instances.json')
  );
  const newHasInstanceList = Boolean(
    mappedInstancesFolder &&
      fs.existsSync(path.join(mappedInstancesFolder, 'instances.json'))
  );
  if (
    mappedInstancesFolder &&
    (!oldHasInstanceList || newHasInstanceList)
  ) {
    nextCfg.instancesFolder = mappedInstancesFolder;
    repairedPaths += 1;
  }

  const mappedModsFolder = remapLegacyPathIfUsable(cfg.modsFolderPath);
  if (mappedModsFolder) {
    nextCfg.modsFolderPath = mappedModsFolder;
    repairedPaths += 1;
  }

  const mappedModsConfig = cfg.modsConfigPath
    ? remapLegacyPathIfUsable(cfg.modsConfigPath)
    : null;
  if (mappedModsConfig) {
    nextCfg.modsConfigPath = mappedModsConfig;
    repairedPaths += 1;
  }

  const instances = await loadInstancesFromFolder(nextCfg.instancesFolder);
  let instancesChanged = false;
  const now = new Date().toISOString();

  const nextInstances = instances.map((instance) => {
    const mappedMods = remapLegacyPathIfUsable(instance.modsFolderPath);
    const mappedConfig = instance.modsConfigPath
      ? remapLegacyPathIfUsable(instance.modsConfigPath)
      : null;
    if (!mappedMods && !mappedConfig) return instance;

    instancesChanged = true;
    repairedPaths += (mappedMods ? 1 : 0) + (mappedConfig ? 1 : 0);
    return {
      ...instance,
      modsFolderPath: mappedMods ?? instance.modsFolderPath,
      modsConfigPath: mappedConfig ?? instance.modsConfigPath,
      updatedAt: now,
    };
  });

  if (
    nextCfg.instancesFolder !== cfg.instancesFolder ||
    nextCfg.modsFolderPath !== cfg.modsFolderPath ||
    nextCfg.modsConfigPath !== cfg.modsConfigPath
  ) {
    await writeConfig(nextCfg);
  }
  if (instancesChanged) {
    await saveInstancesToFolder(nextCfg.instancesFolder, nextInstances);
  }

  return { repairedPaths };
}


/**
 * Builds the missing ModsConfig.xml for one repaired instance.
 *
 * The other instance's file is only a template for the surrounding XML. The
 * enabled list comes from this instance's own newest load-order history, so a
 * repaired instance never starts with another instance's mods switched on.
 * With no history the list is left empty: the user turns mods on in RIMU.
 */
async function writeRepairedInstanceConfig(
  instance: GameInstance,
  targetPath: string,
  templateFrom: string | null,
  historyDir: string
): Promise<void> {
  if (fs.existsSync(targetPath) || !templateFrom) return;
  const template = fs.readFileSync(templateFrom, 'utf-8');
  // Newest entry first: this is the list this instance itself last had.
  const history = await readLoadOrderHistory(historyDir, instance.id);
  const ids = history[0]?.ids ?? [];
  const xml = buildInstanceConfigXml(template, ids);
  if (!xml) return;
  fs.writeFileSync(targetPath, xml, 'utf-8');
}

/**
 * Repairs every saved instance whose ModsConfig.xml sits in the wrong folder.
 * Runs at startup so an affected user is fixed without touching anything.
 */
export async function repairInstanceConfigPaths(): Promise<{
  repaired: number;
}> {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  if (instances.length === 0) return { repaired: 0 };

  const now = new Date().toISOString();
  const historyDir = getUserDataDir();
  let repaired = 0;
  const nextInstances: GameInstance[] = [];

  for (const instance of instances) {
    const plan = planInstanceConfigRepair(instance, cfg.instancesFolder);
    if (!plan) {
      nextInstances.push(instance);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(plan.modsConfigPath), { recursive: true });
      await writeRepairedInstanceConfig(
        instance,
        plan.modsConfigPath,
        plan.templateFrom,
        historyDir
      );
    } catch {
      // A locked or read-only folder keeps the old value; the next run retries.
      nextInstances.push(instance);
      continue;
    }
    repaired += 1;
    nextInstances.push({
      ...instance,
      modsConfigPath: plan.modsConfigPath,
      updatedAt: now,
    });
  }

  if (repaired > 0) {
    await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
    console.log(
      `[instances] Repaired the ModsConfig.xml path of ${repaired} instance(s)`
    );
  }
  return { repaired };
}

/**
 * Where the instances of the selected manager live.
 *
 * RIMU and RimPy use RIMU's own instances folder. RimSort uses the folder it
 * provisions into, so its tab shows the instances RimSort itself knows about.
 */
export async function resolveBackendInstancesFolder(
  cfg: StoredAppConfig
): Promise<{ folder: string; backend: 'standalone' | 'rimsort' | 'rimpy' }> {
  const backend =
    cfg.instanceBackend === 'rimsort' || cfg.instanceBackend === 'rimpy'
      ? cfg.instanceBackend
      : 'standalone';
  if (backend !== 'rimsort') return { folder: cfg.instancesFolder, backend };

  const dataDir = getRimSortDataDir();
  const settingsJsonPath = path.join(dataDir, 'settings.json');
  const instancesDir = await resolveRimSortInstancesDir(dataDir, settingsJsonPath);
  const present =
    fs.existsSync(settingsJsonPath) ||
    fs.existsSync(instancesDir) ||
    Boolean(findRimSortExecutable());
  if (!present) {
    return { folder: cfg.instancesFolder, backend: 'standalone' };
  }
  return { folder: instancesDir, backend };
}

export async function loadBackendInstances(cfg: StoredAppConfig): Promise<{
  instances: GameInstance[];
  folder: string;
  backend: 'standalone' | 'rimsort' | 'rimpy';
}> {
  const { folder, backend } = await resolveBackendInstancesFolder(cfg);
  const own = await loadInstancesFromFolder(cfg.instancesFolder);
  const snapshot = backend === 'rimsort' ? await readRimSortInstancesSnapshot() : null;

  return {
    folder,
    backend,
    instances: pickBackendInstances({
      own,
      folder,
      backend,
      rimSortEntries: snapshot?.instances ?? [],
    }),
  };
}

export { isInsideFolder, pickBackendInstances } from './instancesView';
export type { RimSortInstanceView } from './instancesView';

export async function listInstances(): Promise<{
  instancesFolder: string;
  instanceMode: boolean;
  activeInstanceId: string;
  instances: GameInstance[];
  activeInstance: GameInstance | null;
}> {
  const cfg = await readConfig();
  const { instances, folder } = await loadBackendInstances(cfg);
  const activeInstance =
    instances.find((i) => i.id === cfg.activeInstanceId) ??
    instances[0] ??
    null;

  if (activeInstance && activeInstance.id !== cfg.activeInstanceId) {
    await writeConfig({ ...cfg, activeInstanceId: activeInstance.id });
  }

  return {
    instancesFolder: folder,
    instanceMode: cfg.instanceMode,
    activeInstanceId: activeInstance?.id ?? '',
    instances,
    activeInstance,
  };
}

export async function createInstance(input: {
  name: string;
  modsFolderPath?: string;
  modsConfigPath?: string;
  description?: string;
  setActive?: boolean;
}): Promise<{ instance: GameInstance; instances: GameInstance[]; activeInstanceId: string }> {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Instance name cannot be empty.');
  }

  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);

  const safeSlug = sanitizeFolderSegment(name);
  const id = `${safeSlug.toLowerCase()}-${Date.now().toString(36)}`;

  const { folder: backendFolder } = await resolveBackendInstancesFolder(cfg);
  let modsFolderPath = input.modsFolderPath?.trim() || '';
  if (!modsFolderPath) {
    modsFolderPath = path.join(backendFolder, safeSlug, 'Mods');
  } else {
    const resolved = await resolveRimWorldModsFolder(modsFolderPath);
    modsFolderPath = resolved.resolvedPath;
  }
  await ensureDir(modsFolderPath);

  const now = new Date().toISOString();
  const newInstance: GameInstance = {
    id,
    name,
    modsFolderPath,
    modsConfigPath: input.modsConfigPath?.trim() || '',
    description: input.description?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  const nextInstances = [...instances, newInstance];
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);

  const shouldActivate =
    input.setActive === true || !cfg.activeInstanceId || instances.length === 0;
  const nextActiveId = shouldActivate ? newInstance.id : cfg.activeInstanceId;
  if (nextActiveId !== cfg.activeInstanceId) {
    await writeConfig({ ...cfg, activeInstanceId: nextActiveId });
  }

  return {
    instance: newInstance,
    instances: nextInstances,
    activeInstanceId: nextActiveId,
  };
}

export async function updateInstance(input: {
  id: string;
  name?: string;
  modsFolderPath?: string;
  modsConfigPath?: string;
  description?: string;
}): Promise<{ instance: GameInstance; instances: GameInstance[] }> {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const idx = instances.findIndex((i) => i.id === input.id);
  if (idx === -1) {
    throw new Error('Instance not found.');
  }

  const existing = instances[idx];
  const nextName =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim()
      : existing.name;

  let nextModsFolder = existing.modsFolderPath;
  let folderChanged = false;
  if (typeof input.modsFolderPath === 'string' && input.modsFolderPath.trim()) {
    const resolved = await resolveRimWorldModsFolder(input.modsFolderPath);
    nextModsFolder = resolved.resolvedPath;
    folderChanged = true;
    await ensureDir(nextModsFolder);
  }

  const updated: GameInstance = {
    ...existing,
    name: nextName,
    modsFolderPath: nextModsFolder,
    // Pointing a shared instance at its own folder makes it an ordinary one.
    sharedMods: folderChanged ? undefined : existing.sharedMods,
    modsConfigPath:
      typeof input.modsConfigPath === 'string'
        ? input.modsConfigPath.trim()
        : existing.modsConfigPath,
    description:
      typeof input.description === 'string'
        ? input.description.trim()
        : existing.description,
    updatedAt: new Date().toISOString(),
  };

  const nextInstances = [...instances];
  nextInstances[idx] = updated;
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);

  return { instance: updated, instances: nextInstances };
}

export async function deleteInstance(
  id: string,
  options?: { deleteFolder?: boolean }
): Promise<{
  instances: GameInstance[];
  activeInstanceId: string;
  /** Root of an isolated instance folder, when there is one. */
  folderPath?: string;
  removedFolder: boolean;
}> {
  const cfg = await readConfig();
  const own = await loadInstancesFromFolder(cfg.instancesFolder);
  const target =
    own.find((i) => i.id === id) ??
    (await loadBackendInstances(cfg)).instances.find((i) => i.id === id);
  const nextInstances = own.filter((i) => i.id !== id);
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);

  let folderPath: string | undefined;
  let removedFolder = false;

  if (target) {
    await removeInstanceFromRimSortSettings(target.name).catch(() => {});

    // Removing the instance only unregisters it. Deleting its folder (mods,
    // ModsConfig, saves) is a separate, explicitly requested action so a
    // mis-click can never wipe a mod list.
    try {
      const modsDir = path.resolve(target.modsFolderPath);
      const instanceRoot = path.dirname(modsDir);
      const isIsolatedInstance =
        path.basename(modsDir).toLowerCase() === 'mods' &&
        path.basename(path.dirname(instanceRoot)).toLowerCase() === 'instances' &&
        modsDir.toLowerCase() !== path.resolve(cfg.modsFolderPath).toLowerCase();
      if (isIsolatedInstance) {
        folderPath = instanceRoot;
        if (options?.deleteFolder && fs.existsSync(instanceRoot)) {
          await fsp.rm(instanceRoot, { recursive: true, force: true });
          removedFolder = true;
        }
      }
    } catch {
      // ignore if locked by another running app
    }
  }

  const visible = (await loadBackendInstances(cfg)).instances;
  let nextActiveId = cfg.activeInstanceId;
  if (cfg.activeInstanceId === id) {
    nextActiveId = visible[0]?.id ?? '';
    await writeConfig({ ...cfg, activeInstanceId: nextActiveId });
  }

  return {
    instances: visible,
    activeInstanceId: nextActiveId,
    folderPath,
    removedFolder,
  };
}

export async function setActiveInstance(
  id: string
): Promise<{ activeInstance: GameInstance | null; activeInstanceId: string }> {
  const cfg = await readConfig();
  const instances = (await loadBackendInstances(cfg)).instances;
  const target = instances.find((i) => i.id === id) ?? null;
  if (!target) {
    throw new Error('Selected instance does not exist.');
  }
  await writeConfig({ ...cfg, activeInstanceId: target.id });
  return {
    activeInstance: target,
    activeInstanceId: target.id,
  };
}

export async function resolveEffectivePaths(
  cfgOverride?: StoredAppConfig,
  // A reader that only wants to know where the paths are must not make them:
  // opening a Workshop page should never provision an instance's Mods folder.
  options: { createDirs?: boolean } = {}
): Promise<{
  modsFolderPath: string;
  modsConfigPath: string;
  activeInstance: GameInstance | null;
}> {
  const createDirs = options.createDirs !== false;
  const cfg = cfgOverride ?? (await readConfig());
  if (cfg.instanceMode) {
    const instances = (await loadBackendInstances(cfg)).instances;
    const active =
      instances.find((i) => i.id === cfg.activeInstanceId) ??
      instances[0] ??
      null;
    if (active) {
      if (createDirs) await ensureDir(active.modsFolderPath);
      return {
        modsFolderPath: active.modsFolderPath,
        modsConfigPath: active.modsConfigPath || cfg.modsConfigPath,
        activeInstance: active,
      };
    }
  }
  if (createDirs) await ensureDir(cfg.modsFolderPath);
  return {
    modsFolderPath: cfg.modsFolderPath,
    modsConfigPath: cfg.modsConfigPath,
    activeInstance: null,
  };
}
