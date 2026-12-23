import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { GameInstance } from '../src/types/mods';
import { getUserDataDir, readConfig } from './config';
import { copyTreeWithProgress, formatMb, measurePaths } from './fsProgress';
import {
  createInstance,
  listInstances,
  resolveBackendInstancesFolder,
  sanitizeFolderSegment,
  updateInstance,
} from './instances';
import type { ProgressReporter } from './transferProgress';
import { backupNameSlug, parseBackupFileName } from './backupNames';
import { unsafeArchiveReason } from './zipSafety';

/**
 * Instance backup / restore / clone.
 *
 * A backup is a .zip holding the instance's `Mods` folder (plus `SaveData` for
 * isolated instances and its ModsConfig.xml). Restoring always creates a NEW
 * instance from the archive; nothing is ever written over an existing instance
 * folder. Cloning copies an instance into a new folder the same way.
 */

export interface InstanceBackupResult {
  ok: boolean;
  canceled?: boolean;
  backupPath?: string;
  sizeMb?: number;
  error?: string;
}

export interface InstanceBackupEntry {
  path: string;
  fileName: string;
  /** Name the backup carries, taken from its file name. */
  backupName: string;
  createdAt: string;
  sizeMb: number;
  /** The instance this backup belongs to, when it still exists. */
  instanceId: string | null;
  instanceName: string | null;
}

export interface InstanceTransferResult {
  ok: boolean;
  canceled?: boolean;
  instanceName?: string;
  instance?: GameInstance;
  instances?: GameInstance[];
  activeInstanceId?: string;
  error?: string;
}

/**
 * Windows ships bsdtar in System32, which can write real zip archives. A
 * `tar.exe` earlier on PATH (Git for Windows ships GNU tar) cannot: it writes a
 * plain tar under a .zip name, so the path is pinned and the capability probed.
 */
function resolveTar(): string {
  if (process.platform !== 'win32') return 'tar';
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const bundled = path.join(systemRoot, 'System32', 'tar.exe');
  return fs.existsSync(bundled) ? bundled : 'tar.exe';
}

const ZIP = resolveTar();

let zipSupportPromise: Promise<boolean> | null = null;

/** True when the tar we can run really produces zip archives. */
async function tarSupportsZip(): Promise<boolean> {
  if (zipSupportPromise) return zipSupportPromise;
  zipSupportPromise = (async () => {
    if (process.platform !== 'win32') {
      // Linux and macOS have no bsdtar zip writer; the `zip` tool is what
      // makes real .zip archives there.
      const probe = await runCommand('zip', ['-v']);
      return probe.code === 0;
    }
    const probeDir = await fsp
      .mkdtemp(path.join(os.tmpdir(), 'rimu-tar-probe-'))
      .catch(() => null);
    if (!probeDir) return false;
    try {
      await fsp.writeFile(path.join(probeDir, 'probe.txt'), 'probe');
      const res = await runCommand(
        ZIP,
        ['-a', '-c', '-f', 'probe.zip', 'probe.txt'],
        undefined,
        probeDir
      );
      if (res.code !== 0) return false;
      const handle = await fsp.open(path.join(probeDir, 'probe.zip'), 'r');
      try {
        const header = Buffer.alloc(2);
        await handle.read(header, 0, 2, 0);
        // "PK" is the zip signature; anything else is a tar in disguise.
        return header[0] === 0x50 && header[1] === 0x4b;
      } finally {
        await handle.close();
      }
    } catch {
      return false;
    } finally {
      await fsp.rm(probeDir, { recursive: true, force: true }).catch(() => {});
    }
  })();
  return zipSupportPromise;
}

export function getInstanceBackupsDir(): string {
  return path.join(getUserDataDir(), 'instance-backups');
}

function runCommand(
  command: string,
  args: string[],
  onOutput?: (text: string) => void,
  cwd?: string
): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    let stderr = '';
    let child;
    try {
      child = spawn(command, args, { windowsHide: true, cwd });
    } catch (err) {
      resolve({ code: -1, stderr: (err as Error).message });
      return;
    }
    child.stdout?.on('data', (chunk: Buffer) => onOutput?.(chunk.toString()));
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      onOutput?.(text);
    });
    child.on('error', (err) => resolve({ code: -1, stderr: err.message }));
    child.on('close', (code) => resolve({ code: code ?? -1, stderr }));
  });
}

async function isFile(target: string): Promise<boolean> {
  try {
    return (await fsp.stat(target)).isFile();
  } catch {
    return false;
  }
}

async function isDir(target: string): Promise<boolean> {
  try {
    return (await fsp.stat(target)).isDirectory();
  } catch {
    return false;
  }
}

