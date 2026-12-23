import { spawn, type ChildProcess } from 'node:child_process';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import type { FcpGitStreamEvent, ModInstallResult } from '../src/types/mods';
import { ensureDir, readConfig } from './config';
import { resolveEffectivePaths } from './instances';
import {
  installStagingModToModsFolder,
  isConfinedChild,
  readModAboutXml,
} from './mods';
import {
  ARCHIVE_FORMATS_LABEL,
  detectArchiveFormat,
  stripArchiveExtension,
  type ArchiveFormat,
} from './archiveFormats';
import {
  resolveSevenZip,
  resolveTar,
  resolveUnrar,
  unsafeArchiveReason,
} from './zipSafety';

/**
 * Local mod installer: takes an archive or an unpacked folder, validates that
 * it really is a RimWorld mod, then installs it into the active mods folder.
 * Nothing is ever moved out of the user's folders: the source is only read,
 * and a replaced mod is copied to RIMU's backups folder when the "back up
 * updated mods" setting is on.
 */

/** Enough of the file to cover every magic number, including tar's 257th byte. */
const HEADER_BYTES = 512;

function sanitizeFolderName(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/[. ]+$/g, '')
    .trim();
  return cleaned.slice(0, 80) || 'LocalMod';
}

async function fileExists(target: string): Promise<boolean> {
  try {
    const stat = await fsp.stat(target);
    return stat.isFile();
  } catch {
    return false;
  }
}

/** A mod root is the folder that directly contains About/About.xml. */
async function findModRoot(dir: string): Promise<string | null> {
  if (await fileExists(path.join(dir, 'About', 'About.xml'))) return dir;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const candidates = entries.filter(
    (entry) =>
      entry.isDirectory() &&
      entry.name !== '__MACOSX' &&
      !entry.name.startsWith('.')
  );
  for (const entry of candidates) {
    const nested = path.join(dir, entry.name);
    if (await fileExists(path.join(nested, 'About', 'About.xml'))) {
      return nested;
    }
  }
  return null;
}

function runCommand(
  command: string,
  args: string[],
  onLine: (line: string) => void
): Promise<number> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(command, args, { windowsHide: true, shell: false });
    } catch (err) {
      onLine((err as Error).message);
      resolve(127);
      return;
    }
    const handleChunk = (chunk: Buffer) => {
      for (const line of chunk.toString('utf-8').split(/\r?\n|\r/)) {
        if (line.trim()) onLine(line.trim());
      }
    };
    child.stdout?.on('data', handleChunk);
    child.stderr?.on('data', handleChunk);
    child.on('error', (err: NodeJS.ErrnoException) => {
      onLine(err.message);
      resolve(err.code === 'ENOENT' ? 127 : 1);
    });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

interface ExtractAttempt {
  label: string;
  command: string;
  args: string[];
}

function sevenZipArgs(archivePath: string, targetDir: string): string[] {
  // `-p` is an empty password: an encrypted archive fails instead of prompting.
  return ['x', '-y', '-p', `-o${targetDir}`, archivePath];
}

/**
 * Extracts an archive into `targetDir` with the first tool that succeeds.
 *
 * Windows 10+ ships bsdtar as `System32\tar.exe`, which reads zip, 7z and rar
 * as well as tarballs; a 7-Zip or WinRAR install covers the rest, and
 * PowerShell's Expand-Archive is the last resort for zip files.
 */
