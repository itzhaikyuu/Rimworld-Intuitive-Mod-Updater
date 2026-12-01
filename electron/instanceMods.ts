import fsp from 'node:fs/promises';
import path from 'node:path';
import type { GameInstance } from '../src/types/mods';
import { isConfinedChild } from './aboutXml';
import { readConfig } from './config';
import { copyTreeWithProgress, formatMb, measurePaths } from './fsProgress';
import { listInstances } from './instances';
import { scanModsFolder } from './mods';
import { writeModActiveToModsConfig } from './modsConfigXml';
import type { ProgressReporter } from './transferProgress';

/**
 * Copying mods between instances. Additive only: an existing folder is never
 * touched, so a copy can never downgrade or overwrite a mod already installed.
 */

export interface CopyableMod {
  folder: string;
  name: string;
  packageId: string;
}

export interface CopyableModsResult {
  ok: boolean;
  mods: CopyableMod[];
  error?: string;
}

export interface CopyModsResult {
  ok: boolean;
  copied: string[];
  skipped: string[];
  failed: { folder: string; error: string }[];
  /** Package ids written into the target's ModsConfig.xml. */
  activated: string[];
  activationError?: string;
  error?: string;
}

interface CopyPlanItem {
  folder: string;
  source: string;
  destination: string;
}

async function instanceById(id: string): Promise<GameInstance | null> {
  const { instances } = await listInstances();
  return instances.find((item) => item.id === id) ?? null;
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    return (await fsp.stat(target)).isDirectory();
  } catch {
    return false;
  }
}

async function fileExists(target: string): Promise<boolean> {
  try {
    return (await fsp.stat(target)).isFile();
  } catch {
    return false;
  }
}

