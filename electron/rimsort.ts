import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RimSortDetectionResult {
  present: boolean;
  initialized: boolean;
  dataDir: string;
  settingsJsonPath: string;
  instancesDir: string;
  executablePath: string | null;
  isRunning: boolean;
}

export interface RimSortRegistrationResult {
  updated: boolean;
  settingsJsonPath: string;
  skippedReason?: 'rimsort_running' | 'malformed_settings' | 'write_error';
  warning?: string;
}

export function getRimSortDataDir(
  platform: NodeJS.Platform = process.platform
): string {
  if (platform === 'win32') {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'RimSort');
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'RimSort');
  }
  const xdgDataHome =
    process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdgDataHome, 'RimSort');
}

function getStandardRimSortExecutableCandidates(
  platform: NodeJS.Platform = process.platform
): string[] {
  const candidates: string[] = [];
  const exeNames =
    platform === 'win32' ? ['RimSort.exe'] : ['RimSort', 'rimsort'];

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
      path.join(localAppData, 'Programs', 'RimSort', 'RimSort.exe'),
      path.join(localAppData, 'RimSort', 'RimSort.exe'),
      path.join(programFiles, 'RimSort', 'RimSort.exe'),
      path.join(programFilesX86, 'RimSort', 'RimSort.exe'),
      'C:\\RimSort\\RimSort.exe',
      'D:\\RimSort\\RimSort.exe'
    );
  } else if (platform === 'darwin') {
    candidates.push(
      '/Applications/RimSort.app/Contents/MacOS/RimSort',
      '/Applications/RimSort.app',
      path.join(os.homedir(), 'Applications', 'RimSort.app', 'Contents', 'MacOS', 'RimSort'),
      path.join(os.homedir(), 'Applications', 'RimSort.app')
    );
  } else {
    candidates.push(
      '/usr/bin/rimsort',
      '/usr/local/bin/rimsort',
      path.join(os.homedir(), '.local', 'bin', 'rimsort'),
      '/opt/RimSort/RimSort',
      path.join(os.homedir(), 'Applications', 'RimSort.AppImage')
    );
  }

  return Array.from(new Set(candidates));
}

export function findRimSortExecutable(
  platform: NodeJS.Platform = process.platform
): string | null {
  for (const candidate of getStandardRimSortExecutableCandidates(platform)) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // ignore inaccessible candidate paths
    }
  }
  return null;
}

