import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getActiveGameDataDir } from './linuxRuntime';
import { isConfinedChild, readPublishedFileId } from './aboutXml';
import { installModFolder } from './installMod';
import { brokenModReason } from './modHealth';
import { isSafeModFolderName } from './modFolderName';
import { detectDefaultModsFolder, ensureDir, getUserDataDir } from './config';
import {
  isRimWorldExeName,
  isRimWorldLinuxExeName,
} from './rimWorldExe';
import { parseAboutXml, type ParsedAboutXml } from './aboutParse';
import { detectGamePackages, findRimWorldGameFolder } from './dlc';
import { ensureModsConfigVersion, writeModActiveToModsConfig } from './modsConfigXml';
import {
  computeLoadOrder,
  parseAboutOrderRules,
  replaceActiveModsInXml,
  type AboutOrderRules,
  type SortOptions,
} from './loadOrder';

export { parseAboutXml } from './aboutParse';

export {
  findInstalledWorkshopMod,
  isConfinedChild,
  readPublishedFileId,
} from './aboutXml';

export type { AboutDependency, ParsedAboutXml } from './aboutParse';

export interface DiskScannedMod {
  folder: string;
  workshopId?: string;
  name: string;
  author: string;
  packageId: string;
  version: string;
  supportedVersions: string[];
  description: string;
  sizeLabel: string;
  sizeMb: number;
  updated: string;
  isFcp: boolean;
  hasGit: boolean;
  enabled: boolean;
  dependencies: string[];
  /** Bundled game DLC (Royalty, Ideology, …). */
  isDlc?: boolean;
  /** RimWorld Core itself. */
  isCore?: boolean;
  /** About.xml mtime in ms, a better content timestamp than the folder mtime. */
  aboutUpdatedMs?: number;
  /** Set when the folder cannot load as a mod (e.g. no About/About.xml). */
  brokenReason?: string;
}

export function getDefaultRimWorldModsConfigPath(): string {
  const home = process.env.USERPROFILE || os.homedir();
  if (process.platform === 'win32') {
    return path.join(
      home,
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios',
      'Config',
      'ModsConfig.xml'
    );
  }
  if (process.platform === 'darwin') {
    return path.join(
      os.homedir(),
      'Library',
      'Application Support',
      'RimWorld',
      'Config',
      'ModsConfig.xml'
    );
  }
  // Follows Proton/Wine: the Windows game keeps ModsConfig.xml in its prefix.
  return path.join(getActiveGameDataDir('linux', os.homedir()), 'Config', 'ModsConfig.xml');
}

export function resolveModsConfigPath(configuredPath?: string): string {
  const trimmed = configuredPath?.trim();
  if (trimmed) {
    try {
      if (fs.existsSync(trimmed) && fs.statSync(trimmed).isFile()) {
        return trimmed;
      }
    } catch {
      // fall back to auto-detected path
    }
  }
  return getDefaultRimWorldModsConfigPath();
}

export async function readActiveModPackageIds(
  configuredPath?: string
): Promise<{
  found: boolean;
  path: string;
  activePackageIds: Set<string>;
}> {
  const modsConfigPath = resolveModsConfigPath(configuredPath);
  if (!fs.existsSync(modsConfigPath)) {
    return { found: false, path: modsConfigPath, activePackageIds: new Set() };
  }

  try {
    const xml = await fsp.readFile(modsConfigPath, 'utf-8');
    const activeBlockMatch = xml.match(
      /<activeMods>([\s\S]*?)<\/activeMods>/i
    );
    const activePackageIds = new Set<string>();
    if (activeBlockMatch) {
      const liMatches = activeBlockMatch[1].matchAll(/<li>([\s\S]*?)<\/li>/gi);
      for (const m of liMatches) {
        const pkg = m[1].trim().toLowerCase();
        if (pkg) {
          activePackageIds.add(pkg);
        }
      }
    }
    return { found: true, path: modsConfigPath, activePackageIds };
  } catch {
    return { found: false, path: modsConfigPath, activePackageIds: new Set() };
  }
}


/**
 * The active list in ModsConfig.xml order, lowercased and deduped. The Set
 * above is for membership tests; this is for anything that cares about order,
 * like the load-order history.
 */
