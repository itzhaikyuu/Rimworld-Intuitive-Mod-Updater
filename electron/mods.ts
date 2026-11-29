import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { detectDefaultModsFolder, ensureDir, getUserDataDir } from './config';

export interface AboutDependency {
  packageId: string;
  displayName: string;
  steamWorkshopUrl?: string;
  workshopId?: string;
}

export interface ParsedAboutXml {
  name: string;
  author: string;
  packageId: string;
  version: string;
  supportedVersions: string[];
  description: string;
  dependencies: AboutDependency[];
}

export interface DiskScannedMod {
  folder: string;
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
}

export function getDefaultRimWorldModsConfigPath(): string {
  const userProfile = process.env.USERPROFILE || os.homedir();
  return path.join(
    userProfile,
    'AppData',
    'LocalLow',
    'Ludeon Studios',
    'RimWorld by Ludeon Studios',
    'Config',
    'ModsConfig.xml'
  );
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

export function isConfinedChild(baseDir: string, childName: string): string | null {
  if (!childName || childName.includes('/') || childName.includes('\\')) {
    return null;
  }
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, childName);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return resolved;
}

function extractXmlTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? match[1].trim() : '';
}

function extractSupportedVersions(xml: string): string[] {
  const blockMatch = xml.match(/<supportedVersions>([\s\S]*?)<\/supportedVersions>/i);
  if (!blockMatch) return ['1.5'];
  const items = Array.from(blockMatch[1].matchAll(/<li>(.*?)<\/li>/gi)).map((m) =>
    m[1].trim()
  );
  return items.length > 0 ? items : ['1.5'];
}

function parseDependencyBlocks(xmlBlock: string): AboutDependency[] {
  const deps: AboutDependency[] = [];
  const liMatches = xmlBlock.matchAll(/<li>([\s\S]*?)<\/li>/gi);
  for (const match of liMatches) {
    const inner = match[1];
    const packageId = extractXmlTag(inner, 'packageId');
    const displayName = extractXmlTag(inner, 'displayName') || packageId;
    const steamWorkshopUrl = extractXmlTag(inner, 'steamWorkshopUrl') || undefined;
    const downloadUrl = extractXmlTag(inner, 'downloadUrl') || undefined;
    const urlForId = steamWorkshopUrl || downloadUrl || '';
    const idMatch = urlForId.match(/[?&]id=(\d+)/);
    if (packageId || displayName) {
      deps.push({
        packageId: packageId || displayName,
        displayName: displayName || packageId,
        steamWorkshopUrl: steamWorkshopUrl || downloadUrl,
        workshopId: idMatch ? idMatch[1] : undefined,
      });
    }
  }
  return deps;
}

export function parseAboutXml(xml: string, fallbackName: string): ParsedAboutXml {
  const name = extractXmlTag(xml, 'name') || fallbackName;
  const author = extractXmlTag(xml, 'author') || 'Unknown Author';
  const packageId =
    extractXmlTag(xml, 'packageId') ||
    `local.${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const version = extractXmlTag(xml, 'modVersion') || '1.0.0';
  const supportedVersions = extractSupportedVersions(xml);
  const description = extractXmlTag(xml, 'description') || '';

  const depMap = new Map<string, AboutDependency>();

  const modDepsMatch = xml.match(/<modDependencies>([\s\S]*?)<\/modDependencies>/i);
  if (modDepsMatch) {
    for (const dep of parseDependencyBlocks(modDepsMatch[1])) {
      depMap.set(dep.packageId.toLowerCase(), dep);
    }
  }

  const byVerMatch = xml.match(
    /<modDependenciesByVersion>([\s\S]*?)<\/modDependenciesByVersion>/i
  );
  if (byVerMatch) {
    for (const dep of parseDependencyBlocks(byVerMatch[1])) {
      const key = dep.packageId.toLowerCase();
      if (!depMap.has(key)) {
        depMap.set(key, dep);
      }
    }
  }

  return {
    name,
    author,
    packageId,
    version,
    supportedVersions,
    description,
    dependencies: Array.from(depMap.values()),
  };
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
  configuredModsConfigPath?: string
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
      let version = '1.0.0';
      let supportedVersions = ['1.5'];
      let description = `Local mod folder inside ${modsFolderPath}`;
      let dependencies: string[] = [];

      const [parsed, st] = await Promise.all([
        readModAboutXml(modDir, entry.name),
        fsp.stat(modDir),
      ]);

      if (parsed) {
        name = parsed.name;
        author = parsed.author;
        packageId = parsed.packageId;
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
      };
    })
  );

  return scanned;
}

export async function deleteModFolder(
  modsFolderPath: string,
  folder: string
): Promise<string> {
  const trimmed = folder.trim();
  if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) {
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
    (e) => e.isFile() && e.name.toLowerCase() === 'rimworldwin64.exe'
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

export async function installStagingModToModsFolder(params: {
  stagingModDir: string;
  modsFolderPath: string;
  modId: string;
  backupUpdatedMods: boolean;
}): Promise<{ destDir: string; backedUpPath?: string }> {
  const { stagingModDir, modsFolderPath, modId, backupUpdatedMods } = params;
  const destDir = isConfinedChild(modsFolderPath, modId);
  if (!destDir) {
    throw new Error(`Invalid destination mod ID: ${modId}`);
  }

  await ensureDir(modsFolderPath);

  let backedUpPath: string | undefined;
  if (fs.existsSync(destDir)) {
    if (backupUpdatedMods) {
      const backupRoot = path.join(getUserDataDir(), 'backups');
      await ensureDir(backupRoot);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      backedUpPath = path.join(backupRoot, `${modId}-${stamp}`);
      await fsp.cp(destDir, backedUpPath, { recursive: true, force: true });
    }
    await fsp.rm(destDir, { recursive: true, force: true });
  }

  await fsp.cp(stagingModDir, destDir, { recursive: true, force: true });
  return { destDir, backedUpPath };
}
