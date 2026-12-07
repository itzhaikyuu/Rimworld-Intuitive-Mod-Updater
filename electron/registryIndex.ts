import {
  MAX_REGISTRY_ENTRIES,
  registryPackUrl,
} from './registryUrls';

/**
 * Reads the registry's generated `index.json`.
 *
 * Kept free of Electron imports so the rules can be tested with plain Node. An
 * entry that does not look right is dropped rather than shown: the index is a
 * public file, and a hand-edited one must not be able to point the app at an
 * arbitrary address or a file that is not a pack.
 *
 * Votes come from the repository's workflow, which counts reactions on each
 * submission issue and writes them here. The app never invents a count and
 * never votes without the user's own GitHub token.
 */

export interface RegistryEntry {
  name: string;
  author: string;
  version: string;
  gameVersion: string;
  description: string;
  mods: number;
  file: string;
  /** Raw address the pack is imported from. */
  url: string;
  updatedAt: string;
  /** Submission issue whose reactions are the votes; 0 when unknown. */
  issue: number;
  up: number;
  down: number;
  /** Inline picture the author gave; only a data URL is accepted. */
  thumbnail?: string;
}

const MAX_THUMBNAIL = 300_000;

/** A picture has to travel with the list; a link could disappear. */
function thumbnailOf(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^data:image\//i.test(text)) return '';
  return text.slice(0, MAX_THUMBNAIL);
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function issueNumber(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const issue = Math.floor(value);
  return issue > 0 && issue < 100_000_000 ? issue : 0;
}

/** The index is a `{ schema, packs: [...] }` document; a bare array is accepted. */
export function parseRegistryIndex(raw: string, repo: string): RegistryEntry[] {
  const parsed = JSON.parse(raw) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? (parsed as { packs?: unknown }).packs
      : null;
  if (!Array.isArray(list)) {
    throw new Error('The registry index is not a list of modpacks.');
  }

  const entries: RegistryEntry[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (entries.length >= MAX_REGISTRY_ENTRIES) break;
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const name = text(record.name, 120);
    const file = text(record.file, 200);
    const url = registryPackUrl(repo, file);
    if (!name || !url || seen.has(file)) continue;
    const mods = record.mods;
    if (typeof mods !== 'number' || !Number.isFinite(mods) || mods < 1) continue;
    seen.add(file);
    entries.push({
      name,
      author: text(record.author, 80),
      version: text(record.version, 32),
      gameVersion: text(record.gameVersion, 32),
      description: text(record.description, 400),
      mods: Math.floor(mods),
      file,
      url,
      updatedAt: text(record.updatedAt, 40),
      issue: issueNumber(record.issue),
      up: count(record.up),
      down: count(record.down),
      ...(thumbnailOf(record.thumbnail)
        ? { thumbnail: thumbnailOf(record.thumbnail) }
        : {}),
    });
  }
  return entries;
}
