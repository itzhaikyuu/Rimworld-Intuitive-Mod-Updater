import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * What the author chose to say about an instance's mod list.
 *
 * The description and thumbnail are asked for when a list is shared, and they
 * belong to the list rather than to the instance, so they are kept beside the
 * instance id instead of being written into the instance's own description.
 * Every upload reads them, which keeps a link made later consistent with what
 * the author entered the first time.
 *
 * A thumbnail is a small data URL. It is stored inside the modpack document so
 * a shared list needs no hosting of its own, and it is capped well below what a
 * paste or a gist will take.
 */

export interface PackExtra {
  /** Up to 200 characters, the length the registry index keeps. */
  description: string;
  /** `data:image/...` URL, or ''. */
  thumbnail: string;
}

const EMPTY: PackExtra = { description: '', thumbnail: '' };

type PackExtraMap = Record<string, PackExtra>;

function filePath(): string {
  return path.join(app.getPath('userData'), 'pack-extras.json');
}

function readAll(): PackExtraMap {
  try {
    const raw = fs.readFileSync(filePath(), 'utf-8');
    const parsed = JSON.parse(raw) as PackExtraMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(all: PackExtraMap): void {
  try {
    const target = filePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(all, null, 2)}\n`, 'utf-8');
  } catch {
    // Losing this only costs the description, never a list.
  }
}

export function readPackExtra(instanceId: string): PackExtra {
  const found = readAll()[String(instanceId ?? '').trim()];
  if (!found || typeof found !== 'object') return { ...EMPTY };
  return {
    description:
      typeof found.description === 'string' ? found.description.slice(0, 200) : '',
    thumbnail:
      typeof found.thumbnail === 'string' &&
      /^data:image\//i.test(found.thumbnail)
        ? found.thumbnail.slice(0, 300_000)
        : '',
  };
}

export function savePackExtra(instanceId: string, extra: PackExtra): PackExtra {
  const id = String(instanceId ?? '').trim();
  const next: PackExtra = {
    description: String(extra?.description ?? '').slice(0, 200).trim(),
    thumbnail:
      typeof extra?.thumbnail === 'string' &&
      /^data:image\//i.test(extra.thumbnail)
        ? extra.thumbnail.slice(0, 300_000)
        : '',
  };
  if (!id) return next;
  writeAll({ ...readAll(), [id]: next });
  return next;
}
