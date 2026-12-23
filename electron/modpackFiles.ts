import { app, dialog } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { findInstalledWorkshopMod, isConfinedChild } from './aboutXml';
import { readConfig } from './config';
import { loadInstancesFromFolder } from './instances';
import {
  buildModsConfigXml,
  migrateSingleInstallToInstance,
  provisionInstance,
} from './instanceProvisioner';
import { listActiveModIds, writeModActiveToModsConfig } from './modsConfigXml';
import {
  MODPACK_EXTENSION,
  buildModpack,
  gameLineOf,
  modpackFileName,
  normalizeSettings,
  orderForInstalled,
  parseModpack,
  serializeModpack,
  type Modpack,
  type ModpackSetting,
} from './modpack';
import { selectModSettingsFiles } from './orphanConfigs';
import {
  findModFolderByPackageId,
  readModAboutXml,
  scanModsFolder,
} from './mods';
import {
  copyAction,
  copyVerdict,
  newestDeclaredLine,
} from '../src/utils/modpackCopyCompat';
import { downloadWorkshopModWithSteamCmd } from './steamcmd';
import { installCollabMod } from './collabMods';

/**
 * Reading and writing `.rimu-modpack` files.
 *
 * Export describes an instance: the Workshop items it uses and their load
 * order. Import creates a fresh instance and pulls those items through the same
 * SteamCMD download the rest of the app uses, then writes the pack's load order.
 * Neither direction moves or deletes an existing folder.
 */

export interface ModpackExportResult {
  ok: boolean;
  path?: string;
  mods?: number;
  /** Mod settings XML files carried inside the pack. */
  settings?: number;
  canceled?: boolean;
  error?: string;
}

/** Reads mod settings XML files from a Config folder for packaging. */
async function readModSettingsForPack(
  configDir: string,
  packageIds: string[],
  modNames: string[]
): Promise<ModpackSetting[]> {
  let files: string[] = [];
  try {
    const entries = await fsp.readdir(configDir, { withFileTypes: true });
    files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
  } catch {
    return [];
  }
  const matched = selectModSettingsFiles(files, packageIds, modNames);
  const settings: ModpackSetting[] = [];
  let total = 0;
  for (const name of matched) {
    try {
      const filePath = path.join(configDir, name);
      const stat = await fsp.stat(filePath);
      if (!stat.isFile() || stat.size === 0 || stat.size > 512_000) continue;
      if (total + stat.size > 4_000_000) break;
      const content = await fsp.readFile(filePath, 'utf-8');
      total += stat.size;
      settings.push({ name, content });
    } catch {
      // One unreadable settings file must not stop the export.
    }
  }
  return normalizeSettings(settings);
}

