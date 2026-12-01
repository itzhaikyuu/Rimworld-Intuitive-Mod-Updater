import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { readConfig, writeConfig } from './config';
import { copyDirectoryContents, copyMissingDirectoryContents } from './dirCopy';
import { loadInstancesFromFolder, saveInstancesToFolder } from './instances';
import {
  getDefaultRimWorldSaveDataDir,
  provisionInstance,
} from './instanceProvisioner';
import { detectRimPy, readRimPyFolders } from './rimpy';
import { getRimSortDataDir, readRimSortInstancesSnapshot } from './rimsort';
import { isRimSortInstanceFolder, resolveRimSortModsFolder } from './sorterPaths';

/**
 * One-time import of another sorting app's setup.
 *
 * Reads RimSort's instance list (and RimPy's single install) and offers each one
 * for import. Nothing is moved or deleted: the other app's folders stay exactly
 * as they are, and RIMU gets its own standalone copy of the mods plus the saves,
 * scenarios and config that belong to that instance.
 */

export interface SorterImportCandidate {
  id: string;
  name: string;
  modsFolder: string;
  instanceRoot: string;
  /** Where this instance's saves/config live, when the other app records it. */
  saveDataFolder: string;
  /** RimSort's per-instance Config folder, used when there is no SaveData. */
  configFolder: string;
  modCount: number;
  hasSaves: boolean;
  hasScenarios: boolean;
  hasConfig: boolean;
}

export interface SorterOldInstance {
  name: string;
  path: string;
  /** RIMU instance that still uses this folder, so it must not be deleted. */
  inUseBy?: string;
}

export interface SorterImportDetection {
  rimSortPresent: boolean;
  rimPyPresent: boolean;
  candidates: SorterImportCandidate[];
  /** RimSort instances RIMU already has, so they aren't offered twice. */
  alreadyImported: number;
  /** Old RimSort instance folders that can be deleted after importing them. */
  oldInstances: SorterOldInstance[];
  /** Explains that RimPy keeps no instance folders to delete. */
  rimPyNote: string;
}

function countFolders(dir: string): number {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory()).length;
  } catch {
    return 0;
  }
}

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function normalizePath(value: string): string {
  return value.trim().replace(/\\/g, '/').toLowerCase();
}

/** True when `child` is `parent` or sits inside it. */
function isInside(parent: string, child: string): boolean {
  const base = normalizePath(parent).replace(/\/+$/, '');
  const target = normalizePath(child);
  return target === base || target.startsWith(`${base}/`);
}

/** Existing RIMU instances, used to avoid offering the same setup twice. */
async function loadOwnInstances() {
  try {
    const cfg = await readConfig();
    return await loadInstancesFromFolder(cfg.instancesFolder);
  } catch {
    return [];
  }
}

