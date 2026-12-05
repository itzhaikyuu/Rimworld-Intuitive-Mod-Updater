import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Archive extraction guards and tool discovery.
 *
 * RIMU unpacks two kinds of archive it does not control: an archive the user
 * picks for a local install, and a backup zip restored from the backups folder.
 * Both are extracted with `tar` (bsdtar on Windows), 7-Zip or PowerShell's
 * Expand-Archive, and none of them is told to stay inside the destination. A
 * crafted entry named `..\..\Windows\System32\thing.dll` therefore lands
 * outside the target.
 *
 * The entries are listed before extraction and a single escaping path refuses
 * the whole archive, so a bad archive is rejected rather than half-extracted.
 */

/** True when an archive entry would be written outside the destination. */
export function isUnsafeArchiveEntry(entry: string): boolean {
  const raw = entry.trim();
  if (!raw) return false;
  // Windows and POSIX separators both count, whichever platform we run on.
  const normalized = raw.replace(/\\/g, '/');
  if (normalized.startsWith('/')) return true;
  // Drive-letter and UNC paths.
  if (/^[a-zA-Z]:\//.test(normalized) || normalized.startsWith('//')) {
    return true;
  }
  return normalized.split('/').some((segment) => segment === '..');
}

/** The first escaping entry in a listing, or null when every entry is safe. */
export function firstUnsafeArchiveEntry(entries: string[]): string | null {
  for (const entry of entries) {
    if (isUnsafeArchiveEntry(entry)) return entry;
  }
  return null;
}

/** Finds the first existing executable among `names` on the PATH. */
function findOnPath(names: string[]): string | null {
  const dirs = (process.env.PATH || process.env.Path || '')
    .split(path.delimiter)
    .filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // keep looking
      }
    }
  }
  return null;
}

function windowsProgramDirs(): string[] {
  return [
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    'C:\\Program Files',
    'C:\\Program Files (x86)',
  ].filter((dir): dir is string => Boolean(dir));
}

/**
 * bsdtar, which Windows 10+ ships as `System32\tar.exe`. It reads zip, tar,
 * gzip, bzip2, xz, zstd, 7z and rar, so it is the first tool tried for every
 * format.
 */
export function resolveTar(): string {
  if (process.platform !== 'win32') return 'tar';
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const bundled = path.join(systemRoot, 'System32', 'tar.exe');
  return fs.existsSync(bundled) ? bundled : 'tar.exe';
}

/**
 * A 7-Zip executable, if one is installed. 7-Zip is the fallback for archives
 * the bundled tar cannot read; it is not shipped with RIMU.
 */
export function resolveSevenZip(): string | null {
  if (process.platform === 'win32') {
    for (const dir of windowsProgramDirs()) {
      for (const name of ['7z.exe', '7za.exe']) {
        const candidate = path.join(dir, '7-Zip', name);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
    return findOnPath(['7z.exe', '7za.exe']);
  }
  return findOnPath(['7z', '7zz', '7za']);
}

/** WinRAR's console extractor, used only for .rar when 7-Zip is absent. */
export function resolveUnrar(): string | null {
  if (process.platform === 'win32') {
    for (const dir of windowsProgramDirs()) {
      for (const name of ['UnRAR.exe', 'unrar.exe']) {
        const candidate = path.join(dir, 'WinRAR', name);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
    return findOnPath(['UnRAR.exe', 'unrar.exe']);
  }
  return findOnPath(['unrar', 'unrar-free']);
}

function splitLines(stdout: string): string[] {
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** `tar -tf` reads zip and tar alike. */
async function listWithTar(archivePath: string): Promise<string[] | null> {
  try {
    const { stdout } = await execFileAsync(resolveTar(), [
      '-tf',
      archivePath,
    ], { windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
    const entries = splitLines(stdout);
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}

/** `7z l -slt` prints one `Path = ...` line per entry (and one for the archive). */
async function listWithSevenZip(
  archivePath: string
): Promise<string[] | null> {
  const sevenZip = resolveSevenZip();
  if (!sevenZip) return null;
  try {
    const { stdout } = await execFileAsync(
      sevenZip,
      ['l', '-slt', '-p', path.basename(archivePath)],
      {
        cwd: path.dirname(archivePath),
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
      }
    );
    const entries = splitLines(stdout)
      .filter((line) => line.startsWith('Path = '))
      .map((line) => line.slice('Path = '.length))
      // The first record describes the archive itself.
      .slice(1);
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}

/** `unrar lb` prints bare entry names. */
async function listWithUnrar(archivePath: string): Promise<string[] | null> {
  const unrar = resolveUnrar();
  if (!unrar) return null;
  try {
    const { stdout } = await execFileAsync(
      unrar,
      ['lb', '-p-', path.basename(archivePath)],
      {
        cwd: path.dirname(archivePath),
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
      }
    );
    const entries = splitLines(stdout);
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}

/** PowerShell's ZipFile, for machines without tar. */
async function listWithPowerShell(
  archivePath: string
): Promise<string[] | null> {
  try {
    const script =
      'Add-Type -AssemblyName System.IO.Compression.FileSystem; ' +
      '$zip = [System.IO.Compression.ZipFile]::OpenRead($env:RIMU_ZIP); ' +
      'try { $zip.Entries | ForEach-Object { $_.FullName } } finally { $zip.Dispose() }';
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, RIMU_ZIP: archivePath },
      }
    );
    const entries = splitLines(stdout);
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}

/**
 * Entries in an archive, or null when no available tool can read it.
 *
 * Each tool is tried in turn: the bundled bsdtar reads every format RIMU
 * accepts, 7-Zip and UnRAR cover machines where tar is missing or too old.
 */
export async function listArchiveEntries(
  archivePath: string
): Promise<string[] | null> {
  for (const lister of [
    listWithTar,
    listWithSevenZip,
    listWithUnrar,
    listWithPowerShell,
  ]) {
    const entries = await lister(archivePath);
    if (entries) return entries;
  }
  return null;
}

/**
 * Refuses archives that would escape their destination.
 *
 * Returns an explanation when the archive must not be extracted, or null when
 * it is safe. An archive whose contents cannot be listed is refused: extracting
 * blind is exactly the case this guard exists for.
 */
export async function unsafeArchiveReason(
  archivePath: string
): Promise<string | null> {
  const entries = await listArchiveEntries(archivePath);
  if (!entries) {
    return 'The archive contents could not be read, so it was not extracted.';
  }
  const bad = firstUnsafeArchiveEntry(entries);
  if (bad) {
    return `The archive contains a path outside its own folder (${bad}), so it was not extracted.`;
  }
  return null;
}
