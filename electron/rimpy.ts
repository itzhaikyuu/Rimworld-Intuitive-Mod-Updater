import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RimPyDetectionResult {
  present: boolean;
  installed: boolean;
  initialized: boolean;
  dataDir: string;
  configIniPath: string;
  executablePath: string | null;
  isRunning: boolean;
}

export interface RimPySyncResult {
  updated: boolean;
  configIniPath: string;
  skippedReason?: 'rimpy_running' | 'write_error';
  warning?: string;
}

export function getRimPyDataDir(
  platform: NodeJS.Platform = process.platform
): string {
  if (platform === 'win32') {
    const userProfile = process.env.USERPROFILE || os.homedir();
    return path.join(userProfile, 'AppData', 'LocalLow', 'RimPy Mod Manager');
  }
  if (platform === 'darwin') {
    return path.join(
      os.homedir(),
      'Library',
      'Application Support',
      'RimPy Mod Manager'
    );
  }
  return path.join(os.homedir(), '.config', 'RimPy Mod Manager');
}

function getStandardRimPyExecutableCandidates(
  platform: NodeJS.Platform = process.platform
): string[] {
  const candidates: string[] = [];
  const exeNames = platform === 'win32' ? ['RimPy.exe'] : ['RimPy', 'rimpy'];

  const pathEnv = process.env.PATH || '';
  if (pathEnv) {
    for (const dir of pathEnv.split(path.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      for (const exeName of exeNames) {
        candidates.push(path.join(trimmed, exeName));
      }
    }
  }

  if (platform === 'win32') {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const programFilesX86 =
      process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

    candidates.push(
      path.join(localAppData, 'RimPy', 'RimPy.exe'),
      path.join(localAppData, 'Programs', 'RimPy', 'RimPy.exe'),
      path.join(programFiles, 'RimPy', 'RimPy.exe'),
      path.join(programFilesX86, 'RimPy', 'RimPy.exe'),
      path.join(
        `${process.env.SystemDrive || 'C:'}${path.sep}`,
        'RimPy',
        'RimPy.exe'
      )
    );
  } else if (platform === 'darwin') {
    candidates.push(
      '/Applications/RimPy.app/Contents/MacOS/RimPy',
      '/Applications/RimPy.app',
      path.join(os.homedir(), 'Applications', 'RimPy.app')
    );
  } else {
    candidates.push(
      '/usr/bin/rimpy',
      '/usr/local/bin/rimpy',
      path.join(os.homedir(), '.local', 'bin', 'rimpy'),
      '/opt/RimPy/RimPy'
    );
  }

  return Array.from(new Set(candidates));
}

export function findRimPyExecutable(
  platform: NodeJS.Platform = process.platform
): string | null {
  for (const candidate of getStandardRimPyExecutableCandidates(platform)) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // ignore inaccessible paths
    }
  }
  return null;
}

export async function isRimPyRunning(
  platform: NodeJS.Platform = process.platform
): Promise<boolean> {
  try {
    if (platform === 'win32') {
      const { stdout } = await execFileAsync(
        'tasklist',
        ['/FI', 'IMAGENAME eq RimPy.exe', '/FO', 'CSV', '/NH'],
        { windowsHide: true, timeout: 4000 }
      );
      return stdout.toLowerCase().includes('rimpy.exe');
    }
    const { stdout } = await execFileAsync('pgrep', ['-i', '-x', 'rimpy'], {
      timeout: 4000,
    });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Reads the folders RimPy itself is using, from its own config.ini.
 *
 * RimPy keeps no instances: its `local` folder *is* the mod list being edited,
 * and `config` is the Config folder the game reads. Reading them is what lets
 * RIMU build an instance that matches the setup RimPy had, instead of guessing
 * from RIMU's own settings.
 */
export async function readRimPyFolders(dataDirOverride?: string): Promise<{
  local: string;
  config: string;
  game: string;
}> {
  const configIniPath = path.join(
    dataDirOverride || getRimPyDataDir(),
    'config.ini'
  );
  const folders = { local: '', config: '', game: '' };
  let raw = '';
  try {
    raw = await fsp.readFile(configIniPath, 'utf-8');
  } catch {
    return folders;
  }

  let inFolders = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      inFolders = trimmed.toLowerCase() === '[folders]';
      continue;
    }
    if (!inFolders) continue;
    const match = /^(local|config|game)\s*=\s*(.+)$/i.exec(trimmed);
    if (!match) continue;
    const key = match[1].toLowerCase() as 'local' | 'config' | 'game';
    const value = match[2].trim().replace(/^"|"$/g, '');
    if (value && !folders[key]) folders[key] = value;
  }

  return folders;
}

