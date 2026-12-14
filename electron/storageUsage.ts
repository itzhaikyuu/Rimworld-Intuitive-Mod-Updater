import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * How much disk the app's own folders hold.
 *
 * RIMU writes three things outside the Mods folder: a copy of every mod it
 * replaces, the SteamCMD staging folder each download passes through, and the
 * original textures the optimizer kept. Each one grows without a visible limit,
 * so Settings shows the size of each and offers to empty it.
 */

export interface StorageAreaInput {
  key: string;
  path: string;
}

export interface StorageAreaReport {
  key: string;
  path: string;
  bytes: number;
  /** Human size, e.g. "123.4 MB". Empty when the folder is missing or empty. */
  label: string;
}

export interface StorageUsageReport {
  areas: StorageAreaReport[];
  totalBytes: number;
}

const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

/** "1.2 GB", "123.4 MB", "640 KB", "800 B", and '' for nothing. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= GB) {
    const gb = bytes / GB;
    return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
  }
  if (bytes >= MB) {
    const mb = bytes / MB;
    return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
  }
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round(bytes)} B`;
}

/**
 * Bytes under one path. Unreadable entries count as zero instead of failing the
 * whole measurement: a file can vanish mid-walk when SteamCMD is running.
 */
export async function measurePathBytes(target: string): Promise<number> {
  let entries;
  try {
    entries = await fsp.readdir(target, { withFileTypes: true });
  } catch {
    return 0;
  }

  const sizes = await Promise.all(
    entries.map(async (entry): Promise<number> => {
      // A git checkout's history is not something the app wrote or can clean.
      if (entry.name === '.git') return 0;
      const full = path.join(target, entry.name);
      if (entry.isDirectory()) return measurePathBytes(full);
      if (!entry.isFile()) return 0;
      try {
        return (await fsp.stat(full)).size;
      } catch {
        return 0;
      }
    })
  );

  return sizes.reduce((total, size) => total + size, 0);
}

export async function measureStorageAreas(
  areas: StorageAreaInput[]
): Promise<StorageUsageReport> {
  const reports: StorageAreaReport[] = [];
  for (const area of areas) {
    const bytes = await measurePathBytes(area.path);
    reports.push({
      key: area.key,
      path: area.path,
      bytes,
      label: formatBytes(bytes),
    });
  }
  return {
    areas: reports,
    totalBytes: reports.reduce((total, area) => total + area.bytes, 0),
  };
}

/**
 * Empties one area and leaves its folder in place, so the next write does not
 * have to create it again. Bytes freed are measured, not assumed.
 */
export async function clearStorageArea(
  areas: StorageAreaInput[],
  key: string
): Promise<{ ok: boolean; freedBytes: number; error?: string }> {
  const area = areas.find((item) => item.key === key);
  if (!area) {
    return { ok: false, freedBytes: 0, error: `Unknown storage area: ${key}` };
  }

  const resolved = path.resolve(area.path);
  // A misconfigured path must never turn into "empty the drive".
  if (resolved === path.parse(resolved).root) {
    return {
      ok: false,
      freedBytes: 0,
      error: `Refusing to clear a drive root: ${resolved}`,
    };
  }

  const before = await measurePathBytes(resolved);
  let entries;
  try {
    entries = await fsp.readdir(resolved, { withFileTypes: true });
  } catch {
    // Nothing there is already the result the caller wants.
    return { ok: true, freedBytes: 0 };
  }

  const failures: string[] = [];
  for (const entry of entries) {
    try {
      await fsp.rm(path.join(resolved, entry.name), {
        recursive: true,
        force: true,
      });
    } catch (err) {
      failures.push((err as Error).message);
    }
  }

  const after = await measurePathBytes(resolved);
  const freedBytes = Math.max(0, before - after);
  if (failures.length > 0) {
    return {
      ok: false,
      freedBytes,
      error: `Some files could not be removed: ${failures[0]}`,
    };
  }
  return { ok: true, freedBytes };
}
