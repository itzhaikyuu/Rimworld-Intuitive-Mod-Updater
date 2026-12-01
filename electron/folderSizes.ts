import fsp from 'node:fs/promises';
import path from 'node:path';

export interface FolderSize {
  /** Human label, e.g. "12.34 MB". Empty when the folder could not be read. */
  label: string;
  mb: number;
}

/**
 * Walking a mod folder is real disk I/O (a 200-mod setup is a few GB), so a
 * size is cached for the session and only re-measured when the folder's own
 * mtime changes — an update or a fresh install.
 */
const cache = new Map<string, { mtimeMs: number; bytes: number }>();

function toSize(bytes: number): FolderSize {
  if (!(bytes > 0)) return { label: '', mb: 0 };
  // Floor at 0.01 so a small mod never lists as "0 MB", and format from the
  // same number the table sorts on.
  const mb = Math.max(0.01, Number((bytes / (1024 * 1024)).toFixed(2)));
  return { label: `${mb.toFixed(2)} MB`, mb };
}

async function walk(dirPath: string): Promise<number> {
  let entries;
  try {
    entries = await fsp.readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }
  // Each entry resolves to its own byte count, then they are summed: adding
  // into one shared total from inside Promise.all would lose updates.
  const sizes = await Promise.all(
    entries.map(async (entry): Promise<number> => {
      // A git checkout's history is not part of what the game loads.
      if (entry.name === '.git') return 0;
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) return walk(full);
      if (!entry.isFile()) return 0;
      try {
        return (await fsp.stat(full)).size;
      } catch {
        // A file that vanished mid-walk simply does not count.
        return 0;
      }
    })
  );
  return sizes.reduce((total, size) => total + size, 0);
}

export async function folderSize(dirPath: string): Promise<FolderSize> {
  const stat = await fsp.stat(dirPath).catch(() => null);
  if (!stat?.isDirectory()) return toSize(0);

  const hit = cache.get(dirPath);
  if (hit && hit.mtimeMs === stat.mtimeMs) return toSize(hit.bytes);

  const bytes = await walk(dirPath);
  cache.set(dirPath, { mtimeMs: stat.mtimeMs, bytes });
  return toSize(bytes);
}

/** Sizes for the top-level folders of a mods folder, keyed by folder name. */
export async function modFolderSizes(
  parentDir: string,
  folders: string[]
): Promise<Record<string, FolderSize>> {
  const result: Record<string, FolderSize> = {};
  let next = 0;
  // A small worker pool keeps a big library from opening hundreds of reads at
  // once while still finishing in a few seconds.
  const workers = Array.from(
    { length: Math.min(6, folders.length) },
    async () => {
      while (next < folders.length) {
        const name = folders[next];
        next += 1;
        result[name] = await folderSize(path.join(parentDir, name));
      }
    }
  );
  await Promise.all(workers);
  return result;
}