async function extractArchive(
  archivePath: string,
  format: ArchiveFormat,
  targetDir: string,
  log: (line: string) => void
): Promise<boolean> {
  await ensureDir(targetDir);
  log('Extracting archive...');

  // A picked archive is untrusted: an entry like `..\..\evil.dll` would
  // otherwise be written outside the staging folder.
  const unsafe = await unsafeArchiveReason(archivePath);
  if (unsafe) {
    log(unsafe);
    return false;
  }

  const sevenZip = resolveSevenZip();
  const tarAttempt: ExtractAttempt = {
    label: 'tar',
    command: resolveTar(),
    args: ['-xf', archivePath, '-C', targetDir],
  };
  const sevenZipAttempt: ExtractAttempt | null = sevenZip
    ? {
        label: '7-Zip',
        command: sevenZip,
        args: sevenZipArgs(archivePath, targetDir),
      }
    : null;
  const attempts: ExtractAttempt[] = [];

  // 7-Zip reads 7z and rar more reliably than the bundled bsdtar does.
  if ((format === '7z' || format === 'rar') && sevenZipAttempt) {
    attempts.push(sevenZipAttempt);
  }
  attempts.push(tarAttempt);
  if (sevenZipAttempt && !attempts.includes(sevenZipAttempt)) {
    attempts.push(sevenZipAttempt);
  }
  if (format === 'rar') {
    const unrar = resolveUnrar();
    if (unrar) {
      attempts.push({
        label: 'UnRAR',
        command: unrar,
        args: ['x', '-y', '-p-', archivePath, `${targetDir}${path.sep}`],
      });
    }
  }
  if (format === 'zip' && process.platform === 'win32') {
    const escapedArchive = archivePath.replace(/'/g, "''");
    const escapedTarget = targetDir.replace(/'/g, "''");
    attempts.push({
      label: 'PowerShell Expand-Archive',
      command: 'powershell.exe',
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${escapedArchive}' -DestinationPath '${escapedTarget}' -Force`,
      ],
    });
  }
  if (format === 'zip' && process.platform !== 'win32') {
    // GNU tar cannot read zip, so the standard unzip tool goes first.
    attempts.unshift({
      label: 'unzip',
      command: 'unzip',
      args: ['-o', '-q', archivePath, '-d', targetDir],
    });
  }

  for (const attempt of attempts) {
    const code = await runCommand(attempt.command, attempt.args, log);
    if (code === 0) {
      await fsp
        .rm(path.join(targetDir, '__MACOSX'), { recursive: true, force: true })
        .catch(() => {});
      return true;
    }
    log(`${attempt.label} could not extract the archive; trying another tool...`);
  }
  return false;
}

interface InstallTarget {
  folderName: string;
  stagingModDir: string;
}

interface LocalInstallOptions {
  /** Must be explicitly true to replace an existing folder of the same name. */
  replaceExisting?: boolean;
}

async function resolveInstallTarget(
  modRoot: string,
  extractedRoot: string,
  fallbackName: string
): Promise<InstallTarget> {
  const about = await readModAboutXml(modRoot, fallbackName);
  const nestedName =
    path.resolve(modRoot) !== path.resolve(extractedRoot)
      ? path.basename(modRoot)
      : '';
  const folderName = sanitizeFolderName(
    nestedName || about?.name || fallbackName
  );
  return { folderName, stagingModDir: modRoot };
}

function emitLogger(emit: (event: FcpGitStreamEvent) => void) {
  return {
    log: (line: string) => emit({ type: 'log', line }),
    done: (ok: boolean, message: string) => emit({ type: 'done', ok, message }),
  };
}

export async function installLocalModArchive(
  archivePath: string,
  emit: (event: FcpGitStreamEvent) => void,
  options?: LocalInstallOptions
): Promise<ModInstallResult> {
  const { log, done } = emitLogger(emit);
  const trimmed = archivePath.trim();

  if (!trimmed || !path.isAbsolute(trimmed)) {
    const error = 'Choose an archive to install.';
    done(false, error);
    return { ok: false, error };
  }

  let header: Buffer;
  try {
    const handle = await fsp.open(trimmed, 'r');
    try {
      header = Buffer.alloc(HEADER_BYTES);
      const { bytesRead } = await handle.read(header, 0, HEADER_BYTES, 0);
      header = header.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch (err) {
    const error = `Could not read the archive: ${(err as Error).message}`;
    done(false, error);
    return { ok: false, error };
  }

  const format = detectArchiveFormat(header, trimmed);
  if (format === 'unknown') {
    const error = `That file is not a supported archive. Use ${ARCHIVE_FORMATS_LABEL}, or pick the mod folder instead.`;
    done(false, error);
    return { ok: false, error };
  }

  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);

  const stagingName = `.rimu-install-${Date.now()}`;
  const staging = isConfinedChild(modsFolderPath, stagingName);
  if (!staging) {
    const error = 'Could not create a staging folder for the archive.';
    done(false, error);
    return { ok: false, error };
  }

  try {
    const extracted = await extractArchive(trimmed, format, staging, log);
    if (!extracted) {
      const error =
        'Could not extract the archive. It may be damaged, or a file inside it could not be written.';
      done(false, error);
      return { ok: false, error };
    }

    const modRoot = await findModRoot(staging);
    if (!modRoot) {
      const error =
        'No About/About.xml was found in that archive, so it is not a RimWorld mod.';
      done(false, error);
      return { ok: false, error };
    }

    const baseName = stripArchiveExtension(path.basename(trimmed));
    const target = await resolveInstallTarget(modRoot, staging, baseName);
    const about = await readModAboutXml(target.stagingModDir, target.folderName);
    const dest = isConfinedChild(modsFolderPath, target.folderName);

    if (!dest) {
      const error = 'That folder name cannot be used inside the mods folder.';
      done(false, error);
      return { ok: false, error };
    }

    if (fs.existsSync(dest) && !options?.replaceExisting) {
      const message = `A folder named "${target.folderName}" already exists. Nothing was changed.`;
      log(message);
      done(false, message);
      return {
        ok: false,
        folder: target.folderName,
        needsReplace: true,
        error: message,
      };
    }

    log(`Installing into ${path.join(modsFolderPath, target.folderName)}...`);
    const { backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: target.stagingModDir,
      modsFolderPath,
      modId: target.folderName,
      backupUpdatedMods: cfg.backupUpdatedMods,
    });

    const message = `${about?.name || target.folderName} installed as "${target.folderName}"${
      backedUpPath ? ' (previous version backed up)' : ''
    }.`;
    log(message);
    done(true, message);
    return {
      ok: true,
      folder: target.folderName,
      packageId: about?.packageId,
      name: about?.name,
      replaced: Boolean(backedUpPath),
    };
  } catch (err) {
    const error = (err as Error).message;
    log(error);
    done(false, error);
    return { ok: false, error };
  } finally {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}

export async function installLocalModFolder(
  folderPath: string,
  emit: (event: FcpGitStreamEvent) => void,
  options?: LocalInstallOptions
): Promise<ModInstallResult> {
  const { log, done } = emitLogger(emit);
  const trimmed = folderPath.trim();

  if (!trimmed || !path.isAbsolute(trimmed)) {
    const error = 'Choose a mod folder to install.';
    done(false, error);
    return { ok: false, error };
  }

  const modRoot = await findModRoot(trimmed);
  if (!modRoot) {
    const error = `No About/About.xml was found in ${trimmed}, so it is not a RimWorld mod folder.`;
    done(false, error);
    return { ok: false, error };
  }

  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);

  const baseName = path.basename(path.resolve(trimmed));
  const target = await resolveInstallTarget(modRoot, path.resolve(trimmed), baseName);
  const dest = isConfinedChild(modsFolderPath, target.folderName);

  if (!dest) {
    const error = 'That folder name cannot be used inside the mods folder.';
    done(false, error);
    return { ok: false, error };
  }

  // Copying a mod onto itself would back up and then delete the source.
  if (
    path.resolve(target.stagingModDir).toLowerCase() === dest.toLowerCase()
  ) {
    const error = `"${target.folderName}" is already installed in the mods folder.`;
    done(false, error);
    return { ok: false, error };
  }

  if (fs.existsSync(dest) && !options?.replaceExisting) {
    const message = `A folder named "${target.folderName}" already exists. Nothing was changed.`;
    log(message);
    done(false, message);
    return {
      ok: false,
      folder: target.folderName,
      needsReplace: true,
      error: message,
    };
  }

  try {
    const about = await readModAboutXml(target.stagingModDir, target.folderName);
    log(`Copying into ${dest}...`);
    const { backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: target.stagingModDir,
      modsFolderPath,
      modId: target.folderName,
      backupUpdatedMods: cfg.backupUpdatedMods,
    });

    const message = `${about?.name || target.folderName} installed as "${target.folderName}"${
      backedUpPath ? ' (previous version backed up)' : ''
    }.`;
    log(message);
    done(true, message);
    return {
      ok: true,
      folder: target.folderName,
      packageId: about?.packageId,
      name: about?.name,
      replaced: Boolean(backedUpPath),
    };
  } catch (err) {
    const error = (err as Error).message;
    log(error);
    done(false, error);
    return { ok: false, error };
  }
}

export async function readModArchiveInfo(
  archivePath: string
): Promise<{ ok: boolean; name?: string; error?: string }> {
  try {
    const stat = await fsp.stat(archivePath);
    return { ok: stat.isFile(), name: path.basename(archivePath) };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/** Exposed for tests: validates the mod shape of an extracted directory. */
export async function detectLocalModRoot(dir: string): Promise<string | null> {
  if (!fs.existsSync(dir)) return null;
  return findModRoot(dir);
}
