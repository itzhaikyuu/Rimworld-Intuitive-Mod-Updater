import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

async function ensureDir(dir: string): Promise<void> {
  await fsp.mkdir(dir, { recursive: true });
}

/** Copies every top-level entry, overwriting existing ones. Returns the count. */
export async function copyDirectoryContents(
  srcDir: string,
  destDir: string
): Promise<number> {
  if (!fs.existsSync(srcDir)) return 0;
  const resolvedSrc = path.resolve(srcDir);
  const resolvedDest = path.resolve(destDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) return 0;

  await ensureDir(resolvedDest);
  const entries = await fsp.readdir(resolvedSrc, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(resolvedSrc, entry.name);
    const destPath = path.join(resolvedDest, entry.name);
    await fsp.cp(srcPath, destPath, { recursive: true, force: true });
    count += 1;
  }
  return count;
}

/**
 * Copies only entries the destination is missing. Existing files are never
 * touched, which makes this safe to run as a repair for existing users.
 */
export async function copyMissingDirectoryContents(
  srcDir: string,
  destDir: string
): Promise<number> {
  if (!fs.existsSync(srcDir)) return 0;
  await ensureDir(destDir);
  const entries = await fsp.readdir(srcDir, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const destPath = path.join(destDir, entry.name);
    if (fs.existsSync(destPath)) continue;
    await fsp.cp(path.join(srcDir, entry.name), destPath, {
      recursive: true,
      force: false,
      errorOnExist: false,
    });
    count += 1;
  }
  return count;
}

export async function directoryHasContent(dir: string): Promise<boolean> {
  try {
    const entries = await fsp.readdir(dir);
    return entries.length > 0;
  } catch {
    return false;
  }
}
