import fs from 'node:fs';
import path from 'node:path';

/**
 * Instances created by `migrateSingleInstallToInstance` say so in their
 * description. Older builds used the same wording, so this still finds users
 * who migrated before custom scenarios were copied.
 */
export function isMigratedInstanceDescription(
  description: string | undefined
): boolean {
  return (description ?? '')
    .trim()
    .toLowerCase()
    .startsWith('migrated from single-install');
}

/**
 * The `<instanceRoot>/SaveData` folder for an instance, derived from its
 * ModsConfig path. Instances without one fall back to the Mods folder layout
 * the provisioner creates (`<instanceRoot>/Mods`).
 */
export function resolveInstanceSaveDataDir(instance: {
  modsConfigPath?: string;
  modsFolderPath: string;
}): string {
  const configPath = instance.modsConfigPath?.trim();
  if (configPath) {
    return path.dirname(path.dirname(path.resolve(configPath)));
  }
  const modsDir = path.resolve(instance.modsFolderPath);
  return path.basename(modsDir).toLowerCase() === 'mods'
    ? path.join(path.dirname(modsDir), 'SaveData')
    : path.join(modsDir, 'SaveData');
}

/**
 * RimWorld keeps custom scenarios next to Config/Saves, so the source is the
 * folder the existing config was migrated from. The platform default is only a
 * fallback for a config path that points somewhere unusual.
 */
export function resolveScenariosSourceDir(
  primarySaveDataDir: string,
  fallbackSaveDataDir: string
): string {
  for (const dir of [primarySaveDataDir, fallbackSaveDataDir]) {
    if (!dir) continue;
    const candidate = path.join(dir, 'Scenarios');
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(primarySaveDataDir || fallbackSaveDataDir, 'Scenarios');
}