/** Mods in one instance, or in the game's Mods folder when no id is given. */
export async function listInstanceMods(
  instanceId?: string
): Promise<CopyableModsResult> {
  try {
    let modsFolderPath: string;
    let modsConfigPath: string;

    if (instanceId) {
      const instance = await instanceById(instanceId);
      if (!instance) return { ok: false, mods: [], error: 'Instance not found.' };
      modsFolderPath = instance.modsFolderPath;
      modsConfigPath = instance.modsConfigPath;
    } else {
      // No instance chosen: the plain RimWorld Mods folder from Settings. Using
      // the effective path here would resolve to the active instance, which is
      // often the copy target itself.
      const cfg = await readConfig();
      modsFolderPath = cfg.modsFolderPath;
      modsConfigPath = cfg.modsConfigPath;
    }

    if (!(await isDirectory(modsFolderPath))) {
      return {
        ok: false,
        mods: [],
        error: `The mods folder does not exist: ${modsFolderPath}`,
      };
    }

    const scanned = await scanModsFolder(modsFolderPath, modsConfigPath);
    const mods = scanned
      // Core/DLC come from the game's Data folder and cannot be copied, so they
      // are never offered as copy sources.
      .filter(
        (mod) =>
          !mod.isCore &&
          !mod.isDlc &&
          !mod.folder.includes('/') &&
          !mod.folder.includes('\\')
      )
      .map((mod) => ({
        folder: mod.folder,
        name: mod.name,
        packageId: mod.packageId,
      }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      );

    return { ok: true, mods };
  } catch (err) {
    return { ok: false, mods: [], error: (err as Error).message };
  }
}

export async function copyModsToInstance(
  input: {
    targetInstanceId: string;
    /** Omit to copy from the game's Mods folder. */
    sourceInstanceId?: string;
    folders: string[];
    /** Append the copied mods to the target's ModsConfig.xml. */
    enableInConfig?: boolean;
  },
  onProgress?: ProgressReporter
): Promise<CopyModsResult> {
  const progressKey = `copy:${input.targetInstanceId}`;
  const result: CopyModsResult = {
    ok: false,
    copied: [],
    skipped: [],
    failed: [],
    activated: [],
  };

  try {
    const target = await instanceById(input.targetInstanceId);
    if (!target) return { ...result, error: 'Target instance not found.' };

    let sourceRoot: string;
    if (input.sourceInstanceId) {
      if (input.sourceInstanceId === input.targetInstanceId) {
        return { ...result, error: 'Choose a different source instance.' };
      }
      const source = await instanceById(input.sourceInstanceId);
      if (!source) return { ...result, error: 'Source instance not found.' };
      sourceRoot = source.modsFolderPath;
    } else {
      sourceRoot = (await readConfig()).modsFolderPath;
    }

    if (!(await isDirectory(sourceRoot))) {
      return { ...result, error: `The source mods folder does not exist: ${sourceRoot}` };
    }

    const targetRoot = target.modsFolderPath;
    if (path.resolve(sourceRoot) === path.resolve(targetRoot)) {
      return { ...result, error: 'Source and target are the same folder.' };
    }
    if (!input.folders.length) {
      return { ...result, error: 'Select at least one mod to copy.' };
    }

    await fsp.mkdir(targetRoot, { recursive: true });

    // Validate everything first, so the progress total only covers real work.
    const plan: CopyPlanItem[] = [];
    for (const folder of input.folders) {
      const source = isConfinedChild(sourceRoot, folder);
      const destination = isConfinedChild(targetRoot, folder);
      if (!source || !destination) {
        result.failed.push({ folder, error: 'That is not a mod folder name.' });
      } else if (!(await isDirectory(source))) {
        result.failed.push({ folder, error: 'The source folder no longer exists.' });
      } else if (await isDirectory(destination)) {
        // Never merge into or replace a mod that is already installed.
        result.skipped.push(folder);
      } else {
        plan.push({ folder, source, destination });
      }
    }

    const totalBytes = plan.length
      ? (await measurePaths(plan.map((item) => item.source))).bytes
      : 0;
    onProgress?.({
      key: progressKey,
      phase: 'preparing',
      percent: 0,
      detail: `${plan.length} mod${plan.length === 1 ? '' : 's'} · ${formatMb(totalBytes)}`,
    });

    let copiedBytes = 0;
    let lastReport = 0;
    for (let index = 0; index < plan.length; index += 1) {
      const item = plan[index];
      try {
        await copyTreeWithProgress(item.source, item.destination, (bytes) => {
          copiedBytes += bytes;
          const now = Date.now();
          if (now - lastReport < 150) return;
          lastReport = now;
          onProgress?.({
            key: progressKey,
            phase: 'copying',
            percent:
              totalBytes > 0
                ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100))
                : -1,
            detail: `${index + 1} / ${plan.length} mods · ${formatMb(copiedBytes)}`,
          });
        });
        result.copied.push(item.folder);
      } catch (err) {
        result.failed.push({ folder: item.folder, error: (err as Error).message });
      }
    }

    if (input.enableInConfig && result.copied.length > 0) {
      const configPath = (target.modsConfigPath || '').trim();
      if (!configPath || !(await fileExists(configPath))) {
        result.activationError =
          'The copied mods were not enabled: this instance has no ModsConfig.xml yet. Start RimWorld once with this instance, then enable them in Installed Mods.';
      } else {
        try {
          onProgress?.({
            key: progressKey,
            phase: 'copying',
            percent: 99,
            detail: 'Enabling copied mods…',
          });
          const targetScanned = await scanModsFolder(targetRoot, configPath);
          const byFolder = new Map(
            targetScanned.map((mod) => [mod.folder, mod.packageId])
          );
          for (const folder of result.copied) {
            const packageId = byFolder.get(folder);
            if (!packageId) {
              result.failed.push({
                folder,
                error: 'Copied, but RIMU could not read its packageId to enable it.',
              });
              continue;
            }
            await writeModActiveToModsConfig(configPath, packageId, true);
            result.activated.push(packageId);
          }
        } catch (err) {
          result.activationError = (err as Error).message;
        }
      }
    }

    onProgress?.({
      key: progressKey,
      phase: 'done',
      percent: 100,
      detail: `${result.copied.length} copied`,
    });
    return { ...result, ok: result.failed.length === 0 };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: 'done', percent: 100, detail: '' });
    return { ...result, error: (err as Error).message };
  }
}
