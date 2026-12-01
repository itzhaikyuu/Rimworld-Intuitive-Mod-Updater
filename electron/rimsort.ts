import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseSaveDataFolder } from './sorterPaths';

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
      path.join(
        `${process.env.SystemDrive || 'C:'}${path.sep}`,
        'RimSort',
        'RimSort.exe'
      )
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


/**
 * RimSort keeps its instances under its data dir by default, but a user can
 * move them anywhere. When every instance in settings.json sits in the same
 * folder, that folder is the instances dir — so RIMU reports and provisions
 * where RimSort actually is instead of assuming the default.
 */
export async function resolveRimSortInstancesDir(
  dataDir: string = getRimSortDataDir(),
  settingsJsonPath: string = path.join(dataDir, 'settings.json')
): Promise<string> {
  const fallback = path.join(dataDir, 'instances');
  try {
    const raw = await fsp.readFile(settingsJsonPath, 'utf-8');
    const parsed = JSON.parse(raw) as {
      instances?: Record<string, { local_folder?: unknown }>;
    };
    const folders = Object.values(parsed?.instances ?? {})
      .map((entry) =>
        typeof entry?.local_folder === 'string' ? entry.local_folder.trim() : ''
      )
      .filter(Boolean);
    if (folders.length === 0) return fallback;

    // Each folder is an instance's Mods folder, so the instance itself is one
    // level up. When every instance shares a parent, that parent is the folder
    // RimSort provisions into.
    const instanceDirs = folders.map((folder) => {
      const normalized = path.normalize(folder);
      return path.basename(normalized).toLowerCase() === 'mods'
        ? path.dirname(normalized)
        : normalized;
    });
    const parents = new Set(
      instanceDirs.map((dir) => path.dirname(dir).toLowerCase())
    );
    if (parents.size !== 1) return fallback;

    const dir = path.dirname(instanceDirs[0]);
    if (!dir || dir === path.parse(dir).root) return fallback;
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
  } catch {
    // A missing or malformed settings.json means RimSort has not run yet.
  }
  return fallback;
}

