import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Archive extraction guards.
 *
 * RIMU unpacks two kinds of archive it does not control: a zip the user picks
 * for a local install, and a backup zip restored from the backups folder. Both
 * are extracted with `tar` (bsdtar on Windows) or PowerShell's Expand-Archive,
 * and neither is told to stay inside the destination. A crafted entry named
 * `..\..\Windows\System32\thing.dll` therefore lands outside the target.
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

function resolveTar(): string {
  if (process.platform !== 'win32') return 'tar';
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const bundled = path.join(systemRoot, 'System32', 'tar.exe');
  return fs.existsSync(bundled) ? bundled : 'tar.exe';
}

/**
 * Entries in an archive, or null when no available tool can read it.
 *
 * `tar -t` reads zip and tar alike. The archive is passed as a bare name with
 * `cwd` set to its folder: bsdtar reads a drive letter in an argument as a
 * remote host. PowerShell's ZipFile is the fallback for machines without tar.
 */
export async function listArchiveEntries(
  archivePath: string
): Promise<string[] | null> {
  const dir = path.dirname(archivePath);
  const name = path.basename(archivePath);

  try {
    const { stdout } = await execFileAsync(
      resolveTar(),
      ['-tf', name],
      { cwd: dir, windowsHide: true, maxBuffer: 32 * 1024 * 1024 }
    );
    const entries = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (entries.length > 0) return entries;
  } catch {
    // fall through to PowerShell
  }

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
    const entries = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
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