/** True when the mods folder sits in its own `.../Instances/<name>/Mods` root. */
function isIsolatedInstance(modsDir: string): boolean {
  const resolved = path.resolve(modsDir);
  return (
    path.basename(resolved).toLowerCase() === 'mods' &&
    path.basename(path.dirname(path.dirname(resolved))).toLowerCase() ===
      'instances'
  );
}

function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Writes a real .zip on Linux and macOS with `zip`, falling back to 7-Zip. */
async function compressWithZip(
  entries: string[][],
  destination: string
): Promise<string | null> {
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.rm(destination, { force: true }).catch(() => {});
  let lastError = '';
  for (const [dir, name] of entries) {
    const zipRes = await runCommand(
      'zip',
      ['-r', '-q', destination, name],
      undefined,
      dir
    );
    if (zipRes.code === 0) continue;
    const sevenRes = await runCommand(
      '7z',
      ['a', '-tzip', '-y', destination, name],
      undefined,
      dir
    );
    if (sevenRes.code === 0) continue;
    lastError = zipRes.stderr.trim() || sevenRes.stderr.trim();
    break;
  }
  if (lastError || !(await isFile(destination))) {
    return (
      lastError ||
      'Could not create the backup archive. Install the zip package and try again.'
    );
  }
  return null;
}

async function compressWithPowerShell(
  entries: string[],
  destination: string
): Promise<string | null> {
  const script = `Compress-Archive -LiteralPath ${entries
    .map(psQuote)
    .join(',')} -DestinationPath ${psQuote(destination)} -Force`;
  const res = await runCommand('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    script,
  ]);
  return res.code === 0 ? null : res.stderr.trim() || 'Compress-Archive failed';
}

async function extractZip(archivePath: string, targetDir: string): Promise<string | null> {
  await fsp.mkdir(targetDir, { recursive: true });
  // Anyone can drop a file into the backups folder, so the archive is checked
  // before it is unpacked rather than trusted because RIMU writes most of them.
  const unsafe = await unsafeArchiveReason(archivePath);
  if (unsafe) return unsafe;

  if (process.platform !== 'win32') {
    const unzipRes = await runCommand('unzip', [
      '-o',
      '-q',
      archivePath,
      '-d',
      targetDir,
    ]);
    if (unzipRes.code === 0) return null;
    const sevenRes = await runCommand('7z', [
      'x',
      '-y',
      `-o${targetDir}`,
      archivePath,
    ]);
    if (sevenRes.code === 0) return null;
    return (
      unzipRes.stderr.trim() ||
      sevenRes.stderr.trim() ||
      'Could not read the backup archive. Install zip or unzip and try again.'
    );
  }

  // A bare file name plus `cwd`: bsdtar reads a drive letter in an argument as
  // a remote host (`tar: Cannot connect to C: resolve failed`).
  const tarRes = (await tarSupportsZip())
    ? await runCommand(
        ZIP,
        ['-xf', path.basename(archivePath), '-C', targetDir],
        undefined,
        path.dirname(archivePath)
      )
    : { code: -1, stderr: '' };
  if (tarRes.code === 0) return null;

  const script = `Expand-Archive -LiteralPath ${psQuote(
    archivePath
  )} -DestinationPath ${psQuote(targetDir)} -Force`;
  const psRes = await runCommand('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    script,
  ]);
  if (psRes.code === 0) return null;
  return (
    psRes.stderr.trim() ||
    tarRes.stderr.trim() ||
    'Could not read the backup archive.'
  );
}

/** Finds the folder inside an extracted backup that holds `Mods`. */
function findPayloadRoot(dir: string): string | null {
  if (fs.existsSync(path.join(dir, 'Mods'))) return dir;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const nested = path.join(dir, entry.name);
    if (fs.existsSync(path.join(nested, 'Mods'))) return nested;
  }
  return null;
}

async function instanceById(id: string): Promise<GameInstance> {
  const { instances } = await listInstances();
  const found = instances.find((item) => item.id === id);
  if (!found) throw new Error('Instance not found.');
  return found;
}