export async function isRimSortRunning(
  platform: NodeJS.Platform = process.platform
): Promise<boolean> {
  try {
    if (platform === 'win32') {
      const { stdout } = await execFileAsync(
        'tasklist',
        ['/FI', 'IMAGENAME eq RimSort.exe', '/FO', 'CSV', '/NH'],
        { windowsHide: true, timeout: 4000 }
      );
      return stdout.toLowerCase().includes('rimsort.exe');
    }

    const { stdout } = await execFileAsync('pgrep', ['-i', '-x', 'rimsort'], {
      timeout: 4000,
    });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

export async function detectRimSort(): Promise<RimSortDetectionResult> {
  const dataDir = getRimSortDataDir();
  const settingsJsonPath = path.join(dataDir, 'settings.json');
  const instancesDir = path.join(dataDir, 'instances');

  let hasSettings = false;
  let hasInstancesDir = false;

  try {
    hasSettings =
      fs.existsSync(settingsJsonPath) && fs.statSync(settingsJsonPath).isFile();
  } catch {
    hasSettings = false;
  }

  try {
    hasInstancesDir =
      fs.existsSync(instancesDir) && fs.statSync(instancesDir).isDirectory();
  } catch {
    hasInstancesDir = false;
  }

  const initialized = hasSettings || hasInstancesDir;
  const executablePath = findRimSortExecutable();
  const present = initialized || Boolean(executablePath);
  const isRunning = present ? await isRimSortRunning() : false;

  return {
    present,
    initialized,
    dataDir,
    settingsJsonPath,
    instancesDir,
    executablePath,
    isRunning,
  };
}

function normalizeRunArgs(
  existingArgs: unknown,
  saveDataDir: string
): string[] {
  const list: string[] = Array.isArray(existingArgs)
    ? existingArgs.filter((v): v is string => typeof v === 'string')
    : typeof existingArgs === 'string' && existingArgs.trim()
      ? existingArgs.trim().split(/\s+/)
      : [];

  const filtered: string[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const arg = list[i].trim();
    if (!arg) continue;
    const lower = arg.toLowerCase();
    if (lower.startsWith('-savedatafolder=')) {
      continue;
    }
    if (lower === '-savedatafolder') {
      // Skip separate value token if present
      if (i + 1 < list.length && !list[i + 1].startsWith('-')) {
        i += 1;
      }
      continue;
    }
    filtered.push(arg);
  }

  filtered.push(`-savedatafolder=${saveDataDir}`);
  return filtered;
}

export async function registerInstanceInRimSortSettings(params: {
  instanceName: string;
  instanceRoot: string;
  modsDir: string;
  configDir: string;
  saveDataDir: string;
  gameFolder?: string;
  workshopFolder?: string;
  setActive?: boolean;
  dataDir?: string;
}): Promise<RimSortRegistrationResult> {
  const dataDir = params.dataDir || getRimSortDataDir();
  const settingsJsonPath = path.join(dataDir, 'settings.json');

  const running = await isRimSortRunning();
  if (running) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: 'rimsort_running',
      warning:
        'RimSort is currently running. Skipped updating RimSort settings.json to prevent RimSort from overwriting changes on exit. Close RimSort and click Sync to RimSort.',
    };
  }

  let settingsObj: Record<string, unknown> = {};
  if (fs.existsSync(settingsJsonPath)) {
    try {
      const raw = await fsp.readFile(settingsJsonPath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          updated: false,
          settingsJsonPath,
          skippedReason: 'malformed_settings',
          warning:
            'RimSort settings.json has an unexpected root structure. Skipped modifying it to avoid data loss.',
        };
      }
      settingsObj = parsed as Record<string, unknown>;
    } catch (err) {
      return {
        updated: false,
        settingsJsonPath,
        skippedReason: 'malformed_settings',
        warning: `RimSort settings.json could not be parsed (${(err as Error).message}). Skipped modifying it.`,
      };
    }
  }

  const existingInstances =
    settingsObj.instances &&
    typeof settingsObj.instances === 'object' &&
    !Array.isArray(settingsObj.instances)
      ? (settingsObj.instances as Record<string, Record<string, unknown>>)
      : {};

  const templateSource =
    existingInstances.Default ??
    Object.values(existingInstances).find(
      (entry) => entry && typeof entry === 'object'
    ) ??
    {};

  const clonedTemplate = JSON.parse(
    JSON.stringify(templateSource)
  ) as Record<string, unknown>;

  const templateGameFolder =
    typeof clonedTemplate.game_folder === 'string'
      ? clonedTemplate.game_folder
      : '';
  const templateWorkshopFolder =
    typeof clonedTemplate.workshop_folder === 'string'
      ? clonedTemplate.workshop_folder
      : '';

  const entry: Record<string, unknown> = {
    ...clonedTemplate,
    name: params.instanceName,
    local_folder: params.modsDir,
    config_folder: params.configDir,
    game_folder: params.gameFolder || templateGameFolder,
    workshop_folder: params.workshopFolder || templateWorkshopFolder,
    run_args: normalizeRunArgs(clonedTemplate.run_args, params.saveDataDir),
  };

  const nextInstances: Record<string, unknown> = {
    ...existingInstances,
    [params.instanceName]: entry,
  };

  const nextSettings: Record<string, unknown> = {
    ...settingsObj,
    instances: nextInstances,
  };

  if (params.setActive !== false) {
    nextSettings.current_instance = params.instanceName;
    nextSettings.current_instance_path = params.instanceRoot;
  }

  try {
    await fsp.mkdir(dataDir, { recursive: true });
    await fsp.writeFile(
      settingsJsonPath,
      JSON.stringify(nextSettings, null, 2),
      'utf-8'
    );
    return {
      updated: true,
      settingsJsonPath,
    };
  } catch (err) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: 'write_error',
      warning: `Failed to write RimSort settings.json: ${(err as Error).message}`,
    };
  }
}
