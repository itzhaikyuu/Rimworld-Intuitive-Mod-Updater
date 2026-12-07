import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * Saved load orders — named snapshots of one instance's active list.
 *
 * Named "load orders" rather than profiles on purpose: a profile in RimPy or
 * RimSort also swaps install state, while this only swaps the order inside an
 * instance that already owns (or shares) its mods.
 *
 * No Electron imports, so parsing and merging can be unit tested with plain
 * Node. The directory is passed in by the main process.
 */

export interface SavedLoadOrder {
  id: string;
  name: string;
  /** Instance the snapshot belongs to; '' means the single game folder. */
  instanceId: string;
  ids: string[];
  createdAt: string;
}

const FILE_NAME = 'loadOrders.json';
const PACKAGE_ID = /^[a-z0-9._-]+$/;
const MAX_SAVED = 100;

export function parseSavedLoadOrders(raw: string): SavedLoadOrder[] {
  try {
    const parsed = JSON.parse(raw) as { loadOrders?: unknown };
    if (!Array.isArray(parsed.loadOrders)) return [];
    return parsed.loadOrders.filter((entry): entry is SavedLoadOrder => {
      if (!entry || typeof entry !== 'object') return false;
      const item = entry as Partial<SavedLoadOrder>;
      return (
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.instanceId === 'string' &&
        Array.isArray(item.ids) &&
        item.ids.every((id) => typeof id === 'string') &&
        typeof item.createdAt === 'string'
      );
    });
  } catch {
    return [];
  }
}

/** Lowercase, drop invalid and duplicate ids, keep the given order. */
export function normalizeOrderIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim().toLowerCase();
    if (!id || !PACKAGE_ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/** Adds a snapshot, replacing one with the same id, newest first. */
export function upsertSavedLoadOrder(
  list: SavedLoadOrder[],
  entry: SavedLoadOrder
): SavedLoadOrder[] {
  const next = [entry, ...list.filter((item) => item.id !== entry.id)];
  return next.slice(0, MAX_SAVED);
}

export async function readSavedLoadOrders(dir: string): Promise<SavedLoadOrder[]> {
  try {
    const raw = await fsp.readFile(path.join(dir, FILE_NAME), 'utf-8');
    return parseSavedLoadOrders(raw);
  } catch {
    return [];
  }
}

export async function writeSavedLoadOrders(
  dir: string,
  list: SavedLoadOrder[]
): Promise<void> {
  await fsp.mkdir(dir, { recursive: true });
  const target = path.join(dir, FILE_NAME);
  const temp = `${target}.tmp`;
  await fsp.writeFile(
    temp,
    JSON.stringify({ loadOrders: list }, null, 2),
    'utf-8'
  );
  await fsp.rename(temp, target);
}
