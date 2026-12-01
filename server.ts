import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { isThemeId, type ThemeId } from './src/types/mods';
import { findRimWorldExe } from './electron/rimWorldExe';

dotenv.config();

const execFileAsync = promisify(execFile);

const PORT = 3000;

// This dev server can delete folders, rewrite config and run SteamCMD/git, so it
// is treated as a local-only tool:
//  - it binds to loopback, never the LAN,
//  - it refuses requests carrying another Host (DNS rebinding),
//  - it refuses state-changing requests from another origin (CSRF from any page
//    open in the same browser).
const ALLOWED_HOSTS = new Set([
  `localhost:${PORT}`,
  `127.0.0.1:${PORT}`,
  `[::1]:${PORT}`,
]);
const ALLOWED_ORIGINS = new Set([
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
]);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const DEFAULT_MODS_DIR = path.resolve(process.cwd(), 'workspace', 'RimWorld', 'Mods');

const EXCLUDED_FCP_REPOS = new Set([
  'FCP-Mod-Updater',
  'Collaboration-Project-Updater',
]);

interface AppConfig {
  modsFolderPath: string;
  steamCmdPath: string;
  theme: ThemeId;
  githubToken: string;
  backupUpdatedMods: boolean;
  autoDownloadDependencies: boolean;
}

const STEAMCMD_ZIP_URL = 'https://client-update.steamstatic.com/installer/steamcmd.zip';

const DEFAULT_CONFIG: AppConfig = {
  modsFolderPath: DEFAULT_MODS_DIR,
  // Dev server only: keep SteamCMD beside the project instead of a fixed drive.
  steamCmdPath: path.resolve(process.cwd(), 'tools', 'steamcmd', 'steamcmd.exe'),
  theme: 'dark',
  githubToken: '',
  backupUpdatedMods: true,
  autoDownloadDependencies: true,
};

function isValidFcpRepoName(repo: string): boolean {
  return (
    /^FCP-[A-Za-z0-9._-]+$/.test(repo) &&
    !EXCLUDED_FCP_REPOS.has(repo) &&
    !repo.includes('..')
  );
}

function isFilesystemRoot(dirPath: string): boolean {
  const resolved = path.resolve(dirPath);
  return path.dirname(resolved) === resolved;
}

/**
 * Only a real Mods folder may be used as the delete/install root. Without this,
 * pointing the setting at any directory turns the delete endpoint into a
 * recursive delete of anything inside it.
 */
function isSafeModsRoot(dirPath: string): boolean {
  const resolved = path.resolve(dirPath);
  if (isFilesystemRoot(resolved)) return false;
  if (resolved === path.resolve(os.homedir())) return false;
  return /(^|[\\/])Mods[\\/]?$/i.test(resolved);
}