export async function detectSorterImport(
  ownInstances?: { name: string; modsFolderPath: string }[]
): Promise<SorterImportDetection> {
  const [rimsort, rimpy, own, cfg] = await Promise.all([
    readRimSortInstancesSnapshot(),
    detectRimPy(),
    ownInstances ?? loadOwnInstances(),
    readConfig(),
  ]);

  const gameSaveDataFolder = cfg.modsConfigPath
    ? path.dirname(path.dirname(cfg.modsConfigPath))
    : getDefaultRimWorldSaveDataDir();

  const candidates: SorterImportCandidate[] = [];
  const oldInstances: SorterOldInstance[] = [];
  const offeredPaths = new Set<string>();
  let alreadyImported = 0;

  for (const entry of rimsort?.instances ?? []) {
    const modsFolder = resolveRimSortModsFolder(entry.localFolder);
    if (!modsFolder || !isDirectory(modsFolder)) continue;
    const instanceRoot = path.dirname(modsFolder);
    const user = own.find((instance) =>
      isInside(instanceRoot, instance.modsFolderPath)
    );
    oldInstances.push({
      name: entry.name,
      path: instanceRoot,
      inUseBy: user?.name,
    });

    // Only a RIMU-owned copy counts as "already imported". A record that still
    // points at RimSort's folder is a pointer, not an import, so it stays
    // offered (and is upgraded in place when it is imported).
    const owned = own.some(
      (instance) =>
        isInside(cfg.instancesFolder, instance.modsFolderPath) &&
        (normalizePath(instance.modsFolderPath) === normalizePath(modsFolder) ||
          instance.name.trim().toLowerCase() === entry.name.trim().toLowerCase())
    );
    if (owned) {
      alreadyImported += 1;
      continue;
    }
    // RimSort tells the game where saves go via -savedatafolder, but it can
    // name a folder the game never actually used (an instance launched outside
    // RimSort saves to the game's normal folder instead). Trust the recorded
    // path only when it exists; otherwise use the game's real save data folder,
    // where Saves, Scenarios and Config live.
    const recordedSaveData = entry.saveDataFolder;
    const saveDataFolder =
      recordedSaveData && isDirectory(recordedSaveData)
        ? recordedSaveData
        : gameSaveDataFolder;
    const configFolder = isDirectory(path.join(saveDataFolder, 'Config'))
      ? path.join(saveDataFolder, 'Config')
      : entry.configFolder;
    offeredPaths.add(normalizePath(modsFolder));
    candidates.push({
      id: entry.name,
      name: entry.name,
      modsFolder,
      instanceRoot,
      saveDataFolder,
      configFolder,
      modCount: countFolders(modsFolder),
      hasSaves: isDirectory(path.join(saveDataFolder, 'Saves')),
      hasScenarios: isDirectory(path.join(saveDataFolder, 'Scenarios')),
      hasConfig: isDirectory(configFolder),
    });
  }

  // RimPy has no instances: its config.ini names the folder it edits, so read
  // that first and fall back to RIMU's own setting only when RimPy has nothing
  // usable recorded.
  const rimpyFolders = rimpy.present
    ? await readRimPyFolders(rimpy.dataDir).catch(() => ({
        local: '',
        config: '',
        game: '',
      }))
    : { local: '', config: '', game: '' };
  const rimpyModsFolder =
    [rimpyFolders.local, cfg.modsFolderPath].find(
      (candidate) => candidate && isDirectory(candidate)
    ) ?? '';

  if (rimpy.present && rimpyModsFolder) {
    const modsFolder = rimpyModsFolder;
    const modCount = countFolders(modsFolder);
    const samePath = offeredPaths.has(normalizePath(modsFolder));
    const alreadyOwned = own.some(
      (instance) =>
        isInside(cfg.instancesFolder, instance.modsFolderPath) &&
        normalizePath(instance.modsFolderPath) === normalizePath(modsFolder)
    );
    if (modCount > 0 && !samePath && !alreadyOwned) {
      const instanceRoot = path.dirname(modsFolder);
      // RimPy's `config` folder is the Config folder the game reads, so the
      // save data lives one level above its parent.
      const rimPyConfigFolder = rimpyFolders.config;
      const configFolder = rimPyConfigFolder
        ? path.basename(rimPyConfigFolder).toLowerCase() === 'config'
          ? rimPyConfigFolder
          : path.join(rimPyConfigFolder, 'Config')
        : cfg.modsConfigPath
          ? path.dirname(cfg.modsConfigPath)
          : '';
      const saveDataFolder = configFolder
        ? path.dirname(configFolder)
        : instanceRoot;
      candidates.push({
        id: 'RimPy game install',
        name: 'RimPy — the game’s own Mods folder',
        modsFolder,
        instanceRoot,
        saveDataFolder,
        configFolder,
        modCount,
        hasSaves: isDirectory(path.join(saveDataFolder, 'Saves')),
        hasScenarios: isDirectory(path.join(saveDataFolder, 'Scenarios')),
        hasConfig: Boolean(configFolder) && isDirectory(configFolder),
      });
    }
  }

  return {
    rimSortPresent: Boolean(rimsort),
    rimPyPresent: rimpy.present,
    candidates,
    alreadyImported,
    oldInstances,
    rimPyNote:
      'RimPy keeps no instance folders of its own — it edits the game’s Mods folder directly, so there is nothing of RimPy’s to remove.',
  };
}

export interface SorterImportOutcome {
  name: string;
  mods: number;
  instanceId?: string;
  error?: string;
}

export interface SorterImportProgress {
  percent: number;
  label: string;
}