export async function readActiveModList(
  configuredPath?: string
): Promise<string[]> {
  const modsConfigPath = resolveModsConfigPath(configuredPath);
  try {
    const xml = await fsp.readFile(modsConfigPath, 'utf-8');
    const block = xml.match(/<activeMods>([\s\S]*?)<\/activeMods>/i);
    if (!block) return [];
    const ids: string[] = [];
    for (const match of block[1].matchAll(/<li>([\s\S]*?)<\/li>/gi)) {
      const id = match[1].trim().toLowerCase();
      if (id && !ids.includes(id)) ids.push(id);
    }
    return ids;
  } catch {
    return [];
  }
}

/**
 * Persists an enable/disable toggle to the instance's ModsConfig.xml. RimSort
 * reads that same file, so the change shows up there instead of only in RIMU.
 */
export async function setModActive(
  configuredPath: string | undefined,
  packageId: string,
  enabled: boolean
): Promise<{ path: string; changed: boolean }> {
  return writeModActiveToModsConfig(
    resolveModsConfigPath(configuredPath),
    packageId,
    enabled
  );
}

export interface SortModsResult {
  path: string;
  order: string[];
  unplaced: string[];
  warnings: string[];
}

/**
 * Sorts the active mod list with RimSort's algorithm and writes the result to
 * ModsConfig.xml. External rules and version settings come from RimSort, so
 * this produces the same order RimSort would for the same data.
 */
/**
 * Whether the list on disk already matches what the sorter would write.
 *
 * A dry run over the same inputs the sort uses: nothing is written, so the
 * button can say "this list is out of order" without touching ModsConfig.xml.
 */
export async function checkLoadOrderSorted(params: {
  modsFolderPath: string;
  configuredModsConfigPath?: string;
  options?: SortOptions;
}): Promise<{ sorted: boolean; unplaced: number }> {
  const modsConfigPath = resolveModsConfigPath(params.configuredModsConfigPath);
  if (!fs.existsSync(modsConfigPath)) {
    throw new Error(`ModsConfig.xml not found at ${modsConfigPath}.`);
  }

  const active = await readActiveModPackageIds(modsConfigPath);
  const entries = await fsp.readdir(params.modsFolderPath, {
    withFileTypes: true,
  });

  const mods: AboutOrderRules[] = [];
  await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(async (entry) => {
        const aboutPath = path.join(
          params.modsFolderPath,
          entry.name,
          'About',
          'About.xml'
        );
        if (!fs.existsSync(aboutPath)) return;
        try {
          const aboutXml = await fsp.readFile(aboutPath, 'utf-8');
          mods.push(parseAboutOrderRules(aboutXml, entry.name, params.options));
        } catch {
          // Same tolerance as the sort itself: one bad About.xml is skipped.
        }
      })
  );

  const result = computeLoadOrder(
    [...active.activePackageIds],
    mods,
    params.options
  );
  const current = [...active.activePackageIds]
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
  const sorted =
    current.length === result.order.length &&
    current.every((id, index) => id === result.order[index]);
  return { sorted, unplaced: result.unplaced.length };
}

export async function sortModsLoadOrder(params: {
  modsFolderPath: string;
  configuredModsConfigPath?: string;
  options?: SortOptions;
}): Promise<SortModsResult> {
  const modsConfigPath = resolveModsConfigPath(params.configuredModsConfigPath);
  if (!fs.existsSync(modsConfigPath)) {
    throw new Error(`ModsConfig.xml not found at ${modsConfigPath}.`);
  }

  const xml = await fsp.readFile(modsConfigPath, 'utf-8');
  const active = await readActiveModPackageIds(modsConfigPath);
  const entries = await fsp.readdir(params.modsFolderPath, {
    withFileTypes: true,
  });

  const mods: AboutOrderRules[] = [];
  await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map(async (entry) => {
        const aboutPath = path.join(
          params.modsFolderPath,
          entry.name,
          'About',
          'About.xml'
        );
        if (!fs.existsSync(aboutPath)) return;
        try {
          const aboutXml = await fsp.readFile(aboutPath, 'utf-8');
          mods.push(
            parseAboutOrderRules(aboutXml, entry.name, params.options)
          );
        } catch {
          // A single unreadable About.xml should not fail the whole sort.
        }
      })
  );

  const result = computeLoadOrder(
    [...active.activePackageIds],
    mods,
    params.options
  );
  const nextXml = ensureModsConfigVersion(replaceActiveModsInXml(xml, result.order));
  if (nextXml !== xml) {
    const tempPath = `${modsConfigPath}.rimu-sort.tmp`;
    await fsp.writeFile(tempPath, nextXml, 'utf-8');
    await fsp.rename(tempPath, modsConfigPath);
  }

  return { ...result, path: modsConfigPath };
}

