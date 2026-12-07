import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * User tags and private notes, keyed by packageId.
 *
 * They live beside the app (not in an instance) because a packageId identifies
 * the same mod everywhere: a note written in one instance is still true in the
 * next. Nothing here is written into a mod folder, so a mod update that
 * replaces the folder keeps the note.
 *
 * No Electron imports: the directory is passed in, and the normalisation is
 * unit tested with plain Node.
 */

export interface ModMetaEntry {
  tags: string[];
  note: string;
  updatedAt: string;
}

export type ModMetaMap = Record<string, ModMetaEntry>;

const FILE_NAME = 'modMeta.json';
const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 24;
const MAX_NOTE_LENGTH = 4000;

export function normalizeTags(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    for (const part of raw.split(',')) {
      const tag = part.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push(tag);
      if (tags.length >= MAX_TAGS) return tags;
    }
  }
  return tags;
}

export function sanitizeNote(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.replace(/\r\n/g, '\n').slice(0, MAX_NOTE_LENGTH);
}

export function parseModMeta(raw: string): ModMetaMap {
  try {
    const parsed = JSON.parse(raw) as { mods?: unknown };
    if (!parsed.mods || typeof parsed.mods !== 'object') return {};
    const result: ModMetaMap = {};
    for (const [id, value] of Object.entries(parsed.mods as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const entry = value as Partial<ModMetaEntry>;
      result[id.trim().toLowerCase()] = {
        tags: normalizeTags(entry.tags),
        note: sanitizeNote(entry.note),
        updatedAt:
          typeof entry.updatedAt === 'string'
            ? entry.updatedAt
            : new Date(0).toISOString(),
      };
    }
    return result;
  } catch {
    return {};
  }
}

/** Sets one mod's entry; an entry with no tags and no note is dropped. */
export function applyModMeta(
  meta: ModMetaMap,
  packageId: string,
  patch: { tags?: unknown; note?: unknown },
  now: string = new Date().toISOString()
): ModMetaMap {
  const id = packageId.trim().toLowerCase();
  if (!id) return meta;
  const previous = meta[id];
  const tags = patch.tags === undefined ? previous?.tags ?? [] : normalizeTags(patch.tags);
  const note = patch.note === undefined ? previous?.note ?? '' : sanitizeNote(patch.note);
  const next = { ...meta };
  if (tags.length === 0 && note.trim() === '') {
    delete next[id];
    return next;
  }
  next[id] = { tags, note, updatedAt: now };
  return next;
}

export async function readModMeta(dir: string): Promise<ModMetaMap> {
  try {
    const raw = await fsp.readFile(path.join(dir, FILE_NAME), 'utf-8');
    return parseModMeta(raw);
  } catch {
    return {};
  }
}

export async function writeModMeta(dir: string, meta: ModMetaMap): Promise<void> {
  await fsp.mkdir(dir, { recursive: true });
  const target = path.join(dir, FILE_NAME);
  const temp = `${target}.tmp`;
  await fsp.writeFile(temp, JSON.stringify({ mods: meta }, null, 2), 'utf-8');
  await fsp.rename(temp, target);
}
