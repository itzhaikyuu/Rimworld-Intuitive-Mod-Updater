import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The paste address each instance's list was last uploaded to.
 *
 * A paste is a snapshot with a year to live, so opening the share dialog again
 * has nothing to gain from a second upload: the address already holds this
 * list. Remembering it, together with a fingerprint of what it contains, lets a
 * share hand back that same address until the list itself changes or the paste
 * gets close to expiring.
 */

export interface SharedLink {
  url: string;
  /** Fingerprint of the list the link was made from. */
  fingerprint: string;
  /** When the paste was made, so it can be retired before it expires. */
  at: string;
}

type SharedLinkMap = Record<string, SharedLink>;

function filePath(): string {
  return path.join(app.getPath('userData'), 'shared-links.json');
}

function readAll(): SharedLinkMap {
  try {
    const raw = fs.readFileSync(filePath(), 'utf-8');
    const parsed = JSON.parse(raw) as SharedLinkMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(all: SharedLinkMap): void {
  try {
    const target = filePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(all, null, 2)}\n`, 'utf-8');
  } catch {
    // Losing the record only costs another upload, never a list.
  }
}

export function readSharedLink(instanceId: string): SharedLink | null {
  const found = readAll()[String(instanceId ?? '').trim()];
  if (!found || typeof found !== 'object' || !found.url) return null;
  return found;
}

export function saveSharedLink(instanceId: string, link: SharedLink): void {
  const id = String(instanceId ?? '').trim();
  if (!id || !link.url) return;
  writeAll({ ...readAll(), [id]: link });
}