export async function detectRimPy(): Promise<RimPyDetectionResult> {
  const dataDir = getRimPyDataDir();
  const configIniPath = path.join(dataDir, 'config.ini');

  let initialized = false;
  try {
    initialized =
      fs.existsSync(configIniPath) && fs.statSync(configIniPath).isFile();
  } catch {
    initialized = false;
  }

  const executablePath = findRimPyExecutable();
  const present = initialized || Boolean(executablePath);
  const isRunning = present ? await isRimPyRunning() : false;

  return {
    present,
    // Installed means the program itself is there. A machine that uninstalled
    // RimPy keeps its `config.ini` in AppData, which must not read as "RimPy is
    // here" — it only means there are leftover settings.
    installed: Boolean(executablePath),
    initialized,
    dataDir,
    configIniPath,
    executablePath,
    isRunning,
  };
}

/**
 * Updates RimPy's config.ini [Folders] section with the active RIMU instance's
 * local mods folder and config folder while preserving the default game_folder.
 */
export async function updateRimPyConfigIni(params: {
  modsDir: string;
  configDir: string;
  gameFolder?: string;
  dataDir?: string;
}): Promise<RimPySyncResult> {
  const dataDir = params.dataDir || getRimPyDataDir();
  const configIniPath = path.join(dataDir, 'config.ini');

  const running = await isRimPyRunning();
  if (running) {
    return {
      updated: false,
      configIniPath,
      skippedReason: 'rimpy_running',
      warning:
        'RimPy is currently running. Skipped updating RimPy config.ini so RimPy does not overwrite changes on exit.',
    };
  }

  let lines: string[] = [];
  if (fs.existsSync(configIniPath)) {
    const raw = await fsp.readFile(configIniPath, 'utf-8');
    lines = raw.split(/\r?\n/);
  }

  let inFolders = false;
  let foundFoldersSection = false;
  let updatedLocal = false;
  let updatedConfig = false;
  let hasGame = false;

  const outLines: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      if (inFolders) {
        if (!updatedLocal) outLines.push(`local = ${params.modsDir}`);
        if (!updatedConfig) outLines.push(`config = ${params.configDir}`);
        if (!hasGame && params.gameFolder) {
          outLines.push(`game = ${params.gameFolder}`);
        }
        updatedLocal = true;
        updatedConfig = true;
      }
      inFolders = trimmed.toLowerCase() === '[folders]';
      if (inFolders) foundFoldersSection = true;
      outLines.push(line);
      continue;
    }

    if (inFolders) {
      if (/^local\s*=/i.test(trimmed)) {
        outLines.push(`local = ${params.modsDir}`);
        updatedLocal = true;
        continue;
      }
      if (/^config\s*=/i.test(trimmed)) {
        outLines.push(`config = ${params.configDir}`);
        updatedConfig = true;
        continue;
      }
      if (/^game\s*=/i.test(trimmed)) {
        hasGame = true;
      }
    }

    outLines.push(line);
  }

  if (inFolders) {
    if (!updatedLocal) outLines.push(`local = ${params.modsDir}`);
    if (!updatedConfig) outLines.push(`config = ${params.configDir}`);
    if (!hasGame && params.gameFolder) {
      outLines.push(`game = ${params.gameFolder}`);
    }
  } else if (!foundFoldersSection) {
    if (outLines.length > 0 && outLines[outLines.length - 1] !== '') {
      outLines.push('');
    }
    outLines.push('[Folders]');
    if (params.gameFolder) outLines.push(`game = ${params.gameFolder}`);
    outLines.push(`config = ${params.configDir}`);
    outLines.push(`local = ${params.modsDir}`);
  }

  try {
    await fsp.mkdir(dataDir, { recursive: true });
    await fsp.writeFile(configIniPath, outLines.join('\n'), 'utf-8');
    return { updated: true, configIniPath };
  } catch (err) {
    return {
      updated: false,
      configIniPath,
      skippedReason: 'write_error',
      warning: `Failed to write RimPy config.ini: ${(err as Error).message}`,
    };
  }
}
