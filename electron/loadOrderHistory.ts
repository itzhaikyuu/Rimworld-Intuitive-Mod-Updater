import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * Automatic history of ModsConfig.xml, so a load order can be recovered after
 * a sort, a batch of enables or a change made in another tool.
 *
 * Only the order is kept, never the mods themselves, and the history is capped
 * so the file stays small. One list per instance, because two instances can
 * hold completely different orders.
 */

export interface LoadOrderHistoryEntry {
  id: string;
  createdAt: string;
  /** packageIds in the exact order ModsConfig.xml had them. */
  ids: string[];
}

const FILE_NAME = 'load-order-history.json';
export const MAX_HISTORY_ENTRIES = 30;

type Store = Record<string, LoadOrderHistoryEntry[]>;

/** Keeps the last recorded list in memory: the app polls the active list. */
const recent = new Map<string, { signature: string; entries: LoadOrderHistoryEntry[] }>();

async function readStore(dir: string): Promise<Store> {
  try {
    const raw = await fsp.readFile(path.join(dir, FILE_NAME), 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const store: Store = {};
    for (const [instanceId, value] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (!Array.isArray(value)) continue;
      const entries: LoadOrderHistoryEntry[] = [];
      for (const item of value) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as Partial<LoadOrderHistoryEntry>;
        if (typeof entry.id !== 'string' || !Array.isArray(entry.ids)) continue;
        entries.push({
          id: entry.id,
          createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : '',
          ids: entry.ids.filter((id): id is string => typeof id === 'string'),
        });
      }
      store[instanceId] = entries.slice(0, MAX_HISTORY_ENTRIES);
    }
    return store;
  } catch {
    return {};
  }
}

export async function readLoadOrderHistory(
  dir: string,
  instanceId: string
): Promise<LoadOrderHistoryEntry[]> {
  const store = await readStore(dir);
  return store[instanceId] ?? [];
}

/**
 * Records the list if it differs from the newest entry. Returns the history so
 * a caller can hand it straight back to the window.
 */
export async function recordLoadOrderHistory(
  dir: string,
  instanceId: string,
  ids: string[]
): Promise<LoadOrderHistoryEntry[]> {
  if (ids.length === 0) return readLoadOrderHistory(dir, instanceId);
  const signature = `${dir}|${instanceId}|${ids.join('\n')}`;
  const cached = recent.get(instanceId);
  if (cached && cached.signature === signature) return cached.entries;

  const store = await readStore(dir);
  const entries = store[instanceId] ?? [];
  const newest = entries[0];
  if (newest && newest.ids.join('\n') === ids.join('\n')) {
    recent.set(instanceId, { signature, entries });
    return entries;
  }

  const entry: LoadOrderHistoryEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    ids,
  };
  const next = [entry, ...entries].slice(0, MAX_HISTORY_ENTRIES);
  store[instanceId] = next;
  try {
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(
      path.join(dir, FILE_NAME),
      JSON.stringify(store, null, 2),
      'utf-8'
    );
  } catch {
    // A read-only user data folder must not break a load-order change.
  }
  recent.set(instanceId, { signature, entries: next });
  return next;
}