export async function backupInstance(
  id: string,
  onProgress?: ProgressReporter
): Promise<InstanceBackupResult> {
  const progressKey = `backup:${id}`;
  try {
    const instance = await instanceById(id);
    const cfg = await readConfig();
    // A shared instance has no Mods folder of its own: the path is the game's.
    // Archiving it would zip the whole RimWorld install, so refuse instead.
    if (instance.sharedMods) {
      return {
        ok: false,
        error: `"${instance.name}" shares the game's Mods folder, so RIMU has no private copy to archive. Back up the RimWorld folder itself if you need one.`,
      };
    }
    const modsDir = path.resolve(instance.modsFolderPath);
    if (!(await isDir(modsDir))) {
      return {
        ok: false,
        error: `The mods folder for "${instance.name}" does not exist: ${modsDir}`,
      };
    }

    const root = path.dirname(modsDir);
    const isolated = isIsolatedInstance(modsDir);
    const entries: string[][] = [[root, 'Mods']];

    if (isolated && (await isDir(path.join(root, 'SaveData')))) {
      entries.push([root, 'SaveData']);
    }

    const configFile = (instance.modsConfigPath || cfg.modsConfigPath || '').trim();
    if (configFile && (await isFile(configFile))) {
      const relative = path.relative(root, configFile);
      const covered =
        relative === 'Mods' ||
        relative.startsWith(`Mods${path.sep}`) ||
        relative === 'SaveData' ||
        relative.startsWith(`SaveData${path.sep}`);
      if (!covered) {
        entries.push([path.dirname(configFile), path.basename(configFile)]);
      }
    }

    const backupsDir = getInstanceBackupsDir();
    await fsp.mkdir(backupsDir, { recursive: true });
    // The id after the timestamp lets a restore target the instance it came
    // from; the leading name keeps the archive readable in Explorer.
    const baseName = `${sanitizeFolderSegment(instance.name)}-${timestamp()}-${sanitizeFolderSegment(
      instance.id
    )}`;
    let destination = path.join(backupsDir, `${baseName}.zip`);

    onProgress?.({
      key: progressKey,
      phase: 'preparing',
      percent: 0,
      detail: `Measuring "${instance.name}"…`,
    });
    const measured = await measurePaths(
      entries.map(([dir, name]) => path.join(dir, name))
    );
    onProgress?.({
      key: progressKey,
      phase: 'writing',
      percent: 0,
      detail: `${measured.entries} items · ${formatMb(measured.bytes)}`,
    });

    // `-v` lists every entry it writes, which turns tar into a progress feed.
    // The archive name is passed relative to `cwd` because bsdtar treats a
    // drive letter in an argument as a remote host ("Cannot connect to C:").
    const args = ['-a', '-c', '-v', '-f', path.basename(destination)];
    for (const [dir, name] of entries) args.push('-C', dir, name);
    let seenLines = 0;
    let lastReport = 0;
    const reportProgress = (text: string) => {
      seenLines += (text.match(/\n/g) ?? []).length;
      const now = Date.now();
      if (now - lastReport < 200) return;
      lastReport = now;
      const percent =
        measured.entries > 0
          ? Math.min(99, Math.round((seenLines / measured.entries) * 100))
          : 99;
      onProgress?.({
        key: progressKey,
        phase: 'writing',
        percent,
        detail: `${Math.min(seenLines, measured.entries)} / ${measured.entries} items`,
      });
    };
    if (process.platform !== 'win32') {
      onProgress?.({
        key: progressKey,
        phase: 'writing',
        percent: -1,
        detail: 'Compressing…',
      });
      const zipError = await compressWithZip(entries, destination);
      if (zipError) return { ok: false, error: zipError };
    } else {
      const res = (await tarSupportsZip())
        ? await runCommand(ZIP, args, reportProgress, backupsDir)
        : { code: -1, stderr: '' };
      if (res.code !== 0) {
        // tar may lack zip support on unusual installs; fall back to PowerShell.
        destination = path.join(backupsDir, `${baseName}-backup.zip`);
        onProgress?.({
          key: progressKey,
          phase: 'writing',
          percent: -1,
          detail: 'Compressing with PowerShell…',
        });
        const psError = await compressWithPowerShell(
          entries.map(([dir, name]) => path.join(dir, name)),
          destination
        );
        if (psError) {
          return { ok: false, error: psError };
        }
      }
    }

    const stat = await fsp.stat(destination).catch(() => null);
    if (!stat) {
      return {
        ok: false,
        error: 'The archive was not created. Check free space and permissions.',
      };
    }

    onProgress?.({
      key: progressKey,
      phase: 'done',
      percent: 100,
      detail: path.basename(destination),
    });

    return {
      ok: true,
      backupPath: destination,
      sizeMb: Number((stat.size / (1024 * 1024)).toFixed(1)),
    };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: 'done', percent: 100, detail: '' });
    return { ok: false, error: (err as Error).message };
  }
}

