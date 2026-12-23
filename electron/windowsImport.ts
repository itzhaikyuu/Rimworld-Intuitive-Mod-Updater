import fs from 'node:fs';
import path from 'node:path';
import {
  getDefaultConfig,
  getRimWorldPathContext,
  getUserDataDir,
  readConfig,
  writeConfig,
  type StoredAppConfig,
} from './config';
import {
  loadInstancesFromFolder,
  saveInstancesToFolder,
} from './instances';
import {
  isWindowsStylePath,
  remapWindowsPathToLinux,
  sanitizeWindowsPathFields,
  type LinuxPathContext,
} from './windowsPaths';
import type { GameInstance } from '../src/types/mods';

/**
 * Runs once at startup on Linux and macOS, after a user copied their Windows
 * RIMU folders over. config.json and instances.json then still hold `C:\...`
 * paths that do not exist here; this rewrites them to the folders that do.
 *
 * Nothing is rewritten unless the saved path is a Windows path, so a native
 * install is never touched. The untouched config is kept as config.json.bak
 * before the first rewrite.
 */
export async function repairWindowsImportedPaths(): Promise<{
  importedPaths: number;
}> {
  if (process.platform === 'win32') return { importedPaths: 0 };

  const cfg = await readConfig({ sanitizePlatformPaths: false });
  const defaults = getDefaultConfig();

  const sanitized = sanitizeWindowsPathFields(
    cfg,
    getRimWorldPathContext(cfg),
    defaults
  );
  let importedPaths = sanitized.changed;
  const nextCfg: StoredAppConfig = sanitized.fields;
  const ctx: LinuxPathContext = {
    ...getRimWorldPathContext(nextCfg),
    instancesFolder: nextCfg.instancesFolder,
  };

  // Instances listed in the copied instances.json.
  const instances = await loadInstancesFromFolder(nextCfg.instancesFolder);
  let instancesChanged = false;
  const now = new Date().toISOString();
  const nextInstances: GameInstance[] = instances.map((instance) => {
    if (
      !isWindowsStylePath(instance.modsFolderPath) &&
      !isWindowsStylePath(instance.modsConfigPath)
    ) {
      return instance;
    }
    let mappedMods: string | null = null;
    let mappedConfig: string | null = null;
    if (isWindowsStylePath(instance.modsFolderPath)) {
      mappedMods =
        remapWindowsPathToLinux(instance.modsFolderPath, ctx) ??
        // No `Instances` segment to map: fall back to this PC's instance
        // folder under the instance's own name.
        path.join(
          nextCfg.instancesFolder,
          instance.name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-') ||
            instance.id,
          'Mods'
        );
    }
    if (isWindowsStylePath(instance.modsConfigPath)) {
      mappedConfig = remapWindowsPathToLinux(instance.modsConfigPath, ctx);
    }
    instancesChanged = true;
    importedPaths +=
      (mappedMods ? 1 : 0) +
      (mappedConfig ? 1 : 0) +
      (instance.modsConfigPath && !mappedConfig && isWindowsStylePath(instance.modsConfigPath)
        ? 1
        : 0);
    return {
      ...instance,
      modsFolderPath: mappedMods ?? instance.modsFolderPath,
      // An unmappable mods config falls back to auto-detect.
      modsConfigPath: isWindowsStylePath(instance.modsConfigPath)
        ? mappedConfig ?? ''
        : instance.modsConfigPath,
      updatedAt: now,
    };
  });

  if (importedPaths > 0) {
    const configFile = path.join(getUserDataDir(), 'config.json');
    try {
      fs.copyFileSync(configFile, `${configFile}.bak`);
    } catch {
      // No config on disk yet (all defaults); nothing to keep as a backup.
    }
    await writeConfig(nextCfg);
    console.log(
      `[windowsImport] Updated ${importedPaths} saved path(s) from a Windows install to this PC.`
    );
  }
  if (instancesChanged) {
    await saveInstancesToFolder(nextCfg.instancesFolder, nextInstances);
  }

  return { importedPaths };
}