export async function importSorterSetup(
  names: string[],
  onProgress?: (event: SorterImportProgress) => void
): Promise<{
  imported: SorterImportOutcome[];
  failed: SorterImportOutcome[];
}> {
  const detection = await detectSorterImport();
  const wanted = new Set(names);
  const chosen = detection.candidates.filter((c) => wanted.has(c.id));

  const imported: SorterImportOutcome[] = [];
  const failed: SorterImportOutcome[] = [];

  for (const [index, candidate] of chosen.entries()) {
    // Copying a whole Mods folder takes minutes on a modded install, so report
    // per mod instead of leaving one static "Importing…" label on screen.
    const report = (done: number, total: number, current: string) => {
      const within = total > 0 ? done / total : 0;
      onProgress?.({
        percent: Math.round(((index + within) / chosen.length) * 100),
        label:
          done > 0 && total > 0
            ? `Copying ${candidate.name}: ${current} (${done}/${total} mods)`
            : `Preparing ${candidate.name} (${index + 1}/${chosen.length})…`,
      });
    };

    try {
      report(0, 0, '');
      const result = await provisionInstance(
        {
          name: candidate.name,
          sourceModsFolder: candidate.modsFolder,
          copySourceMods: true,
          backend: 'standalone',
          setActive: false,
        },
        { onCopyProgress: report }
      );

      // The instance's own saves, scenarios and config (including its load
      // order) come along, so the imported instance opens exactly as it used to.
      const targetSaveData = path.dirname(result.savesDir);
      if (isDirectory(candidate.saveDataFolder)) {
        await copyDirectoryContents(candidate.saveDataFolder, targetSaveData);
      }
      // No SaveData folder to copy from (e.g. RimSort kept the game's global
      // config): still bring the load order across.
      const targetConfig = path.join(targetSaveData, 'Config');
      if (
        isDirectory(candidate.configFolder) &&
        !fs.existsSync(path.join(targetConfig, 'ModsConfig.xml'))
      ) {
        await copyDirectoryContents(candidate.configFolder, targetConfig);
      }
      // Some layouts keep Saves/Scenarios/Config beside the Mods folder instead
      // of inside SaveData. Copy whatever is missing, never overwriting.
      const extras: { src: string; dest: string }[] = [
        {
          src: path.join(candidate.instanceRoot, 'Saves'),
          dest: path.join(targetSaveData, 'Saves'),
        },
        {
          src: path.join(candidate.instanceRoot, 'Scenarios'),
          dest: path.join(targetSaveData, 'Scenarios'),
        },
        {
          src: path.join(candidate.instanceRoot, 'Config'),
          dest: targetConfig,
        },
      ];
      for (const extra of extras) {
        if (!isDirectory(extra.src)) continue;
        await copyMissingDirectoryContents(extra.src, extra.dest);
      }

      // An older RIMU record with the same name may still point into RimSort's
      // folder. Importing the real setup should replace that pointer instead of
      // leaving two instances that claim the same mod list.
      const cfg = await readConfig();
      const all = await loadInstancesFromFolder(cfg.instancesFolder);
      const pointer = all.find(
        (instance) =>
          instance.id !== result.instance.id &&
          instance.name.trim().toLowerCase() ===
            candidate.name.trim().toLowerCase() &&
          !isInside(cfg.instancesFolder, instance.modsFolderPath)
      );
      let importedId = result.instance.id;
      if (pointer) {
        const now = new Date().toISOString();
        const next = all
          .filter((instance) => instance.id !== result.instance.id)
          .map((instance) =>
            instance.id === pointer.id
              ? {
                  ...instance,
                  modsFolderPath: result.instance.modsFolderPath,
                  modsConfigPath: result.instance.modsConfigPath,
                  updatedAt: now,
                }
              : instance
          );
        await saveInstancesToFolder(cfg.instancesFolder, next);
        if (cfg.activeInstanceId === result.instance.id) {
          await writeConfig({ ...cfg, activeInstanceId: pointer.id });
        }
        importedId = pointer.id;
      }

      imported.push({
        name: candidate.name,
        mods: candidate.modCount,
        instanceId: importedId,
      });
    } catch (err) {
      failed.push({
        name: candidate.name,
        mods: 0,
        error: (err as Error).message,
      });
    }
  }

  return { imported, failed };
}

/**
 * Deletes old RimSort instance folders the user asked to remove.
 *
 * Every path is checked to be a direct child of RimSort's `instances` folder, so
 * no other app's data (RIMU's own instances, the game install, RimPy) can be
 * deleted through this call, whatever the caller sends.
 */
export async function deleteSorterInstances(paths: string[]): Promise<{
  deleted: string[];
  failed: { path: string; error: string }[];
}> {
  const dataDir = getRimSortDataDir();
  const deleted: string[] = [];
  const failed: { path: string; error: string }[] = [];

  const own = await loadOwnInstances();

  for (const raw of paths) {
    const target = path.resolve(String(raw));
    if (!isRimSortInstanceFolder(dataDir, target)) {
      failed.push({
        path: target,
        error: 'Not a RimSort instance folder, so it was left alone.',
      });
      continue;
    }
    // A RIMU instance that still points into this folder would lose its mods.
    const user = own.find((instance) => isInside(target, instance.modsFolderPath));
    if (user) {
      failed.push({
        path: target,
        error: `RIMU instance "${user.name}" still points at this folder, so it was left alone. Import that setup first.`,
      });
      continue;
    }
    try {
      await fsp.rm(target, { recursive: true, force: true });
      deleted.push(target);
    } catch (err) {
      failed.push({ path: target, error: (err as Error).message });
    }
  }

  return { deleted, failed };
}
