import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { replaceActiveModsInXml } from './loadOrder';
import { detectInstalledGameVersionSync } from './gameVersion';

/**
 * ModsConfig.xml editing lives here (no Electron imports) so the enable/disable
 * logic can be tested with plain Node.
 */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Adds or removes a package id in the `<activeMods>` list of a ModsConfig.xml
 * document, leaving the version, expansions and the rest of the load order
 * untouched. RimSort and RimWorld both read this file, so a change here is a
 * real change to the active mod list.
 */
export function setActiveModInXml(
  xml: string,
  packageId: string,
  enabled: boolean
): { xml: string; changed: boolean } {
  const target = packageId.trim().toLowerCase();
  if (!target || !/^[a-z0-9._-]+$/.test(target)) {
    throw new Error(`Invalid package id: ${packageId}`);
  }

  const blockMatch = xml.match(/<activeMods>([\s\S]*?)<\/activeMods>/i);
  if (!blockMatch) {
    throw new Error('ModsConfig.xml has no <activeMods> list.');
  }

  const block = blockMatch[1];
  const itemPattern = new RegExp(
    `[ \\t]*<li>\\s*${escapeRegExp(target)}\\s*</li>[ \\t]*`,
    'i'
  );
  const alreadyActive = [...block.matchAll(/<li>([\s\S]*?)<\/li>/gi)].some(
    (m) => m[1].trim().toLowerCase() === target
  );

  if (enabled) {
    if (alreadyActive) return { xml, changed: false };
    const newline = block.includes('\r\n') ? '\r\n' : '\n';
    const indent = block.match(/\r?\n([ \t]+)<li>/)?.[1] ?? '    ';
    const insert = `${newline}${indent}<li>${target}</li>`;
    const trailing = block.match(/(\r?\n)([ \t]*)$/);
    const nextBlock = trailing
      ? `${block.slice(0, block.length - trailing[0].length)}${insert}${trailing[0]}`
      : `${block}${insert}`;
    return { xml: xml.replace(block, () => nextBlock), changed: true };
  }

  if (!alreadyActive) return { xml, changed: false };
  let nextBlock = block.replace(
    new RegExp(`\\r?\\n${itemPattern.source}`, 'i'),
    () => ''
  );
  if (nextBlock === block) {
    nextBlock = block.replace(itemPattern, () => '');
  }
  if (nextBlock === block) {
    // Last entry on an inline <activeMods><li>…</li></activeMods> block.
    nextBlock = block.replace(
      new RegExp(`<li>\\s*${escapeRegExp(target)}\\s*</li>`, 'i'),
      () => ''
    );
  }
  return { xml: xml.replace(block, () => nextBlock), changed: true };
}

