import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { GameInstance } from '../src/types/mods';

/**
 * Reading and writing the instance list.
 *
 * The file is small but important: it is the only record of which folders are
 * instances. Two saves that overlap, or a write that is cut off, used to leave
 * mixed or partial JSON behind, and the app then showed no instances at all.
 * Writes are therefore queued per file and land through a temp file + rename,
 * the previous good file is kept as `.bak`, and a damaged file is never thrown
 * away: it is copied to `.corrupt-<time>` and every complete instance inside it
 * is recovered.
 */

/** One write at a time per file, so two saves can never interleave. */
const writeQueues = new Map<string, Promise<unknown>>();

function queueWrite<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(filePath) ?? Promise.resolve();
  // A failed write must not block the next one.
  const next = previous.catch(() => {}).then(task);
  writeQueues.set(
    filePath,
    next.catch(() => {})
  );
  return next;
}

export function toInstance(value: unknown): GameInstance | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<GameInstance>;
  if (typeof item.id !== 'string' || !item.id.trim()) return null;
  if (typeof item.name !== 'string') return null;
  if (typeof item.modsFolderPath !== 'string') return null;
  return value as GameInstance;
}

/** The saved list, or null when the file is not a readable instance list. */
export function parseInstances(raw: string): GameInstance[] | null {
  try {
    const parsed = JSON.parse(raw) as { instances?: unknown };
    if (!Array.isArray(parsed?.instances)) return null;
    return parsed.instances
      .map(toInstance)
      .filter((instance): instance is GameInstance => Boolean(instance));
  } catch {
    return null;
  }
}

/** Index of the `}` that closes the object starting at `start`, or -1. */
export function findObjectEnd(raw: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < raw.length; i += 1) {
    const char = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Every complete instance object inside a damaged file, in file order.
 *
 * A file that holds one list followed by part of another still contains whole
 * instance objects; recovering those beats showing an empty list.
 */
export function salvageInstances(raw: string): GameInstance[] {
  const found = new Map<string, GameInstance>();
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] !== '{') continue;
    const end = findObjectEnd(raw, i);
    if (end === -1) continue;
    try {
      const instance = toInstance(JSON.parse(raw.slice(i, end + 1)));
      if (instance && !found.has(instance.id)) found.set(instance.id, instance);
    } catch {
      // Not a complete object on its own; the loop moves on.
    }
  }
  return [...found.values()];
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function copyIfExists(from: string, to: string): Promise<boolean> {
  try {
    await fsp.copyFile(from, to);
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps the file that is about to be replaced: a good one becomes `.bak`, a
 * damaged one becomes `.corrupt-<time>` so it can still be inspected.
 */
async function preserveExistingFile(filePath: string): Promise<void> {
  let raw: string;
  try {
    raw = await fsp.readFile(filePath, 'utf-8');
  } catch {
    return;
  }
  if (parseInstances(raw)) {
    await copyIfExists(filePath, `${filePath}.bak`);
    return;
  }
  await copyIfExists(filePath, `${filePath}.corrupt-${stamp()}`);
}

/** Writes the list, one queued atomic write at a time. */
export async function writeInstancesFile(
  filePath: string,
  instances: GameInstance[]
): Promise<void> {
  await queueWrite(filePath, async () => {
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
    await preserveExistingFile(filePath);
    const tempFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      await fsp.writeFile(tempFile, JSON.stringify({ instances }, null, 2), 'utf-8');
      await fsp.rename(tempFile, filePath);
    } catch (err) {
      await fsp.rm(tempFile, { force: true }).catch(() => {});
      throw err;
    }
  });
}

/**
 * The instance list on disk, repaired when needed.
 *
 * A missing file is an empty list. A damaged file is copied aside, then rebuilt
 * from the complete entries it still holds, or from the `.bak` copy when it
 * holds none. The repaired list is written back so the next launch is normal.
 */
export async function readInstancesFile(filePath: string): Promise<GameInstance[]> {
  let raw: string;
  try {
    raw = await fsp.readFile(filePath, 'utf-8');
  } catch {
    return [];
  }

  const parsed = parseInstances(raw);
  if (parsed) return parsed;

  await copyIfExists(filePath, `${filePath}.corrupt-${stamp()}`);
  console.warn(`[instances] ${path.basename(filePath)} was damaged; rebuilding it.`);

  const salvaged = salvageInstances(raw);
  if (salvaged.length > 0) {
    await writeInstancesFile(filePath, salvaged).catch(() => {});
    return salvaged;
  }

  const backup = await readInstancesFileFromBackup(filePath);
  if (backup.length > 0) {
    await writeInstancesFile(filePath, backup).catch(() => {});
    return backup;
  }
  return [];
}

async function readInstancesFileFromBackup(filePath: string): Promise<GameInstance[]> {
  try {
    const raw = await fsp.readFile(`${filePath}.bak`, 'utf-8');
    return parseInstances(raw) ?? [];
  } catch {
    return [];
  }
}

/** True when the file exists at all; a leftover empty file is not a list. */
export function instancesFileExists(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}
