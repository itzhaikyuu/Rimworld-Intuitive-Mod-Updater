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
import { unsafeArchiveReason } from './zipSafety';

/**
 * Local mod installer: takes a .zip archive or an unpacked folder, validates
 * that it really is a RimWorld mod, then installs it into the active mods
 * folder. Nothing is ever moved out of the user's folders: the source is only
 * read, and a replaced mod is copied to RIMU's backups folder when the
 * "back up updated mods" setting is on.
 */

const ZIP_MAGIC = [
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from([0x50, 0x4b, 0x05, 0x06]),
  Buffer.from([0x50, 0x4b, 0x07, 0x08]),
];

function isZipArchive(buffer: Buffer): boolean {
  return ZIP_MAGIC.some((magic) => buffer.subarray(0, 4).equals(magic));
}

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

/**
 * Extracts a zip into `targetDir`. Windows 10+ ships bsdtar as `tar.exe`,
 * which also reads zip files; PowerShell's Expand-Archive is the fallback.
 */
async function extractZip(
  archivePath: string,
  targetDir: string,
  log: (line: string) => void
): Promise<boolean> {
  await ensureDir(targetDir);
  log('Extracting archive...');

  // A picked zip is untrusted: an entry like `..\..\evil.dll` would otherwise
  // be written outside the staging folder.
  const unsafe = await unsafeArchiveReason(archivePath);
  if (unsafe) {
    log(unsafe);
    return false;
  }

  let code = await runCommand('tar', ['-xf', archivePath, '-C', targetDir], log);

  if (code === 127 && process.platform === 'win32') {
    log('tar was not available; using PowerShell Expand-Archive...');
    const escapedArchive = archivePath.replace(/'/g, "''");
    const escapedTarget = targetDir.replace(/'/g, "''");
    code = await runCommand(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${escapedArchive}' -DestinationPath '${escapedTarget}' -Force`,
      ],
      log
    );
  }

  if (code !== 0) {
    return false;
  }

  await fsp
    .rm(path.join(targetDir, '__MACOSX'), { recursive: true, force: true })
    .catch(() => {});
  return true;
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
    const error = 'Choose a .zip archive to install.';
    done(false, error);
    return { ok: false, error };
  }

  let header: Buffer;
  try {
    const handle = await fsp.open(trimmed, 'r');
    try {
      header = Buffer.alloc(4);
      await handle.read(header, 0, 4, 0);
    } finally {
      await handle.close();
    }
  } catch (err) {
    const error = `Could not read the archive: ${(err as Error).message}`;
    done(false, error);
    return { ok: false, error };
  }

  if (!isZipArchive(header)) {
    const error =
      'Only .zip archives are supported. Extract .rar/.7z files first, or pick the mod folder instead.';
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
    const extracted = await extractZip(trimmed, staging, log);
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

    const baseName = path.basename(trimmed).replace(/\.zip$/i, '');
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