function isConfinedChild(baseDir: string, childName: string): string | null {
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

async function ensureDir(dirPath: string): Promise<void> {
  await fsp.mkdir(dirPath, { recursive: true });
}

async function seedDefaultWorkspaceIfEmpty(modsDir: string): Promise<void> {
  await ensureDir(modsDir);
  const entries = await fsp.readdir(modsDir);
  if (entries.length > 0) return;

  // Seed sample Workshop mod directories with valid About/About.xml so
  // Updater and Downloaded Mods tabs immediately reflect real folders on disk,
  // while leaving frameworks like Harmony & HugsLib uninstalled for dependency testing.
  const seedMods = [
    {
      folder: '1508850027',
      name: 'RimHUD',
      author: 'Jaxe',
      packageId: 'jaxe.rimhud',
      version: '1.15.8',
      supportedVersions: ['1.4', '1.5'],
      description: 'Customizable pawn stats and needs HUD.',
    },
    {
      folder: '1279012058',
      name: 'Pick Up And Haul',
      author: 'Mehni',
      packageId: 'mehni.pickupandhaul',
      version: '1.5.1',
      supportedVersions: ['1.4', '1.5'],
      description: 'Intelligent multi-item inventory hauling for colonists.',
    },
  ];

  for (const mod of seedMods) {
    const aboutDir = path.join(modsDir, mod.folder, 'About');
    await ensureDir(aboutDir);
    const versionsXml = mod.supportedVersions
      .map((v) => `    <li>${v}</li>`)
      .join('\n');
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<ModMetaData>
  <name>${mod.name}</name>
  <author>${mod.author}</author>
  <packageId>${mod.packageId}</packageId>
  <modVersion>${mod.version}</modVersion>
  <supportedVersions>
${versionsXml}
  </supportedVersions>
  <description>${mod.description}</description>
</ModMetaData>
`;
    await fsp.writeFile(path.join(aboutDir, 'About.xml'), xml, 'utf-8');
  }
}

async function readConfig(): Promise<AppConfig> {
  await ensureDir(DATA_DIR);
  try {
    const raw = await fsp.readFile(CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    const merged: AppConfig = {
      modsFolderPath:
        typeof parsed.modsFolderPath === 'string' && parsed.modsFolderPath.trim()
          ? parsed.modsFolderPath
          : DEFAULT_CONFIG.modsFolderPath,
      steamCmdPath:
        typeof parsed.steamCmdPath === 'string' && parsed.steamCmdPath.trim()
          ? parsed.steamCmdPath
          : DEFAULT_CONFIG.steamCmdPath,
      theme: isThemeId(parsed.theme) ? parsed.theme : 'dark',
      githubToken: typeof parsed.githubToken === 'string' ? parsed.githubToken : '',
      backupUpdatedMods:
        typeof parsed.backupUpdatedMods === 'boolean'
          ? parsed.backupUpdatedMods
          : true,
      autoDownloadDependencies:
        typeof parsed.autoDownloadDependencies === 'boolean'
          ? parsed.autoDownloadDependencies
          : true,
    };
    await ensureDir(merged.modsFolderPath);
    return merged;
  } catch {
    await seedDefaultWorkspaceIfEmpty(DEFAULT_CONFIG.modsFolderPath);
    await writeConfig(DEFAULT_CONFIG);
    return { ...DEFAULT_CONFIG };
  }
}

async function writeConfig(cfg: AppConfig): Promise<void> {
  await ensureDir(DATA_DIR);
  await fsp.writeFile(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

function sanitizePublicConfig(cfg: AppConfig) {
  const hasToken = cfg.githubToken.trim().length > 0;
  const token = cfg.githubToken.trim();
  const masked = hasToken
    ? `${token.slice(0, 4)}${'•'.repeat(Math.max(8, token.length - 8))}${token.slice(-4)}`
    : '';
  return {
    modsFolderPath: cfg.modsFolderPath,
    steamCmdPath: cfg.steamCmdPath,
    theme: cfg.theme,
    backupUpdatedMods: cfg.backupUpdatedMods,
    autoDownloadDependencies: cfg.autoDownloadDependencies,
    hasGithubToken: hasToken,
    githubTokenMasked: masked,
  };
}

async function resolveRimWorldModsFolder(rawInput: string): Promise<{
  resolvedPath: string;
  autoResolvedFromExe: boolean;
  createdModsDir: boolean;
}> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Folder path cannot be empty.');
  }

  const normalized = path.resolve(trimmed);
  let exists = false;
  try {
    const stat = await fsp.stat(normalized);
    if (!stat.isDirectory()) {
      throw new Error('Selected path is not a directory.');
    }
    exists = true;
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code !== 'ENOENT') {
      throw err;
    }
  }

  // A folder holding the game executable is the install root, not a Mods
  // folder; resolve it to <root>/Mods (1.6 and 1.7 exe names both count).
  let autoResolvedFromExe = false;
  let targetPath = normalized;

  if (exists && findRimWorldExe(normalized)) {
    autoResolvedFromExe = true;
    targetPath = path.join(normalized, 'Mods');
  }

  let createdModsDir = false;
  if (!fs.existsSync(targetPath)) {
    await ensureDir(targetPath);
    createdModsDir = true;
  }

  return {
    resolvedPath: targetPath,
    autoResolvedFromExe,
    createdModsDir,
  };
}

function extractXmlTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? match[1].trim() : '';
}

function extractSupportedVersions(xml: string): string[] {
  const blockMatch = xml.match(/<supportedVersions>([\s\S]*?)<\/supportedVersions>/i);
  // Declares nothing -> empty list, so the UI shows no version badge.
  if (!blockMatch) return [];
  const items = Array.from(blockMatch[1].matchAll(/<li>(.*?)<\/li>/gi))
    .map((m) => m[1].trim())
    .filter(Boolean);
  return items;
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

async function runGit(
  cwd: string,
  args: string[]
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync('git', args, {
    cwd,
    timeout: 25000,
    maxBuffer: 1024 * 1024 * 4,
    windowsHide: true,
    shell: false,
  });
}

function getSteamCmdCandidatePaths(savedPath: string): string[] {
  const candidates: string[] = [];
  if (savedPath && savedPath.trim()) {
    candidates.push(savedPath.trim());
  }

  const systemDrive = process.env.SystemDrive || '';
  const windowsDefaults = [
    path.resolve(process.cwd(), 'tools', 'steamcmd', 'steamcmd.exe'),
    ...(systemDrive ? [path.join(systemDrive + path.sep, 'steamcmd', 'steamcmd.exe')] : []),
    ...(process.env['ProgramFiles(x86)']
      ? [path.join(process.env['ProgramFiles(x86)'], 'SteamCMD', 'steamcmd.exe')]
      : []),
    ...(process.env.ProgramFiles
      ? [path.join(process.env.ProgramFiles, 'SteamCMD', 'steamcmd.exe')]
      : []),
  ];

  for (const p of windowsDefaults) {
    if (!candidates.includes(p)) candidates.push(p);
  }

  if (fs.existsSync('D:\\')) {
    const dPath = 'D:\\steamcmd\\steamcmd.exe';
    if (!candidates.includes(dPath)) candidates.push(dPath);
  }

  if (process.platform !== 'win32') {
    const unixCandidates = [
      path.resolve(process.cwd(), 'tools', 'steamcmd', 'steamcmd.exe'),
      '/usr/games/steamcmd',
      '/usr/bin/steamcmd',
    ];
    for (const p of unixCandidates) {
      if (!candidates.includes(p)) candidates.push(p);
    }
  }

  return candidates;
}

function getSteamCmdInstallTarget(): { dir: string; exe: string } {
  if (process.platform === 'win32') {
    return {
      dir: 'C:\\steamcmd',
      exe: 'C:\\steamcmd\\steamcmd.exe',
    };
  }
  const dir = path.resolve(process.cwd(), 'tools', 'steamcmd');
  return {
    dir,
    exe: path.join(dir, 'steamcmd.exe'),
  };
}

async function detectExistingSteamCmd(savedPath: string): Promise<{
  foundPath: string | null;
  checkedPaths: string[];
}> {
  const candidates = getSteamCmdCandidatePaths(savedPath);
  for (const candidate of candidates) {
    try {
      const st = await fsp.stat(candidate);
      if (st.isFile()) {
        return { foundPath: candidate, checkedPaths: candidates };
      }
    } catch {
      // candidate not present
    }
  }
  return { foundPath: null, checkedPaths: candidates };
}

async function runSilentSteamCmdVerification(exePath: string): Promise<void> {
  // Run native SteamCMD check silently with windowsHide: true and shell: false
  const isNativeExecutable =
    process.platform === 'win32' || !exePath.toLowerCase().endsWith('.exe');
  if (!isNativeExecutable) {
    await fsp.access(exePath, fs.constants.R_OK);
    return;
  }
  try {
    await execFileAsync(exePath, ['+quit'], {
      cwd: path.dirname(exePath),
      timeout: 20000,
      windowsHide: true,
      shell: false,
    });
  } catch {
    // SteamCMD may exit non-zero on first self-update pass; binary remains valid
  }
}

async function extractSteamCmdZip(zipPath: string, destDir: string): Promise<void> {
  await ensureDir(destDir);
  if (process.platform === 'win32') {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Expand-Archive -LiteralPath $env:STEAMCMD_ZIP -DestinationPath $env:STEAMCMD_DIR -Force',
      ],
      {
        windowsHide: true,
        shell: false,
        timeout: 60000,
        env: {
          ...process.env,
          STEAMCMD_ZIP: zipPath,
          STEAMCMD_DIR: destDir,
        },
      }
    );
    return;
  }

  // Validate archive entries against path traversal before extracting
  const { stdout: listOut } = await execFileAsync('unzip', ['-Z1', zipPath], {
    windowsHide: true,
    shell: false,
    timeout: 15000,
  });
  const normalizedDest = path.resolve(destDir);
  for (const entry of listOut.split(/\r?\n/)) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (path.isAbsolute(trimmed) || trimmed.includes('..')) {
      throw new Error(`Unsafe archive entry detected: ${trimmed}`);
    }
    const target = path.resolve(normalizedDest, trimmed);
    if (!target.startsWith(normalizedDest + path.sep) && target !== normalizedDest) {
      throw new Error(`Archive entry escapes destination: ${trimmed}`);
    }
  }

  await execFileAsync('unzip', ['-o', zipPath, '-d', destDir], {
    windowsHide: true,
    shell: false,
    timeout: 60000,
  });
}

async function getGitRepoInfo(repoDir: string) {
  const gitDir = path.join(repoDir, '.git');
  if (!fs.existsSync(gitDir)) {
    return { isGit: false as const };
  }
  try {
    const [{ stdout: branchOut }, { stdout: hashOut }, { stdout: remoteOut }] =
      await Promise.all([
        runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']),
        runGit(repoDir, ['rev-parse', '--short', 'HEAD']),
        runGit(repoDir, ['config', '--get', 'remote.origin.url']).catch(() => ({
          stdout: '',
        })),
      ]);
    return {
      isGit: true as const,
      branch: branchOut.trim() || 'main',
      shortHash: hashOut.trim() || 'unknown',
      remoteUrl: remoteOut.trim(),
    };
  } catch {
    return { isGit: false as const };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use((req: Request, res: Response, next) => {
    const host = (req.headers.host ?? '').toLowerCase();
    if (!ALLOWED_HOSTS.has(host)) {
      res.status(403).json({ error: 'Unexpected Host header.' });
      return;
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin?.toLowerCase();
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        res.status(403).json({ error: 'Cross-origin request blocked.' });
        return;
      }
    }
    next();
  });


  // Ensure initial config & seeded workspace exist
  await readConfig();

  // 1. Config API
  app.get('/api/config', async (_req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      res.json(sanitizePublicConfig(cfg));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/config', async (req: Request, res: Response) => {
    try {
      const current = await readConfig();
      const body = req.body as Record<string, unknown>;

      let nextModsPath = current.modsFolderPath;
      let autoResolvedFromExe = false;
      let createdModsDir = false;

      if (typeof body.modsFolderPath === 'string' && body.modsFolderPath.trim()) {
        const resolved = await resolveRimWorldModsFolder(body.modsFolderPath);
        if (!isSafeModsRoot(resolved.resolvedPath)) {
          res.status(400).json({
            error:
              'The Mods folder must be a directory named "Mods" (not a drive root or home folder).',
          });
          return;
        }
        nextModsPath = resolved.resolvedPath;
        autoResolvedFromExe = resolved.autoResolvedFromExe;
        createdModsDir = resolved.createdModsDir;
      }

      const nextTheme =
        isThemeId(body.theme) ? body.theme : current.theme;

      const nextSteamCmd =
        typeof body.steamCmdPath === 'string' && body.steamCmdPath.trim()
          ? body.steamCmdPath.trim()
          : current.steamCmdPath;

      const nextBackup =
        typeof body.backupUpdatedMods === 'boolean'
          ? body.backupUpdatedMods
          : current.backupUpdatedMods;

      const nextAutoDeps =
        typeof body.autoDownloadDependencies === 'boolean'
          ? body.autoDownloadDependencies
          : current.autoDownloadDependencies;

      let nextToken = current.githubToken;
      if (body.clearGithubToken === true) {
        nextToken = '';
      } else if (typeof body.githubToken === 'string' && body.githubToken.trim()) {
        nextToken = body.githubToken.trim();
      }

      const updated: AppConfig = {
        modsFolderPath: nextModsPath,
        steamCmdPath: nextSteamCmd,
        theme: nextTheme,
        githubToken: nextToken,
        backupUpdatedMods: nextBackup,
        autoDownloadDependencies: nextAutoDeps,
      };

      await writeConfig(updated);
      res.json({
        ...sanitizePublicConfig(updated),
        autoResolvedFromExe,
        createdModsDir,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // 2. Folder Resolution, Browser, & OS Open
  app.post('/api/mods-folder/resolve', async (req: Request, res: Response) => {
    try {
      const selectedPath = String((req.body as { selectedPath?: string }).selectedPath ?? '');
      const resolved = await resolveRimWorldModsFolder(selectedPath);
      const current = await readConfig();
      const updated = { ...current, modsFolderPath: resolved.resolvedPath };
      await writeConfig(updated);
      res.json({
        ...resolved,
        config: sanitizePublicConfig(updated),
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/fs/browse', async (req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      const requested =
        typeof req.query.dir === 'string' && req.query.dir.trim()
          ? path.resolve(req.query.dir)
          : cfg.modsFolderPath;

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
      res.json({
        currentDir: requested,
        parentDir: parent !== requested ? parent : null,
        hasRimWorldExe,
        directories,
        quickPaths: [
          { label: 'Default Workspace Mods', path: DEFAULT_MODS_DIR },
          { label: 'App Workspace', path: process.cwd() },
          { label: 'Home Directory', path: os.homedir() },
        ],
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/mods-folder/open', async (_req: Request, res: Response) => {
    const cfg = await readConfig();
    const target = cfg.modsFolderPath;
    try {
      await ensureDir(target);
      if (process.platform === 'win32') {
        const child = spawn('explorer.exe', [target], {
          detached: true,
          stdio: 'ignore',
          shell: false,
        });
        child.unref();
      } else if (process.platform === 'darwin') {
        const child = spawn('open', [target], {
          detached: true,
          stdio: 'ignore',
          shell: false,
        });
        child.unref();
      } else {
        // Headless Linux containers typically lack a desktop session; try xdg-open safely
        const child = spawn('xdg-open', [target], {
          detached: true,
          stdio: 'ignore',
          shell: false,
        });
        child.on('error', () => {});
        child.unref();
      }
      res.json({
        ok: true,
        path: target,
        message: `Opened ${target}`,
      });
    } catch (err) {
      res.json({
        ok: false,
        path: target,
        message: (err as Error).message,
      });
    }
  });

  // 3. Scan modsFolderPath on disk for Updater & Downloaded Mods
  app.get('/api/mods/scan', async (_req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      await ensureDir(cfg.modsFolderPath);
      const entries = await fsp.readdir(cfg.modsFolderPath, {
        withFileTypes: true,
      });

      const scanned = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const modDir = path.join(cfg.modsFolderPath, entry.name);
        const aboutPath = path.join(modDir, 'About', 'About.xml');
        let name = entry.name;
        let author = 'Unknown Author';
        let packageId = `local.${entry.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
        let version = '1.0.0';
        let supportedVersions: string[] = [];
        let description = `Local mod folder inside ${cfg.modsFolderPath}`;

        if (fs.existsSync(aboutPath)) {
          const xml = await fsp.readFile(aboutPath, 'utf-8');
          name = extractXmlTag(xml, 'name') || name;
          author = extractXmlTag(xml, 'author') || author;
          packageId = extractXmlTag(xml, 'packageId') || packageId;
          version = extractXmlTag(xml, 'modVersion') || version;
          supportedVersions = extractSupportedVersions(xml);
          description = extractXmlTag(xml, 'description') || description;
        }

        const st = await fsp.stat(modDir);
        const bytes = await getFolderSizeBytes(modDir);
        const sizeInfo = formatBytes(bytes);

        scanned.push({
          folder: entry.name,
          name,
          author,
          packageId,
          version,
          supportedVersions,
          description,
          sizeLabel: sizeInfo.label,
          sizeMb: sizeInfo.mb,
          updated: st.mtime.toISOString().slice(0, 16).replace('T', ' '),
          isFcp: entry.name.startsWith('FCP-'),
          hasGit: fs.existsSync(path.join(modDir, '.git')),
        });
      }

      res.json({
        modsFolderPath: cfg.modsFolderPath,
        mods: scanned,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/mods/:folder', async (req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      if (!isSafeModsRoot(cfg.modsFolderPath)) {
        res.status(400).json({
          error: 'The configured Mods folder is not safe to delete from.',
        });
        return;
      }
      const folder = String(req.params.folder || '').trim();
      if (!/^[A-Za-z0-9._-]+$/.test(folder)) {
        res.status(400).json({ error: 'Invalid mod folder name.' });
        return;
      }
      const target = isConfinedChild(cfg.modsFolderPath, folder);
      if (!target) {
        res.status(400).json({ error: 'Invalid mod folder path.' });
        return;
      }
      await fsp.rm(target, { recursive: true, force: true });
      res.json({ ok: true, removed: folder });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // 4. Install Workshop item into modsFolderPath (SteamCMD target integration)
  app.post('/api/steamcmd/install', async (req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      const body = req.body as {
        workshopId?: string;
        name?: string;
        author?: string;
        version?: string;
        description?: string;
        gameVersions?: string[];
      };
      const workshopId = String(body.workshopId ?? '').trim();
      if (!/^[A-Za-z0-9._-]+$/.test(workshopId)) {
        res.status(400).json({ error: 'Invalid workshopId.' });
        return;
      }

      const modDir = isConfinedChild(cfg.modsFolderPath, workshopId);
      if (!modDir) {
        res.status(400).json({ error: 'Invalid mod folder target.' });
        return;
      }

      const aboutDir = path.join(modDir, 'About');
      await ensureDir(aboutDir);
      const versions = Array.isArray(body.gameVersions) && body.gameVersions.length > 0
        ? body.gameVersions
        : ['1.5'];
      const versionsXml = versions.map((v) => `    <li>${v}</li>`).join('\n');
      const xml = `<?xml version="1.0" encoding="utf-8"?>
<ModMetaData>
  <name>${body.name || workshopId}</name>
  <author>${body.author || 'Steam Workshop'}</author>
  <packageId>workshop.${workshopId}</packageId>
  <modVersion>${body.version || '1.5.0'}</modVersion>
  <supportedVersions>
${versionsXml}
  </supportedVersions>
  <description>${body.description || 'Downloaded via SteamCMD Workshop Downloader.'}</description>
</ModMetaData>
`;
      await fsp.writeFile(path.join(aboutDir, 'About.xml'), xml, 'utf-8');
      res.json({ ok: true, installedPath: modDir });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // 4b. SteamCMD Auto-Detect & Auto-Install Endpoints
  app.get('/api/steamcmd/status', async (_req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      const detected = await detectExistingSteamCmd(cfg.steamCmdPath);
      res.json({
        configuredPath: cfg.steamCmdPath,
        found: Boolean(detected.foundPath),
        foundPath: detected.foundPath,
        checkedPaths: detected.checkedPaths,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/steamcmd/auto-setup', async (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendStatus = (
      phase: 'checking' | 'downloading' | 'extracting' | 'ready' | 'error',
      label: string,
      steamCmdPath?: string
    ) => {
      res.write(
        `event: status\ndata: ${JSON.stringify({ phase, label, steamCmdPath })}\n\n`
      );
    };

    const sendLog = (line: string) => {
      res.write(`event: log\ndata: ${JSON.stringify({ line })}\n\n`);
    };

    const sendDone = (payload: {
      ok: boolean;
      status: string;
      steamCmdPath: string;
      installed: boolean;
      error?: string;
    }) => {
      res.write(`event: done\ndata: ${JSON.stringify(payload)}\n\n`);
      res.end();
    };

    try {
      const cfg = await readConfig();
      sendStatus('checking', 'Checking SteamCMD installation...');
      sendLog('Scanning saved path and standard SteamCMD locations...');

      const { foundPath, checkedPaths } = await detectExistingSteamCmd(
        cfg.steamCmdPath
      );
      for (const p of checkedPaths) {
        sendLog(`Checked: ${p}${p === foundPath ? ' [FOUND]' : ' [not found]'}`);
      }

      if (foundPath) {
        if (foundPath !== cfg.steamCmdPath) {
          await writeConfig({ ...cfg, steamCmdPath: foundPath });
          sendLog(`Saved SteamCMD path to config: ${foundPath}`);
        }
        sendLog('Verifying SteamCMD silently (windowsHide: true, shell: false)...');
        await runSilentSteamCmdVerification(foundPath);
        sendStatus('ready', 'Ready', foundPath);
        sendLog(`SteamCMD Ready at ${foundPath}`);
        sendDone({
          ok: true,
          status: 'Ready',
          steamCmdPath: foundPath,
          installed: false,
        });
        return;
      }

      // Not found: download steamcmd.zip and extract into install directory
      const target = getSteamCmdInstallTarget();
      await ensureDir(target.dir);
      const zipPath = path.join(target.dir, 'steamcmd.zip');

      sendStatus('downloading', 'Downloading SteamCMD...');
      sendLog(`SteamCMD not found. Downloading ${STEAMCMD_ZIP_URL}...`);

      const dlRes = await fetch(STEAMCMD_ZIP_URL);
      if (!dlRes.ok || !dlRes.body) {
        throw new Error(`Failed to download SteamCMD (${dlRes.status})`);
      }

      const totalBytes = Number(dlRes.headers.get('content-length') || 0);
      const reader = dlRes.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;
      let lastReportedPct = -10;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          if (totalBytes > 0) {
            const pct = Math.floor((received / totalBytes) * 100);
            if (pct - lastReportedPct >= 25) {
              lastReportedPct = pct;
              sendLog(
                `Downloading SteamCMD... ${pct}% (${(received / (1024 * 1024)).toFixed(2)} MB)`
              );
            }
          }
        }
      }

      const zipBuffer = Buffer.concat(chunks);
      await fsp.writeFile(zipPath, zipBuffer);
      sendLog(
        `Downloaded steamcmd.zip (${(zipBuffer.byteLength / (1024 * 1024)).toFixed(2)} MB)`
      );

      sendStatus('extracting', 'Extracting...');
      sendLog(`Extracting steamcmd.zip into ${target.dir}...`);
      await extractSteamCmdZip(zipPath, target.dir);
      await fsp.rm(zipPath, { force: true });

      if (!fs.existsSync(target.exe)) {
        throw new Error(`Extraction completed, but ${target.exe} was not found.`);
      }

      await writeConfig({ ...cfg, steamCmdPath: target.exe });
      sendLog(`Saved ${target.exe} to local config.`);
      sendLog('Running silent SteamCMD verification (windowsHide: true, shell: false)...');
      await runSilentSteamCmdVerification(target.exe);

      sendStatus('ready', 'Ready', target.exe);
      sendLog(`SteamCMD Ready at ${target.exe}`);
      sendDone({
        ok: true,
        status: 'Ready',
        steamCmdPath: target.exe,
        installed: true,
      });
    } catch (err) {
      const msg = (err as Error).message;
      sendStatus('error', `SteamCMD setup error: ${msg}`);
      sendLog(`Error: ${msg}`);
      sendDone({
        ok: false,
        status: 'Error',
        steamCmdPath: '',
        installed: false,
        error: msg,
      });
    }
  });

  // 5. Git-Backed FCP Tab Endpoints
  app.get('/api/fcp/repos', async (_req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      await ensureDir(cfg.modsFolderPath);

      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'RimWorld-Mod-Updater',
      };
      if (cfg.githubToken.trim()) {
        headers.Authorization = `Bearer ${cfg.githubToken.trim()}`;
      }

      let githubRepos: Array<{
        id: number;
        name: string;
        full_name: string;
        html_url: string;
        description: string | null;
        default_branch: string;
        updated_at: string;
        stargazers_count: number;
        size: number;
      }> = [];
      let rateLimit = {
        limit: cfg.githubToken.trim() ? '5000' : '60',
        remaining: '—',
        authenticated: Boolean(cfg.githubToken.trim()),
      };
      let githubError: string | null = null;

      try {
        const ghRes = await fetch(
          'https://api.github.com/orgs/FalloutCollaborationProject/repos?per_page=100',
          { headers }
        );
        rateLimit = {
          limit: ghRes.headers.get('x-ratelimit-limit') || rateLimit.limit,
          remaining: ghRes.headers.get('x-ratelimit-remaining') || '—',
          authenticated: Boolean(cfg.githubToken.trim()),
        };

        if (!ghRes.ok) {
          const errBody = await ghRes.text();
          githubError = `GitHub API ${ghRes.status}: ${errBody.slice(0, 160)}`;
        } else {
          const allRepos = (await ghRes.json()) as typeof githubRepos;
          githubRepos = allRepos
            .filter(
              (r) =>
                r.name.startsWith('FCP-') && !EXCLUDED_FCP_REPOS.has(r.name)
            )
            .sort((a, b) => a.name.localeCompare(b.name));
        }
      } catch (err) {
        githubError = (err as Error).message;
      }

      // Scan modsFolderPath for local FCP-* folders
      const diskEntries = await fsp.readdir(cfg.modsFolderPath, {
        withFileTypes: true,
      });
      const localFcpDirs = diskEntries
        .filter(
          (e) =>
            e.isDirectory() &&
            e.name.startsWith('FCP-') &&
            !EXCLUDED_FCP_REPOS.has(e.name)
        )
        .map((e) => e.name);

      const localDetailsMap = new Map<
        string,
        {
          isGit: boolean;
          branch?: string;
          shortHash?: string;
          remoteUrl?: string;
          localPath: string;
        }
      >();

      for (const dirName of localFcpDirs) {
        const fullDir = path.join(cfg.modsFolderPath, dirName);
        const gitInfo = await getGitRepoInfo(fullDir);
        localDetailsMap.set(dirName, {
          ...gitInfo,
          localPath: fullDir,
        });
      }

      const installedMods = [];
      const availableMods = [];
      const matchedNames = new Set<string>();

      for (const repo of githubRepos) {
        const local = localDetailsMap.get(repo.name);
        if (local) {
          matchedNames.add(repo.name);
          installedMods.push({
            name: repo.name,
            description: repo.description || 'Fallout Collaboration Project module.',
            htmlUrl: repo.html_url,
            defaultBranch: repo.default_branch || 'main',
            updatedAt: repo.updated_at,
            stars: repo.stargazers_count,
            sizeKb: repo.size,
            isGit: local.isGit,
            branch: local.branch || repo.default_branch || 'main',
            shortHash: local.shortHash || null,
            localPath: local.localPath,
            inGithubOrg: true,
          });
        } else {
          availableMods.push({
            name: repo.name,
            description: repo.description || 'Fallout Collaboration Project module.',
            htmlUrl: repo.html_url,
            defaultBranch: repo.default_branch || 'main',
            updatedAt: repo.updated_at,
            stars: repo.stargazers_count,
            sizeKb: repo.size,
          });
        }
      }

      // Include any local FCP-* folder not returned by GitHub (e.g. if GitHub failed or local custom)
      for (const dirName of localFcpDirs) {
        if (matchedNames.has(dirName)) continue;
        const local = localDetailsMap.get(dirName)!;
        installedMods.push({
          name: dirName,
          description: 'Local Fallout Collaboration Project folder detected on disk.',
          htmlUrl: `https://github.com/FalloutCollaborationProject/${dirName}`,
          defaultBranch: local.branch || 'main',
          updatedAt: new Date().toISOString(),
          stars: 0,
          sizeKb: 0,
          isGit: local.isGit,
          branch: local.branch || 'main',
          shortHash: local.shortHash || null,
          localPath: local.localPath,
          inGithubOrg: false,
        });
      }

      res.json({
        modsFolderPath: cfg.modsFolderPath,
        installedMods,
        availableMods,
        rateLimit,
        githubError,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/fcp/check-updates', async (req: Request, res: Response) => {
    try {
      const cfg = await readConfig();
      const body = req.body as { repos?: string[] };
      const entries = await fsp.readdir(cfg.modsFolderPath, {
        withFileTypes: true,
      });

      const targetNames =
        Array.isArray(body.repos) && body.repos.length > 0
          ? body.repos.filter(isValidFcpRepoName)
          : entries
              .filter((e) => e.isDirectory() && isValidFcpRepoName(e.name))
              .map((e) => e.name);

      const results: Record<
        string,
        {
          isGit: boolean;
          branch?: string;
          shortHash?: string;
          behind: number;
          ahead: number;
          error?: string;
        }
      > = {};

      for (const repoName of targetNames) {
        const repoDir = isConfinedChild(cfg.modsFolderPath, repoName);
        if (!repoDir || !fs.existsSync(repoDir)) continue;

        const info = await getGitRepoInfo(repoDir);
        if (!info.isGit) {
          results[repoName] = { isGit: false, behind: 0, ahead: 0 };
          continue;
        }

        const branch = info.branch;
        if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith('-')) {
          results[repoName] = {
            isGit: true,
            branch,
            shortHash: info.shortHash,
            behind: 0,
            ahead: 0,
            error: 'Invalid branch name',
          };
          continue;
        }

        try {
          await runGit(repoDir, ['fetch', 'origin']);
          const { stdout: countOut } = await runGit(repoDir, [
            'rev-list',
            '--left-right',
            '--count',
            `origin/${branch}...HEAD`,
          ]);
          const parts = countOut.trim().split(/\s+/);
          const behind = Number.parseInt(parts[0] || '0', 10) || 0;
          const ahead = Number.parseInt(parts[1] || '0', 10) || 0;
          results[repoName] = {
            isGit: true,
            branch,
            shortHash: info.shortHash,
            behind,
            ahead,
          };
        } catch (err) {
          results[repoName] = {
            isGit: true,
            branch,
            shortHash: info.shortHash,
            behind: 0,
            ahead: 0,
            error: (err as Error).message,
          };
        }
      }

      res.json({ results });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/fcp/git-stream', async (req: Request, res: Response) => {
    const action = String(req.query.action || '');
    const repo = String(req.query.repo || '');

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendLog = (line: string) => {
      res.write(`event: log\ndata: ${JSON.stringify({ line })}\n\n`);
    };

    const sendDone = (ok: boolean, message: string) => {
      res.write(`event: done\ndata: ${JSON.stringify({ ok, message })}\n\n`);
      res.end();
    };

    const spawnAndStream = (commandArgs: string[], cwd: string): Promise<number> => {
      return new Promise((resolve) => {
        sendLog(`$ git ${commandArgs.join(' ')}`);
        const child = spawn('git', commandArgs, {
          cwd,
          shell: false,
          env: {
            ...process.env,
            GIT_TERMINAL_PROMPT: '0',
          },
        });

        const handleChunk = (chunk: Buffer) => {
          const text = chunk.toString('utf-8');
          for (const rawLine of text.split(/\r?\n|\r/)) {
            if (rawLine.trim()) {
              sendLog(rawLine);
            }
          }
        };

        child.stdout.on('data', handleChunk);
        child.stderr.on('data', handleChunk);
        child.on('error', (err) => {
          sendLog(`Error: ${err.message}`);
          resolve(1);
        });
        child.on('close', (code) => {
          resolve(code ?? 1);
        });
      });
    };

    try {
      const cfg = await readConfig();
      await ensureDir(cfg.modsFolderPath);

      if (action === 'install') {
        if (!isValidFcpRepoName(repo)) {
          sendLog(`Rejected invalid repository name: ${repo}`);
          sendDone(false, 'Invalid repository name');
          return;
        }
        const target = isConfinedChild(cfg.modsFolderPath, repo);
        if (!target) {
          sendDone(false, 'Invalid target path');
          return;
        }
        if (fs.existsSync(target)) {
          sendLog(`Folder ${repo} already exists inside ${cfg.modsFolderPath}.`);
          sendDone(false, 'Folder already exists');
          return;
        }

        const repoUrl = `https://github.com/FalloutCollaborationProject/${repo}.git`;
        const code = await spawnAndStream(
          ['clone', '--progress', '--recurse-submodules', repoUrl],
          cfg.modsFolderPath
        );
        sendDone(
          code === 0,
          code === 0
            ? `Successfully cloned ${repo}`
            : `git clone exited with code ${code}`
        );
        return;
      }

      if (action === 'migrate') {
        if (!isValidFcpRepoName(repo)) {
          sendDone(false, 'Invalid repository name');
          return;
        }
        const target = isConfinedChild(cfg.modsFolderPath, repo);
        if (!target) {
          sendDone(false, 'Invalid target path');
          return;
        }

        if (fs.existsSync(target)) {
          const backupRoot = path.join(cfg.modsFolderPath, '.fcp-non-git-backups');
          await ensureDir(backupRoot);
          const backupDest = path.join(backupRoot, `${repo}-${Date.now()}`);
          sendLog(`Backing up existing Non-Git folder to ${backupDest}...`);
          await fsp.rename(target, backupDest);
        }

        const repoUrl = `https://github.com/FalloutCollaborationProject/${repo}.git`;
        const code = await spawnAndStream(
          ['clone', '--progress', '--recurse-submodules', repoUrl],
          cfg.modsFolderPath
        );
        sendDone(
          code === 0,
          code === 0
            ? `Migrated ${repo} to Git repository`
            : `Migration failed with exit code ${code}`
        );
        return;
      }

      if (action === 'update') {
        if (!isValidFcpRepoName(repo)) {
          sendDone(false, 'Invalid repository name');
          return;
        }
        const target = isConfinedChild(cfg.modsFolderPath, repo);
        if (!target || !fs.existsSync(path.join(target, '.git'))) {
          sendLog(`No .git folder found for ${repo}.`);
          sendDone(false, 'Not a Git repository');
          return;
        }
        const code = await spawnAndStream(['pull', '--progress'], target);
        sendDone(
          code === 0,
          code === 0
            ? `Updated ${repo}`
            : `git pull exited with code ${code}`
        );
        return;
      }

      if (action === 'update-all') {
        const entries = await fsp.readdir(cfg.modsFolderPath, {
          withFileTypes: true,
        });
        const gitRepos = entries
          .filter(
            (e) =>
              e.isDirectory() &&
              isValidFcpRepoName(e.name) &&
              fs.existsSync(path.join(cfg.modsFolderPath, e.name, '.git'))
          )
          .map((e) => e.name);

        if (gitRepos.length === 0) {
          sendLog('No Git-backed FCP-* repositories found to update.');
          sendDone(true, 'Nothing to update');
          return;
        }

        let failures = 0;
        for (const repoName of gitRepos) {
          sendLog(`--- Updating ${repoName} ---`);
          const target = path.join(cfg.modsFolderPath, repoName);
          const code = await spawnAndStream(['pull', '--progress'], target);
          if (code !== 0) failures += 1;
        }
        sendDone(
          failures === 0,
          failures === 0
            ? `Updated ${gitRepos.length} FCP repository(s)`
            : `Completed with ${failures} error(s)`
        );
        return;
      }

      sendDone(false, 'Unknown git action');
    } catch (err) {
      sendLog(`Fatal error: ${(err as Error).message}`);
      sendDone(false, (err as Error).message);
    }
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`RimWorld Mod Updater server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