/** Every backup archive in the backups folder, newest first. */
export async function listInstanceBackups(): Promise<InstanceBackupEntry[]> {
  const backupsDir = getInstanceBackupsDir();
  let names: string[] = [];
  try {
    names = (await fsp.readdir(backupsDir)).filter((name) =>
      /\.zip$/i.test(name)
    );
  } catch {
    return [];
  }

  const { instances } = await listInstances();
  const byId = new Map(instances.map((instance) => [instance.id, instance]));
  const bySlug = new Map(
    instances.map((instance) => [
      sanitizeFolderSegment(instance.name).toLowerCase(),
      instance,
    ])
  );

  const entries: InstanceBackupEntry[] = [];
  for (const fileName of names) {
    const filePath = path.join(backupsDir, fileName);
    const stat = await fsp.stat(filePath).catch(() => null);
    if (!stat || !stat.isFile()) continue;
    const parsed = parseBackupFileName(fileName);
    const nameSlug = backupNameSlug(fileName);
    const live =
      (parsed.instanceId ? byId.get(parsed.instanceId) : undefined) ??
      bySlug.get(nameSlug) ??
      null;
    entries.push({
      path: filePath,
      fileName,
      backupName: parsed.name,
      createdAt: parsed.createdAt || stat.mtime.toISOString(),
      sizeMb: Number((stat.size / (1024 * 1024)).toFixed(1)),
      instanceId: live?.id ?? null,
      instanceName: live?.name ?? null,
    });
  }

  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function nameFromBackupFile(archivePath: string): string {
  const base = path.basename(archivePath).replace(/\.zip$/i, '');
  const withoutStamp = base.replace(
    /-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}.*$/,
    ''
  );
  const cleaned = withoutStamp.replace(/-backup$/i, '').replace(/-/g, ' ').trim();
  return cleaned || 'Restored instance';
}

async function uniqueInstanceRoot(
  instancesFolder: string,
  desiredName: string
): Promise<{ root: string; name: string }> {
  for (let counter = 1; counter < 500; counter += 1) {
    const name =
      counter === 1 ? desiredName : `${desiredName} ${counter}`;
    const root = path.join(instancesFolder, sanitizeFolderSegment(name));
    if (!fs.existsSync(root)) return { root, name };
  }
  throw new Error('Could not find a free folder name for the new instance.');
}