export async function detectRimSort(): Promise<RimSortDetectionResult> {
  const dataDir = getRimSortDataDir();
  const settingsJsonPath = path.join(dataDir, 'settings.json');
  const instancesDir = await resolveRimSortInstancesDir(dataDir, settingsJsonPath);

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

export async function closeRimSort(): Promise<{ closed: boolean; error?: string }> {
  const platform = process.platform;
  try {
    if (platform === 'win32') {
      await execFileAsync('taskkill', ['/IM', 'RimSort.exe', '/F'], {
        windowsHide: true,
        timeout: 5000,
      });
    } else {
      await execFileAsync('pkill', ['-i', '-x', 'rimsort'], {
        timeout: 5000,
      });
    }
    await new Promise((r) => setTimeout(r, 500));
    return { closed: !(await isRimSortRunning()) };
  } catch (err) {
    return {
      closed: !(await isRimSortRunning()),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function launchRimSort(executablePath?: string | null): {
  launched: boolean;
  error?: string;
} {
  const exe = executablePath || findRimSortExecutable();
  if (!exe || !fs.existsSync(exe)) {
    return { launched: false, error: 'RimSort executable not found.' };
  }
  try {
    const child = spawn(exe, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    return { launched: true };
  } catch (err) {
    return {
      launched: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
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

export interface RimSortInstanceEntry {
  name: string;
  /** RimSort stores the Mods folder here, not the instance root. */
  localFolder: string;
  configFolder: string;
  gameFolder: string;
  /** From `run_args=... -savedatafolder=<path>`; empty when RimSort has none. */
  saveDataFolder: string;
}

export { parseSaveDataFolder } from './sorterPaths';

export interface RimSortSettingsSnapshot {
  currentInstance: string;
  instances: RimSortInstanceEntry[];
}

export async function readRimSortInstancesSnapshot(
  dataDir: string = getRimSortDataDir()
): Promise<RimSortSettingsSnapshot | null> {
  const settingsJsonPath = path.join(dataDir, 'settings.json');
  if (!fs.existsSync(settingsJsonPath)) return null;

  try {
    const raw = await fsp.readFile(settingsJsonPath, 'utf-8');
    const parsed = JSON.parse(raw) as {
      current_instance?: unknown;
      instances?: Record<
        string,
        { name?: unknown; local_folder?: unknown; config_folder?: unknown }
      >;
    };
    if (!parsed || typeof parsed !== 'object') return null;

    const currentInstance =
      typeof parsed.current_instance === 'string'
        ? parsed.current_instance.trim()
        : '';

    const instances: RimSortInstanceEntry[] = [];
    if (parsed.instances && typeof parsed.instances === 'object') {
      for (const [key, raw] of Object.entries(parsed.instances)) {
        if (!raw || typeof raw !== 'object') continue;
        const val = raw as Record<string, unknown>;
        const name =
          typeof val.name === 'string' && val.name.trim()
            ? val.name.trim()
            : key;
        const localFolder =
          typeof val.local_folder === 'string' ? val.local_folder.trim() : '';
        const configFolder =
          typeof val.config_folder === 'string'
            ? val.config_folder.trim()
            : '';
        const gameFolder =
          typeof val.game_folder === 'string' ? val.game_folder.trim() : '';
        if (name && localFolder) {
          instances.push({
            name,
            localFolder,
            configFolder,
            gameFolder,
            saveDataFolder: parseSaveDataFolder(val.run_args),
          });
        }
      }
    }

    return { currentInstance, instances };
  } catch {
    return null;
  }
}

export function watchRimSortSettings(
  onChanged: () => void,
  dataDir: string = getRimSortDataDir()
): () => void {
  if (!fs.existsSync(dataDir)) {
    return () => {};
  }

  const settingsJsonPath = path.join(dataDir, 'settings.json');
  let lastMtimeMs = 0;
  try {
    if (fs.existsSync(settingsJsonPath)) {
      lastMtimeMs = fs.statSync(settingsJsonPath).mtimeMs;
    }
  } catch {
    lastMtimeMs = 0;
  }

  let debounceTimer: NodeJS.Timeout | null = null;
  const triggerIfChanged = () => {
    try {
      if (!fs.existsSync(settingsJsonPath)) return;
      const mtimeMs = fs.statSync(settingsJsonPath).mtimeMs;
      if (mtimeMs === lastMtimeMs) return;
      lastMtimeMs = mtimeMs;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        onChanged();
      }, 300);
    } catch {
      // ignore transient read/stat errors
    }
  };

  let watcher: fs.FSWatcher | null = null;
  try {
    watcher = fs.watch(dataDir, (_eventType, filename) => {
      if (filename && filename.toString().toLowerCase() !== 'settings.json') {
        return;
      }
      triggerIfChanged();
    });
  } catch {
    watcher = null;
  }

  const pollTimer = setInterval(triggerIfChanged, 2000);

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    clearInterval(pollTimer);
    watcher?.close();
  };
}

export async function removeInstanceFromRimSortSettings(
  instanceName: string,
  dataDir: string = getRimSortDataDir()
): Promise<RimSortRegistrationResult> {
  const settingsJsonPath = path.join(dataDir, 'settings.json');
  if (!fs.existsSync(settingsJsonPath)) {
    return { updated: false, settingsJsonPath };
  }

  if (await isRimSortRunning()) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: 'rimsort_running',
      warning:
        'RimSort is currently running. Skipped removing instance from RimSort settings.json.',
    };
  }

  try {
    const raw = await fsp.readFile(settingsJsonPath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.instances ||
      typeof parsed.instances !== 'object'
    ) {
      return { updated: false, settingsJsonPath };
    }

    const instances = { ...(parsed.instances as Record<string, unknown>) };
    if (!(instanceName in instances)) {
      return { updated: false, settingsJsonPath };
    }

    delete instances[instanceName];
    const nextSettings: Record<string, unknown> = { ...parsed, instances };

    if (parsed.current_instance === instanceName) {
      const fallbackName = Object.keys(instances)[0] ?? 'Default';
      nextSettings.current_instance = fallbackName;
      nextSettings.current_instance_path = '';
    }

    await fsp.writeFile(
      settingsJsonPath,
      JSON.stringify(nextSettings, null, 2),
      'utf-8'
    );
    return { updated: true, settingsJsonPath };
  } catch (err) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: 'write_error',
      warning: (err as Error).message,
    };
  }
}
