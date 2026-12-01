import fsp from 'node:fs/promises';
import path from 'node:path';

export interface TreeMeasure {
  entries: number;
  bytes: number;
}

/**
 * Counts every directory and file under the given paths, so a percentage can be
 * derived from a progress feed. Both kinds count because `tar -v` lists one line
 * per entry of either kind.
 */
export async function measurePaths(targets: string[]): Promise<TreeMeasure> {
  let entries = 0;
  let bytes = 0;
  for (const target of targets) {
    try {
      const stat = await fsp.stat(target);
      entries += 1;
      if (stat.isFile()) {
        bytes += stat.size;
        continue;
      }
      const children = (await fsp.readdir(target, { withFileTypes: true })).map(
        (entry) => path.join(target, entry.name)
      );
      const nested = await measurePaths(children);
      entries += nested.entries;
      bytes += nested.bytes;
    } catch {
      // Unreadable entries simply do not count towards the total.
    }
  }
  return { entries, bytes };
}

/**
 * Copies a file or a whole tree, reporting each file's size as it lands. Used
 * instead of `fsp.cp` where the UI needs a real percentage rather than a
 * spinner.
 */
export async function copyTreeWithProgress(
  source: string,
  destination: string,
  onBytesCopied: (bytes: number) => void
): Promise<void> {
  const stat = await fsp.lstat(source);
  if (!stat.isDirectory()) {
    await fsp.copyFile(source, destination);
    if (stat.size > 0) onBytesCopied(stat.size);
    return;
  }
  await fsp.mkdir(destination, { recursive: true });
  for (const name of await fsp.readdir(source)) {
    await copyTreeWithProgress(
      path.join(source, name),
      path.join(destination, name),
      onBytesCopied
    );
  }
}

export function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