export async function readModAboutXml(modDir: string, fallbackName: string): Promise<ParsedAboutXml | null> {
  const aboutPath = path.join(modDir, 'About', 'About.xml');
  if (!fs.existsSync(aboutPath)) {
    return null;
  }
  const xml = await fsp.readFile(aboutPath, 'utf-8');
  return parseAboutXml(xml, fallbackName);
}

async function getFolderSizeBytes(dirPath: string): Promise<number> {
  let total = 0;
  try {
    const entries = await fsp.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += await getFolderSizeBytes(full);
      } else if (entry.isFile()) {
        const st = await fsp.stat(full);
        total += st.size;
      }
    }
  } catch {
    return 0;
  }
  return total;
}

function formatBytes(bytes: number): { label: string; mb: number } {
  const mb = Math.max(0.01, bytes / (1024 * 1024));
  return {
    label: `${mb.toFixed(2)} MB`,
    mb: Number(mb.toFixed(2)),
  };
}

export async function scanModsFolder(
  modsFolderPath: string,
  configuredModsConfigPath?: string,
  gameHints?: { exePath?: string; fallbackModsFolderPath?: string }
): Promise<DiskScannedMod[]> {
  await ensureDir(modsFolderPath);
  const [{ activePackageIds }, entries] = await Promise.all([
    readActiveModPackageIds(configuredModsConfigPath),
    fsp.readdir(modsFolderPath, { withFileTypes: true }),
  ]);
  const modEntries = entries.filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith('.')
  );

  const scanned = await Promise.all(
    modEntries.map(async (entry): Promise<DiskScannedMod> => {
      const modDir = path.join(modsFolderPath, entry.name);

      let name = entry.name;
      let author = 'Unknown Author';
      let packageId = `local.${entry.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      // No guessed default: a mod that declares nothing shows no version.
      let version = '';
      let declaresPackageId = false;
      // No guessed default: a mod that declares nothing gets no version badge.
      let supportedVersions: string[] = [];
      let description = `Local mod folder inside ${modsFolderPath}`;
      let dependencies: string[] = [];

      const [parsed, st, workshopId, aboutStat] = await Promise.all([
        readModAboutXml(modDir, entry.name),
        fsp.stat(modDir),
        readPublishedFileId(modDir),
        fsp.stat(path.join(modDir, 'About', 'About.xml')).catch(() => null),
      ]);

      if (parsed) {
        name = parsed.name;
        author = parsed.author;
        packageId = parsed.packageId;
        declaresPackageId = parsed.declaresPackageId;
        version = parsed.version;
        supportedVersions = parsed.supportedVersions;
        description = parsed.description || description;
        dependencies = parsed.dependencies.map((d) =>
          d.workshopId
            ? `${d.displayName} (${d.packageId} · ${d.workshopId})`
            : `${d.displayName} (${d.packageId})`
        );
      }

      const enabled = activePackageIds.has(packageId.trim().toLowerCase());

      return {
        folder: entry.name,
        workshopId,
        name,
        author,
        packageId,
        version,
        supportedVersions,
        description,
        sizeLabel: '—',
        sizeMb: 0,
        updated: st.mtime.toISOString().slice(0, 16).replace('T', ' '),
        isFcp: entry.name.startsWith('FCP-'),
        hasGit: fs.existsSync(path.join(modDir, '.git')),
        enabled,
        dependencies,
        aboutUpdatedMs: aboutStat?.mtimeMs,
        brokenReason: brokenModReason({
          hasAboutXml: parsed !== null,
          declaresPackageId,
        }),
      };
    })
  );

  // Core and the DLCs live in the game's Data folder, not in the Mods folder.
  const knownPackageIds = new Set(
    scanned.map((mod) => mod.packageId.trim().toLowerCase())
  );
  const gamePackages = await detectGamePackages(
    findRimWorldGameFolder(
      gameHints?.exePath,
      gameHints?.fallbackModsFolderPath ?? modsFolderPath
    )
  );
  for (const pkg of gamePackages) {
    if (knownPackageIds.has(pkg.packageId)) continue;
    scanned.push({
      folder: pkg.folder,
      name: pkg.name,
      author: pkg.author,
      packageId: pkg.packageId,
      version: pkg.version,
      supportedVersions: pkg.supportedVersions,
      description: 'Bundled with RimWorld (game Data folder).',
      sizeLabel: '—',
      sizeMb: 0,
      updated: '',
      isFcp: false,
      hasGit: false,
      enabled: activePackageIds.has(pkg.packageId),
      dependencies: [],
      isDlc: !pkg.isCore,
      isCore: pkg.isCore,
    });
  }

  return scanned;
}

export async function deleteModFolder(
  modsFolderPath: string,
  folder: string
): Promise<string> {
  const trimmed = folder.trim();
  // Mods are installed under their display name, so folders routinely contain
  // spaces and punctuation ("Location Matters", "RimHUD 1.5"). Only a path is
  // invalid here — isConfinedChild below is what keeps the target inside the
  // Mods folder.
  if (!isSafeModFolderName(trimmed)) {
    throw new Error('Invalid mod folder name.');
  }
  const target = isConfinedChild(modsFolderPath, trimmed);
  if (!target) {
    throw new Error('Invalid mod folder path.');
  }
  await fsp.rm(target, { recursive: true, force: true });
  return trimmed;
}

export async function browseDirectory(
  modsFolderPath: string,
  requestedDir?: string
) {
  const requested =
    requestedDir && requestedDir.trim()
      ? path.resolve(requestedDir)
      : modsFolderPath;

  const entries = await fsp.readdir(requested, { withFileTypes: true });
  const directories = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => ({
      name: e.name,
      path: path.join(requested, e.name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const hasRimWorldExe = entries.some(
    (e) =>
      e.isFile() &&
      (isRimWorldExeName(e.name) ||
        (process.platform !== 'win32' && isRimWorldLinuxExeName(e.name)))
  );

  const parent = path.dirname(requested);
  return {
    currentDir: requested,
    parentDir: parent !== requested ? parent : null,
    hasRimWorldExe,
    directories,
    quickPaths: [
      { label: 'Detected RimWorld Mods', path: detectDefaultModsFolder() },
      { label: 'Active Mods Folder', path: modsFolderPath },
      { label: 'Home Directory', path: os.homedir() },
    ],
  };
}

/**
 * Installs a prepared mod folder into the mods folder. The copy-and-swap lives
 * in `installModFolder` (pure filesystem, unit-tested); this wrapper only adds
 * RIMU's backup location.
 */
/**
 * Finds an already-installed mod folder by packageId.
 *
 * Downloading an update must land in the folder the mod already lives in, even
 * when the folder was renamed ("HugsLib") or still carries its numeric Workshop
 * id — otherwise every update leaves a second copy behind.
 */
export async function findModFolderByPackageId(
  modsFolderPath: string,
  packageId: string
): Promise<string | null> {
  const wanted = packageId.trim().toLowerCase();
  if (!wanted) return null;
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(modsFolderPath, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    try {
      const xml = await fsp.readFile(
        path.join(modsFolderPath, entry.name, 'About', 'About.xml'),
        'utf-8'
      );
      const parsed = parseAboutXml(xml, entry.name);
      if ((parsed.packageId ?? '').trim().toLowerCase() === wanted) {
        return entry.name;
      }
    } catch {
      // No About.xml: not a loadable mod.
    }
  }
  return null;
}

export async function installStagingModToModsFolder(params: {
  stagingModDir: string;
  modsFolderPath: string;
  modId: string;
  backupUpdatedMods: boolean;
}): Promise<{ destDir: string; backedUpPath?: string }> {
  return installModFolder({
    stagingModDir: params.stagingModDir,
    modsFolderPath: params.modsFolderPath,
    modId: params.modId,
    backupRoot: params.backupUpdatedMods
      ? path.join(getUserDataDir(), 'backups')
      : '',
  });
}