export async function restoreInstanceBackup(
  archivePath: string,
  onProgress?: ProgressReporter,
  options?: { instanceId?: string }
): Promise<InstanceTransferResult> {
  const progressKey = 'restore';
  const cfg = await readConfig();
  const staging = path.join(
    getUserDataDir(),
    `instance-restore-${timestamp()}`
  );

  try {
    if (!(await isFile(archivePath))) {
      return { ok: false, error: 'That backup file no longer exists.' };
    }
    onProgress?.({
      key: progressKey,
      phase: 'reading',
      percent: -1,
      detail: `Reading ${path.basename(archivePath)}…`,
    });
    const extractError = await extractZip(archivePath, staging);
    if (extractError) return { ok: false, error: extractError };

    const payload = findPayloadRoot(staging);
    if (!payload) {
      return {
        ok: false,
        error: 'That archive does not contain an instance Mods folder.',
      };
    }

    // A backup normally restores the instance it came from, so a bad update is
    // undone in place. Only when that instance is gone does it become a new one.
    const { instances: liveInstances } = await listInstances();
    const candidate = options?.instanceId
      ? (liveInstances.find((item) => item.id === options.instanceId) ?? null)
      : null;
    // Never overwrite the shared single-install Mods folder through an instance
    // record; only an instance's own folder is replaced.
    const target =
      candidate &&
      path.resolve(candidate.modsFolderPath).toLowerCase() !==
        path.resolve(cfg.modsFolderPath || '').toLowerCase()
        ? candidate
        : null;
    const hasSaveData = await isDir(path.join(payload, 'SaveData'));

    const { root, name } = target
      ? { root: path.dirname(path.resolve(target.modsFolderPath)), name: target.name }
      : await uniqueInstanceRoot(
          (await resolveBackendInstancesFolder(cfg)).folder,
          nameFromBackupFile(archivePath)
        );
    await fsp.mkdir(root, { recursive: true });

    if (target) {
      // Replace what is there: the archive is the whole content of the instance.
      await fsp.rm(path.join(root, 'Mods'), { recursive: true, force: true });
      if (hasSaveData) {
        await fsp.rm(path.join(root, 'SaveData'), { recursive: true, force: true });
      }
    }

    // Copy out of the extraction folder so the temporary folder can be removed.
    const parts = [{ from: 'Mods', to: 'Mods' }];
    if (hasSaveData) {
      parts.push({ from: 'SaveData', to: 'SaveData' });
    }
    const totalBytes = (
      await measurePaths(parts.map((part) => path.join(payload, part.from)))
    ).bytes;
    let copiedBytes = 0;
    let lastReport = 0;
    for (const part of parts) {
      await copyTreeWithProgress(
        path.join(payload, part.from),
        path.join(root, part.to),
        (bytes) => {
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
            detail: `Restoring · ${formatMb(copiedBytes)}`,
          });
        }
      );
    }
    const looseConfig = path.join(payload, 'ModsConfig.xml');
    if (await isFile(looseConfig)) {
      const configTarget = path.join(root, 'SaveData', 'Config', 'ModsConfig.xml');
      await fsp.mkdir(path.dirname(configTarget), { recursive: true });
      await fsp.copyFile(looseConfig, configTarget);
    }

    const modsConfigPath = path.join(root, 'SaveData', 'Config', 'ModsConfig.xml');
    const restoredConfig = (await isFile(modsConfigPath)) ? modsConfigPath : '';

    if (target) {
      const updated = await updateInstance({
        id: target.id,
        modsConfigPath: restoredConfig || target.modsConfigPath,
        description: `Restored from ${path.basename(archivePath)}`,
      });
      onProgress?.({
        key: progressKey,
        phase: 'done',
        percent: 100,
        detail: updated.instance.name,
      });
      const activeInstanceId =
        (await readConfig()).activeInstanceId || updated.instance.id;
      return {
        ok: true,
        instanceName: updated.instance.name,
        instance: updated.instance,
        instances: updated.instances,
        activeInstanceId,
      };
    }

    const result = await createInstance({
      name,
      modsFolderPath: path.join(root, 'Mods'),
      modsConfigPath: restoredConfig,
      description: `Restored from ${path.basename(archivePath)}`,
    });

    onProgress?.({
      key: progressKey,
      phase: 'done',
      percent: 100,
      detail: result.instance.name,
    });
    return {
      ok: true,
      instanceName: result.instance.name,
      instance: result.instance,
      instances: result.instances,
      activeInstanceId: result.activeInstanceId,
    };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: 'done', percent: 100, detail: '' });
    return { ok: false, error: (err as Error).message };
  } finally {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

export async function cloneInstance(
  id: string,
  desiredName?: string,
  onProgress?: ProgressReporter
): Promise<InstanceTransferResult> {
  const progressKey = `clone:${id}`;
  try {
    const instance = await instanceById(id);
    const cfg = await readConfig();
    const sourceMods = path.resolve(instance.modsFolderPath);
    if (!(await isDir(sourceMods))) {
      return {
        ok: false,
        error: `The mods folder for "${instance.name}" does not exist.`,
      };
    }

    const isolated = isIsolatedInstance(sourceMods);
    const sourceRoot = path.dirname(sourceMods);
    const saveData = path.join(sourceRoot, 'SaveData');
    const copySaveData = isolated && (await isDir(saveData));
    const baseName = (desiredName || `${instance.name} Copy`).trim();
    const { root, name } = await uniqueInstanceRoot(cfg.instancesFolder, baseName);
    await fsp.mkdir(root, { recursive: true });

    onProgress?.({
      key: progressKey,
      phase: 'preparing',
      percent: 0,
      detail: 'Measuring mods…',
    });
    const targetMods = path.join(root, 'Mods');
    await fsp.mkdir(targetMods, { recursive: true });
    const totalBytes = (
      await measurePaths(copySaveData ? [sourceMods, saveData] : [sourceMods])
    ).bytes;
    let copiedBytes = 0;
    let lastReport = 0;
    const onBytes = (bytes: number) => {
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
        detail: `${formatMb(copiedBytes)} / ${formatMb(totalBytes)}`,
      });
    };
    await copyTreeWithProgress(sourceMods, targetMods, onBytes);
    if (copySaveData) {
      await copyTreeWithProgress(saveData, path.join(root, 'SaveData'), onBytes);
    }

    const modsConfigPath = path.join(root, 'SaveData', 'Config', 'ModsConfig.xml');
    const result = await createInstance({
      name,
      modsFolderPath: path.join(root, 'Mods'),
      modsConfigPath: (await isFile(modsConfigPath)) ? modsConfigPath : '',
      description: instance.description
        ? `${instance.description} (copy of ${instance.name})`
        : `Copy of ${instance.name}`,
    });

    onProgress?.({
      key: progressKey,
      phase: 'done',
      percent: 100,
      detail: result.instance.name,
    });
    return {
      ok: true,
      instanceName: result.instance.name,
      instance: result.instance,
      instances: result.instances,
      activeInstanceId: result.activeInstanceId,
    };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: 'done', percent: 100, detail: '' });
    return { ok: false, error: (err as Error).message };
  }
}
