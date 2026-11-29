import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { GameInstance } from '../src/types/mods';
import {
  ensureDir,
  readConfig,
  resolveRimWorldModsFolder,
  type StoredAppConfig,
  writeConfig,
} from './config';
import { removeInstanceFromRimSortSettings } from './rimsort';

interface InstancesFileShape {
  instances: GameInstance[];
}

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
  await ensureDir(instancesFolder);
  const filePath = getInstancesFilePath(instancesFolder);
  if (!fs.existsSync(filePath)) {
    return [];
  }
  try {
    const raw = await fsp.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<InstancesFileShape>;
    if (!Array.isArray(parsed.instances)) return [];
    return parsed.instances.filter(
      (item): item is GameInstance =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.modsFolderPath === 'string'
    );
  } catch {
    return [];
  }
}

export async function saveInstancesToFolder(
  instancesFolder: string,
  instances: GameInstance[]
): Promise<void> {
  await ensureDir(instancesFolder);
  const filePath = getInstancesFilePath(instancesFolder);
  const payload: InstancesFileShape = { instances };
  await fsp.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8');
}

export async function listInstances(): Promise<{
  instancesFolder: string;
  instanceMode: boolean;
  activeInstanceId: string;
  instances: GameInstance[];
  activeInstance: GameInstance | null;
}> {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const activeInstance =
    instances.find((i) => i.id === cfg.activeInstanceId) ??
    instances[0] ??
    null;

  if (activeInstance && activeInstance.id !== cfg.activeInstanceId) {
    await writeConfig({ ...cfg, activeInstanceId: activeInstance.id });
  }

  return {
    instancesFolder: cfg.instancesFolder,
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

  let modsFolderPath = input.modsFolderPath?.trim() || '';
  if (!modsFolderPath) {
    modsFolderPath = path.join(cfg.instancesFolder, safeSlug, 'Mods');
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
  if (typeof input.modsFolderPath === 'string' && input.modsFolderPath.trim()) {
    const resolved = await resolveRimWorldModsFolder(input.modsFolderPath);
    nextModsFolder = resolved.resolvedPath;
    await ensureDir(nextModsFolder);
  }

  const updated: GameInstance = {
    ...existing,
    name: nextName,
    modsFolderPath: nextModsFolder,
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
  id: string
): Promise<{ instances: GameInstance[]; activeInstanceId: string }> {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const target = instances.find((i) => i.id === id);
  const nextInstances = instances.filter((i) => i.id !== id);
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);

  if (target) {
    await removeInstanceFromRimSortSettings(target.name).catch(() => {});

    // Delete the instance folder on disk if it's an isolated instance directory (not global Mods)
    try {
      const modsDir = path.resolve(target.modsFolderPath);
      const instanceRoot = path.dirname(modsDir);
      const isIsolatedInstance =
        path.basename(modsDir).toLowerCase() === 'mods' &&
        path.basename(path.dirname(instanceRoot)).toLowerCase() === 'instances' &&
        modsDir.toLowerCase() !== path.resolve(cfg.modsFolderPath).toLowerCase();
      if (isIsolatedInstance && fs.existsSync(instanceRoot)) {
        await fsp.rm(instanceRoot, { recursive: true, force: true });
      }
    } catch {
      // ignore if locked by another running app
    }
  }

  let nextActiveId = cfg.activeInstanceId;
  if (cfg.activeInstanceId === id) {
    nextActiveId = nextInstances[0]?.id ?? '';
    await writeConfig({ ...cfg, activeInstanceId: nextActiveId });
  }

  return {
    instances: nextInstances,
    activeInstanceId: nextActiveId,
  };
}

export async function setActiveInstance(
  id: string
): Promise<{ activeInstance: GameInstance | null; activeInstanceId: string }> {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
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

export async function resolveEffectivePaths(cfgOverride?: StoredAppConfig): Promise<{
  modsFolderPath: string;
  modsConfigPath: string;
  activeInstance: GameInstance | null;
}> {
  const cfg = cfgOverride ?? (await readConfig());
  if (cfg.instanceMode) {
    const instances = await loadInstancesFromFolder(cfg.instancesFolder);
    const active =
      instances.find((i) => i.id === cfg.activeInstanceId) ??
      instances[0] ??
      null;
    if (active) {
      await ensureDir(active.modsFolderPath);
      return {
        modsFolderPath: active.modsFolderPath,
        modsConfigPath: active.modsConfigPath || cfg.modsConfigPath,
        activeInstance: active,
      };
    }
  }
  await ensureDir(cfg.modsFolderPath);
  return {
    modsFolderPath: cfg.modsFolderPath,
    modsConfigPath: cfg.modsConfigPath,
    activeInstance: null,
  };
}