/** Package ids currently enabled in a ModsConfig.xml document. */
export function listActiveModIds(xml: string): string[] {
  const block = xml.match(/<activeMods>([\s\S]*?)<\/activeMods>/i);
  if (!block) return [];
  return [...block[1].matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((m) =>
    m[1].trim().toLowerCase()
  );
}

/**
 * DLC package ids the player owns, from `<knownExpansions>`.
 *
 * The DLCs themselves live in the game's `Data` folder rather than `Mods`, so
 * a dependency check has to know about them or every mod that requires an
 * expansion reports it as missing.
 */
export function listKnownExpansions(xml: string): string[] {
  const block = xml.match(/<knownExpansions>([\s\S]*?)<\/knownExpansions>/i);
  if (!block) return [];
  return [...block[1].matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((m) =>
    m[1].trim().toLowerCase()
  );
}

/**
 * Drops enabled mods that no longer exist on disk. RimWorld only loads mods
 * present in its Mods folder, so a stale entry otherwise keeps a deleted mod
 * alive whenever a leftover copy of it still sits in the game folder.
 * Everything still installed keeps its position, so the load order survives.
 */
export function pruneActiveModsInXml(
  xml: string,
  availablePackageIds: Iterable<string>
): { xml: string; removed: string[] } {
  const available = new Set(
    [...availablePackageIds].map((id) => id.trim().toLowerCase())
  );
  const active = listActiveModIds(xml);
  const removed = active.filter((id) => !available.has(id));
  let next = xml;
  for (const id of removed) {
    next = setActiveModInXml(next, id, false).xml;
  }
  return { xml: next, removed };
}

/**
 * Applies the prune to a ModsConfig.xml on disk, keeping a backup of the old
 * list. Never runs when the available list is empty, so an unreadable Mods
 * folder can never wipe someone's load order.
 */
export async function pruneModsConfigToAvailable(
  modsConfigPath: string,
  availablePackageIds: Iterable<string>
): Promise<{ removed: string[]; backedUp: boolean }> {
  if (!fs.existsSync(modsConfigPath)) return { removed: [], backedUp: false };
  const available = new Set(
    [...availablePackageIds].map((id) => id.trim().toLowerCase())
  );
  if (available.size === 0) return { removed: [], backedUp: false };

  const xml = await fsp.readFile(modsConfigPath, 'utf-8');
  const result = pruneActiveModsInXml(xml, available);
  if (result.removed.length === 0) return { removed: [], backedUp: false };

  let backedUp = false;
  try {
    await fsp.copyFile(modsConfigPath, `${modsConfigPath}.rimu-backup`);
    backedUp = true;
  } catch {
    // A missing backup must not block the write.
  }

  const tempPath = `${modsConfigPath}.rimu.tmp`;
  await fsp.writeFile(tempPath, ensureModsConfigVersion(result.xml), 'utf-8');
  await fsp.rename(tempPath, modsConfigPath);
  return { removed: result.removed, backedUp };
}

/**
 * Mirrors a ModsConfig.xml into another location (the game's real config
 * folder). RimWorld resolves its save-data folder in more than one way: Steam
 * launches, shortcuts and launchers can drop command-line arguments, so the
 * config the game actually reads is written directly instead of relying only on
 * -savedatafolder. The previous file is kept as `.rimu-backup`.
 */
export async function mirrorModsConfig(
  sourcePath: string,
  targetPath: string
): Promise<boolean> {
  if (!sourcePath || !targetPath) return false;
  if (path.resolve(sourcePath) === path.resolve(targetPath)) return false;
  if (!fs.existsSync(sourcePath)) return false;

  const sourceXml = await fsp.readFile(sourcePath, 'utf-8');
  let targetXml = '';
  try {
    targetXml = await fsp.readFile(targetPath, 'utf-8');
  } catch {
    targetXml = '';
  }
  if (targetXml === sourceXml) return false;

  await fsp.mkdir(path.dirname(targetPath), { recursive: true });
  if (targetXml) {
    await fsp.copyFile(targetPath, `${targetPath}.rimu-backup`).catch(() => {});
  }
  const tempPath = `${targetPath}.rimu.tmp`;
  await fsp.writeFile(tempPath, sourceXml, 'utf-8');
  await fsp.rename(tempPath, targetPath);
  return true;
}

/**
 * One hand-made change to the load order: a slot up or down, or next to
 * another mod. Both directions exist because the two UIs that produce them
 * know different things: the arrows only know a direction, a drag knows exactly
 * where the row was dropped.
 */
export type LoadOrderMove =
  | { direction: 'up' | 'down' }
  | { before: string }
  | { after: string };

const CORE_PACKAGE_ID = 'ludeon.rimworld';

/**
 * Moves one active mod inside `<activeMods>` and returns the new order.
 *
 * Core is the game's own base package and must stay first, so it is never
 * moved and nothing is ever placed above it. Unknown ids change nothing, which
 * keeps a stale window from corrupting a list that changed underneath it.
 */
export function moveActiveModInXml(
  xml: string,
  packageId: string,
  move: LoadOrderMove
): { order: string[]; changed: boolean } {
  const order = listActiveModIds(xml);
  const id = packageId.trim().toLowerCase();
  const from = order.indexOf(id);
  if (from < 0 || id === CORE_PACKAGE_ID) return { order, changed: false };

  // Index is computed against the list without the moved entry, so the insert
  // position means the same thing whether the mod travels up or down.
  const next = order.filter((entry) => entry !== id);
  let insertAt: number;
  if ('direction' in move) {
    if (move.direction === 'up') {
      if (from === 0) return { order, changed: false };
      insertAt = from - 1;
    } else {
      if (from === order.length - 1) return { order, changed: false };
      insertAt = from + 1;
    }
  } else if ('before' in move) {
    const at = next.indexOf(move.before.trim().toLowerCase());
    if (at < 0) return { order, changed: false };
    insertAt = at;
  } else {
    const at = next.indexOf(move.after.trim().toLowerCase());
    if (at < 0) return { order, changed: false };
    insertAt = at + 1;
  }

  const coreFirst = order[0] === CORE_PACKAGE_ID;
  const lowest = coreFirst ? 1 : 0;
  insertAt = Math.max(lowest, Math.min(insertAt, next.length));

  next.splice(insertAt, 0, id);
  const changed = next.some((entry, index) => entry !== order[index]);
  return { order: changed ? next : order, changed };
}

/**
 * Applies one move to the ModsConfig.xml on disk. Writes through a temp file,
 * so an interrupted write can never leave a half-written load order behind.
 */
export async function moveModInModsConfig(
  modsConfigPath: string,
  packageId: string,
  move: LoadOrderMove
): Promise<{ path: string; order: string[]; changed: boolean }> {
  if (!fs.existsSync(modsConfigPath)) {
    throw new Error(`ModsConfig.xml not found at ${modsConfigPath}.`);
  }
  const xml = await fsp.readFile(modsConfigPath, 'utf-8');
  const result = moveActiveModInXml(xml, packageId, move);
  if (!result.changed) {
    return { path: modsConfigPath, order: result.order, changed: false };
  }
  const tempPath = `${modsConfigPath}.rimu-move.tmp`;
  await fsp.writeFile(
    tempPath,
    ensureModsConfigVersion(replaceActiveModsInXml(xml, result.order)),
    'utf-8'
  );
  await fsp.rename(tempPath, modsConfigPath);
  return { path: modsConfigPath, order: result.order, changed: true };
}

/**
 * Makes sure a ModsConfig.xml about to be written says which game version it
 * belongs to.
 *
 * RimWorld 1.7 resets the enabled list when `<version>` is missing or empty.
 * An existing version is kept as it is; a missing one is filled from the
 * installed game, and nothing is changed when no version is known at all.
 */
export function ensureModsConfigVersion(
  xml: string,
  version?: string
): string {
  const wanted = (version ?? detectInstalledGameVersionSync()).trim();
  if (!wanted) return xml;

  const current = xml.match(/<version>([\s\S]*?)<\/version>/i);
  if (current && current[1].trim()) return xml;
  if (current) {
    return xml.replace(current[0], () => `<version>${wanted}</version>`);
  }
  // A self-closing or empty element in either spelling also counts as missing.
  const emptyTag = xml.match(/<version\s*\/>/i);
  if (emptyTag) {
    return xml.replace(emptyTag[0], () => `<version>${wanted}</version>`);
  }
  const root = xml.match(/<ModsConfigData([^>]*)>/i);
  if (!root) return xml;
  const newline = xml.includes('\r\n') ? '\r\n' : '\n';
  return xml.replace(root[0], () => `${root[0]}${newline}  <version>${wanted}</version>`);
}

/**
 * Persists an enable/disable toggle to a ModsConfig.xml on disk. Writes
 * through a temp file so an interrupted write cannot truncate a mod list.
 */
export async function writeModActiveToModsConfig(
  modsConfigPath: string,
  packageId: string,
  enabled: boolean
): Promise<{ path: string; changed: boolean }> {
  if (!fs.existsSync(modsConfigPath)) {
    throw new Error(`ModsConfig.xml not found at ${modsConfigPath}.`);
  }
  const xml = await fsp.readFile(modsConfigPath, 'utf-8');
  const result = setActiveModInXml(xml, packageId, enabled);
  if (result.changed) {
    const tempPath = `${modsConfigPath}.rimu.tmp`;
    await fsp.writeFile(
      tempPath,
      ensureModsConfigVersion(result.xml),
      'utf-8'
    );
    await fsp.rename(tempPath, modsConfigPath);
  }
  return { path: modsConfigPath, changed: result.changed };
}