export async function exportInstanceModpack(
  instanceId: string,
  options?: {
    targetPath?: string;
    /** What the author said about the list, overriding the instance's own. */
    description?: string;
    /** `data:image/...` picture for the list. */
    thumbnail?: string;
  }
): Promise<ModpackExportResult> {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const instance = instances.find((item) => item.id === instanceId);
  if (!instance) return { ok: false, error: 'Instance not found.' };

  let scanned;
  try {
    scanned = await scanModsFolder(
      instance.modsFolderPath,
      instance.modsConfigPath
    );
  } catch (err) {
    return {
      ok: false,
      error: `Could not read this instance's Mods folder: ${(err as Error).message}`,
    };
  }

  const mods = scanned
    .filter(
      (mod) =>
        !mod.isDlc &&
        mod.packageId !== 'ludeon.rimworld' &&
        !mod.folder.startsWith('.')
    )
    .map((mod) => ({
      workshopId: mod.workshopId ?? '',
      packageId: mod.packageId,
      name: mod.name,
    }));
  if (mods.length === 0) {
    return {
      ok: false,
      error: 'This instance has no mods to export yet. Download or copy mods into it first.',
    };
  }

  let loadOrder: string[] = [];
  let gameVersion = '';
  if (instance.modsConfigPath && fs.existsSync(instance.modsConfigPath)) {
    try {
      const xml = await fsp.readFile(instance.modsConfigPath, 'utf-8');
      loadOrder = listActiveModIds(xml);
      gameVersion = xml.match(/<version>([^<]+)<\/version>/i)?.[1]?.trim() ?? '';
    } catch {
      // Fall back to whatever the scan says is enabled.
    }
  }
  if (loadOrder.length === 0) {
    loadOrder = scanned.filter((mod) => mod.enabled).map((mod) => mod.packageId);
  }

  // Mod settings sit next to ModsConfig.xml; only files that match an
  // exported mod travel, so unrelated mods' settings stay on this PC.
  const configDir = instance.modsConfigPath
    ? path.dirname(instance.modsConfigPath)
    : '';
  const settings = configDir
    ? await readModSettingsForPack(
        configDir,
        mods.map((mod) => mod.packageId),
        mods.map((mod) => mod.name)
      )
    : [];

  const pack = buildModpack({
    name: instance.name,
    gameVersion,
    description: options?.description ?? instance.description,
    thumbnail: options?.thumbnail,
    mods,
    loadOrder,
    settings,
  });

  // The e2e harness passes a path so the round trip can run without a dialog.
  let filePath = options?.targetPath?.trim() ?? '';
  if (!filePath) {
    const target = await dialog.showSaveDialog({
      title: 'Export modpack',
      defaultPath: path.join(
        app.getPath('documents'),
        modpackFileName(instance.name, '')
      ),
      filters: [
        { name: 'RIMU modpack', extensions: [MODPACK_EXTENSION.slice(1)] },
        { name: 'JSON', extensions: ['json'] },
      ],
    });
    if (target.canceled || !target.filePath) {
      return { ok: false, canceled: true };
    }
    filePath = target.filePath;
  }

  try {
    await fsp.writeFile(filePath, serializeModpack(pack), 'utf-8');
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  return {
    ok: true,
    path: filePath,
    mods: pack.mods.length,
    settings: pack.settings?.length ?? 0,
  };
}

/** `base`, or "base 2", "base 3"… — whichever is not already an instance. */
function uniqueInstanceName(
  base: string,
  existing: { name: string }[]
): string {
  const trimmed = base.trim() || 'Modpack';
  const taken = new Set(existing.map((item) => item.name.trim().toLowerCase()));
  if (!taken.has(trimmed.toLowerCase())) return trimmed;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${trimmed} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${trimmed} ${Date.now().toString(36)}`;
}

export interface ModpackPreview {
  ok: boolean;
  path?: string;
  pack?: Modpack;
  canceled?: boolean;
  error?: string;
}

export async function pickModpackFile(): Promise<ModpackPreview> {
  const picked = await dialog.showOpenDialog({
    title: 'Open modpack',
    properties: ['openFile'],
    filters: [
      { name: 'RIMU modpack', extensions: [MODPACK_EXTENSION.slice(1)] },
      { name: 'JSON', extensions: ['json'] },
    ],
  });
  const filePath = picked.filePaths[0];
  if (picked.canceled || !filePath) return { ok: false, canceled: true };

  try {
    const text = await fsp.readFile(filePath, 'utf-8');
    return { ok: true, path: filePath, pack: parseModpack(text) };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/**
 * Saves a merged pack the user built from the compare dialog. The document is
 * parsed again before writing, so only a valid modpack reaches the disk.
 */
export async function saveMergedModpack(packInput: unknown): Promise<{
  ok: boolean;
  path?: string;
  canceled?: boolean;
  error?: string;
}> {
  let pack: Modpack;
  try {
    pack = parseModpack(JSON.stringify(packInput));
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  const target = await dialog.showSaveDialog({
    title: 'Save merged modpack',
    defaultPath: path.join(
      app.getPath('documents'),
      modpackFileName(`${pack.name} merged`, pack.version)
    ),
    filters: [
      { name: 'RIMU modpack', extensions: [MODPACK_EXTENSION.slice(1)] },
      { name: 'JSON', extensions: ['json'] },
    ],
  });
  if (target.canceled || !target.filePath) return { ok: false, canceled: true };
  try {
    await fsp.writeFile(target.filePath, serializeModpack(pack), 'utf-8');
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  return { ok: true, path: target.filePath };
}

export interface ModpackInstallProgress {
  importId: string;
  phase: 'preparing' | 'downloading' | 'finishing';
  index: number;
  total: number;
  percent: number;
  modName?: string;
  log?: string;
}

/** The copy of a pack mod that already exists in `folder`, if there is one. */
async function findCopySource(
  folder: string,
  mod: { workshopId: string; packageId: string }
): Promise<{ folder: string } | null> {
  const byWorkshop = await findInstalledWorkshopMod(
    folder,
    mod.workshopId
  ).catch(() => null);
  if (byWorkshop) return { folder: byWorkshop.folder };
  if (!mod.packageId) return null;
  const byPackage = await findModFolderByPackageId(
    folder,
    mod.packageId
  ).catch(() => null);
  return byPackage ? { folder: byPackage } : null;
}

/**
 * Copies the mods a modpack import held back because they are out of date.
 *
 * Only runs after the user has been warned: the pack's instance already exists,
 * so this adds the folders and switches them on in its load order.
 */
export async function copyHeldBackMods(params: {
  instanceId: string;
  sourceFolder: string;
  folders: string[];
}): Promise<{
  copied: number;
  failed: { folder: string; error: string }[];
}> {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const instance = instances.find((item) => item.id === params.instanceId);
  if (!instance) {
    throw new Error('That instance no longer exists.');
  }

  const sourceFolder = params.sourceFolder.trim();
  const failed: { folder: string; error: string }[] = [];
  let copied = 0;

  for (const rawFolder of params.folders) {
    const folder = String(rawFolder).trim();
    const from = isConfinedChild(sourceFolder, folder);
    if (!from || !fs.existsSync(from)) {
      failed.push({ folder, error: 'No longer present in that folder.' });
      continue;
    }
    try {
      await fsp.cp(from, path.join(instance.modsFolderPath, folder), {
        recursive: true,
        force: false,
        errorOnExist: false,
      });
      copied += 1;
      const about = await readModAboutXml(
        path.join(instance.modsFolderPath, folder),
        folder
      ).catch(() => null);
      if (about?.packageId && instance.modsConfigPath) {
        await writeModActiveToModsConfig(
          instance.modsConfigPath,
          about.packageId,
          true
        ).catch(() => {});
      }
    } catch (err) {
      failed.push({ folder, error: (err as Error).message });
    }
  }

  return { copied, failed };
}

export interface ModpackInstallResult {
  ok: boolean;
  instanceId?: string;
  instanceName?: string;
  installed?: number;
  skipped?: number;
  /** Mods copied from the chosen existing folder instead of downloaded. */
  copied?: number;
  /** Mods the pack lists without a Workshop id that had no copy to reuse. */
  notOnWorkshop?: { name: string; packageId: string }[];
  /** Copies held back because they are too old for the pack's game line. */
  outOfDate?: {
    name: string;
    folder: string;
    packageId: string;
    declared: string;
  }[];
  /** Mod settings files written into the new instance's Config folder. */
  settings?: number;
  failed?: { name: string; error: string }[];
  cancelled?: boolean;
  /** Something worth mentioning (e.g. the old setup could not be kept). */
  warning?: string;
  /** Name of the instance created from the previous single install. */
  importedSetupName?: string;
  error?: string;
}

export async function installModpack(params: {
  importId: string;
  filePath: string;
  /** Keep the current single-install mods as their own instance first. */
  importCurrentSetup?: boolean;
  /**
   * An existing Mods folder (an instance, or the single install) to copy mods
   * from, so only the ones the user does not already have are downloaded.
   */
  copyFromModsFolder?: string;
  isCancelled: () => boolean;
  onProgress: (event: ModpackInstallProgress) => void;
}): Promise<ModpackInstallResult> {
  const { importId, filePath, isCancelled, onProgress } = params;
  const copyFrom = params.copyFromModsFolder?.trim() || '';

  let pack: Modpack;
  try {
    pack = parseModpack(await fsp.readFile(filePath, 'utf-8'));
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }

  onProgress({
    importId,
    phase: 'preparing',
    index: 0,
    total: pack.mods.length,
    percent: 0,
    log: `Creating instance "${pack.name}"...`,
  });

  const gameLine = gameLineOf(pack.gameVersion);
  const wantedName = `${pack.name}${pack.version ? ` v${pack.version}` : ''}`;
  // An instance name is also its folder, and provisionInstance would otherwise
  // reuse a matching instance, rewriting that instance's load order with the
  // pack's. A pack always gets an instance of its own instead.
  const existingInstances = await loadInstancesFromFolder(
    (await readConfig()).instancesFolder
  );
  const instanceName = uniqueInstanceName(wantedName, existingInstances).slice(
    0,
    120
  );

  // Importing a modpack switches RIMU to instance mode. If the user is still on
  // a single install, their current mods are copied into an instance of their
  // own first, so nothing they already had is replaced by the pack.
  let warning: string | undefined;
  let importedSetupName: string | undefined;
  if (params.importCurrentSetup) {
    const cfg = await readConfig();
    if (!cfg.instanceMode && cfg.modsFolderPath) {
      let currentModFolders = 0;
      try {
        currentModFolders = (await fsp.readdir(cfg.modsFolderPath, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory()).length;
      } catch {
        currentModFolders = 0;
      }
      if (currentModFolders > 0) {
        onProgress({
          importId,
          phase: 'preparing',
          index: 0,
          total: pack.mods.length,
          percent: 0,
          log: 'Copying your current mods into their own instance...',
        });
        try {
          const migrated = await migrateSingleInstallToInstance({
            name: 'My current mods',
            backend: 'standalone',
          });
          importedSetupName = migrated.instance.name;
        } catch (err) {
          warning = `Your current mods could not be copied into an instance (${
            (err as Error).message
          }). They are still in ${cfg.modsFolderPath}.`;
        }
      }
    }
  }

  let provisioned;
  try {
    provisioned = await provisionInstance({
      name: instanceName,
      description:
        pack.description ||
        `Modpack${gameLine ? ` for RimWorld ${gameLine}` : ''}${
          pack.author ? ` by ${pack.author}` : ''
        }`,
      copySourceMods: false,
      backend: 'standalone',
      setActive: true,
      activateInstanceMode: true,
    });
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }

  const failed: { name: string; error: string }[] = [];
  /** Mods with no Workshop id that no folder could provide a copy of. */
  const notOnWorkshop: { name: string; packageId: string }[] = [];
  /** Copies held back because they are too old for the pack. */
  const outOfDate: {
    name: string;
    folder: string;
    packageId: string;
    declared: string;
  }[] = [];
  let installed = 0;
  let skipped = 0;
  let copied = 0;
  let cancelled = false;

  // Every mod in the pack is walked, not only the Workshop ones: a pack may
  // list a local or git mod that only a folder the user already has can supply.
  for (const [index, mod] of pack.mods.entries()) {
    if (isCancelled()) {
      cancelled = true;
      break;
    }
    const label = mod.name || mod.packageId;
    onProgress({
      importId,
      phase: 'downloading',
      index: index + 1,
      total: pack.mods.length,
      percent: Math.round((index / pack.mods.length) * 100),
      modName: label,
      log: mod.workshopId
        ? `Downloading ${label} (${mod.workshopId})...`
        : `Looking for ${label}...`,
    });

    const alreadyThere = mod.workshopId
      ? await findInstalledWorkshopMod(
          provisioned.modsDir,
          mod.workshopId
        ).catch(() => null)
      : await findModFolderByPackageId(
          provisioned.modsDir,
          mod.packageId
        ).catch(() => null);
    if (alreadyThere) {
      skipped += 1;
      continue;
    }

    // One decision table for "this pack mod, and a copy maybe sitting in the
    // folder the user picked": copy it, hold it for the end, or download it.
    const source = copyFrom ? await findCopySource(copyFrom, mod) : null;
    const sourceAbout = source
      ? await readModAboutXml(
          path.join(copyFrom, source.folder),
          source.folder
        ).catch(() => null)
      : null;
    const verdict = source
      ? copyVerdict(sourceAbout?.supportedVersions ?? [], pack.gameVersion)
      : 'missing';
    const action = copyAction(Boolean(source), verdict);

    const reportCopyLog = (log: string) =>
      onProgress({
        importId,
        phase: 'downloading',
        index: index + 1,
        total: pack.mods.length,
        percent: Math.round((index / pack.mods.length) * 100),
        modName: label,
        log,
      });

    if (action === 'hold' && source) {
      outOfDate.push({
        name: label,
        folder: source.folder,
        packageId: mod.packageId ?? '',
        declared: newestDeclaredLine(sourceAbout?.supportedVersions ?? []),
      });
      reportCopyLog(
        `${label} is out of date for this pack, so it is set aside until the end.`
      );
      continue;
    }

    if (action === 'copy' && source) {
      try {
        await fsp.cp(
          path.join(copyFrom, source.folder),
          path.join(provisioned.modsDir, source.folder),
          { recursive: true, force: false, errorOnExist: false }
        );
        copied += 1;
        reportCopyLog(`Copied ${label} from ${copyFrom} (no download needed).`);
        continue;
      } catch {
        // A copy that cannot be made falls back to downloading it.
      }
    } else if (verdict === 'newer') {
      reportCopyLog(
        `${label} in ${copyFrom} is built for a newer RimWorld version, so a fresh copy is downloaded.`
      );
    }

    if (!mod.workshopId) {
      // Core and the DLC ship with the game, so they need no copy at all.
      if (mod.packageId.startsWith('ludeon.')) continue;
      // FCP and ESCP mods are published on GitHub only. They are cloned here
      // before the pack reports them as impossible, which is what a pack using
      // them used to do.
      const collab = await installCollabMod(
        provisioned.modsDir,
        { name: label, packageId: mod.packageId },
        reportCopyLog
      ).catch((err: Error) => ({ ok: false, error: err.message }));
      if (collab.ok) {
        installed += 1;
        continue;
      }
      // Nothing else can fetch a mod that is not on the Workshop, so it is
      // reported instead of disappearing from the pack silently.
      notOnWorkshop.push({ name: label, packageId: mod.packageId });
      reportCopyLog(`${label} was left out: ${collab.error ?? 'not on the Workshop.'}`);
      continue;
    }

    const result = await downloadWorkshopModWithSteamCmd({
      queueItemId: `modpack-${importId}-${mod.workshopId}`,
      workshopId: mod.workshopId,
      targetFolder: provisioned.modsDir,
      backupUpdatedMods: false,
      onProgress: () => {
        // The per-mod percentage is reported through the SteamCMD stream
        // elsewhere; the pack view only needs to know which mod is running.
      },
    }).catch((err: Error) => ({
      ok: false,
      workshopId: mod.workshopId,
      error: err.message,
    }));

    if (result.ok) {
      installed += 1;
    } else {
      failed.push({ name: label, error: result.error ?? 'Download failed.' });
    }
  }

  onProgress({
    importId,
    phase: 'finishing',
    index: pack.mods.length,
    total: pack.mods.length,
    percent: 100,
    log: 'Writing the load order...',
  });

  try {
    const scanned = await scanModsFolder(
      provisioned.modsDir,
      provisioned.modsConfigPath
    );
    const installedIds = scanned
      .filter((mod) => !mod.isDlc)
      .map((mod) => mod.packageId);
    const order = orderForInstalled(
      pack.loadOrder.length > 0
        ? pack.loadOrder
        : pack.mods.map((mod) => mod.packageId),
      installedIds
    );
    const xml = buildModsConfigXml({
      version: provisioned.rimWorldVersion,
      packageIds: order,
    });
    await fsp.writeFile(provisioned.modsConfigPath, xml, 'utf-8');
  } catch (err) {
    return {
      ok: false,
      instanceId: provisioned.instance.id,
      error: `Mods were downloaded, but the load order could not be written: ${
        (err as Error).message
      }`,
    };
  }

  // Settings travel as plain XML and are only written when the new instance
  // has no file of that name, so an import can never overwrite a newer file.
  let settingsWritten = 0;
  const settings = normalizeSettings(pack.settings);
  if (settings.length > 0) {
    const configDir = path.dirname(provisioned.modsConfigPath);
    await fsp.mkdir(configDir, { recursive: true }).catch(() => {});
    for (const setting of settings) {
      const target = path.join(configDir, setting.name);
      if (fs.existsSync(target)) continue;
      try {
        await fsp.writeFile(target, setting.content, 'utf-8');
        settingsWritten += 1;
      } catch {
        // A settings file that cannot be written does not fail the import.
      }
    }
  }

  return {
    ok: true,
    instanceId: provisioned.instance.id,
    instanceName: provisioned.instance.name,
    installed,
    skipped,
    copied,
    outOfDate,
    notOnWorkshop,
    settings: settingsWritten,
    failed,
    cancelled,
    warning,
    importedSetupName,
  };
}
