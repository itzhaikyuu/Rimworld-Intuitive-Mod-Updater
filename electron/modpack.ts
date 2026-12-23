/**
 * Modpack file format (`.rimu-modpack`).
 *
 * A modpack is a small JSON document that names Workshop items and the load
 * order they belong in — never mod binaries or file paths, so importing one
 * cannot place arbitrary files on disk or run anything. Every mod is fetched
 * through the same anonymous SteamCMD download the app already uses.
 *
 * Kept free of Electron imports so the format can be tested with plain Node.
 */

import {
  compareModpacks as comparePacks,
  mergeModpacks as mergePacks,
  normalizeModpackSettings,
} from '../src/utils/modpackCompare';

export const MODPACK_SCHEMA = 'rimu.modpack/1';
export const MODPACK_EXTENSION = '.rimu-modpack';

/** Limits that keep a hand-made or hostile file from wrecking the app. */
export const MAX_MODPACK_MODS = 1000;
const MAX_NAME = 120;
const MAX_DESCRIPTION = 8000;
const MAX_VERSION = 32;
/** A picture travels inside the document, so it stays small. */
const MAX_THUMBNAIL = 300_000;
/** Mod settings travel as small XML files, capped so a pack stays a list. */
const MAX_SETTINGS_FILES = 300;
const MAX_SETTING_BYTES = 512_000;
const MAX_SETTINGS_TOTAL = 4_000_000;

const PACKAGE_ID_PATTERN = /^[a-z0-9._-]+$/i;
const WORKSHOP_ID_PATTERN = /^\d{5,12}$/;

export interface ModpackMod {
  /** Workshop item id; empty for a mod that is not on the Workshop. */
  workshopId: string;
  packageId: string;
  name: string;
}

/** One mod's settings XML (`Config/<name>.xml`) carried inside the pack. */
export interface ModpackSetting {
  name: string;
  content: string;
}

export interface Modpack {
  schema: string;
  id: string;
  name: string;
  /** The pack's own version, e.g. "1.3.0". */
  version: string;
  /** RimWorld version the pack was built for, e.g. "1.6.4109". */
  gameVersion: string;
  description: string;
  author: string;
  mods: ModpackMod[];
  /** Active load order, Core first. */
  loadOrder: string[];
  createdAt: string;
  updatedAt: string;
  /** Small `data:image/...` picture the author chose; absent when none. */
  thumbnail?: string;
  /** Mod settings XML files the author chose to carry with the list. */
  settings?: ModpackSetting[];
}

export interface BuildModpackInput {
  name: string;
  version?: string;
  gameVersion?: string;
  description?: string;
  author?: string;
  mods: ModpackMod[];
  loadOrder: string[];
  /** `data:image/...` URL; dropped when it is not one. */
  thumbnail?: string;
  /** Mod settings XML files to carry with the list. */
  settings?: ModpackSetting[];
  now?: Date;
}

/** Lowercase, de-duplicate and put Core first, the way ModsConfig.xml wants it. */
export function normalizeLoadOrder(order: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of order) {
    const id = String(raw ?? '').trim().toLowerCase();
    if (!id || !PACKAGE_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  const coreIndex = result.indexOf('ludeon.rimworld');
  if (coreIndex > 0) {
    result.splice(coreIndex, 1);
    result.unshift('ludeon.rimworld');
  }
  return result;
}

/** "1.6.4109 rev435" → "1.6" (what mods declare in supportedVersions). */
export function gameLineOf(version: string): string {
  const match = String(version ?? '').match(/(\d+)\.(\d+)/);
  return match ? `${match[1]}.${match[2]}` : '';
}

export function modpackFileName(name: string, version: string): string {
  const base = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const suffix = version.trim()
    ? `-${version.trim().replace(/[^0-9A-Za-z._-]/g, '')}`
    : '';
  return `${base || 'modpack'}${suffix}${MODPACK_EXTENSION}`;
}

export function buildModpack(input: BuildModpackInput): Modpack {
  const now = input.now ?? new Date();
  const stamp = now.toISOString();
  const mods = input.mods
    .map((mod) => ({
      workshopId: String(mod.workshopId ?? '').trim(),
      packageId: String(mod.packageId ?? '').trim().toLowerCase(),
      name: String(mod.name ?? '').trim().slice(0, MAX_NAME),
    }))
    .filter((mod) => PACKAGE_ID_PATTERN.test(mod.packageId))
    .slice(0, MAX_MODPACK_MODS);

  const name = input.name.trim().slice(0, MAX_NAME) || 'Modpack';
  const thumbnail = dataUrlOrEmpty(input.thumbnail);
  const settings = normalizeSettings(input.settings);
  return {
    schema: MODPACK_SCHEMA,
    id: name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'modpack',
    name,
    version: (input.version ?? '').trim().slice(0, MAX_VERSION),
    gameVersion: (input.gameVersion ?? '').trim().slice(0, MAX_VERSION),
    description: (input.description ?? '').slice(0, MAX_DESCRIPTION),
    author: (input.author ?? '').trim().slice(0, MAX_NAME),
    mods,
    loadOrder: normalizeLoadOrder(input.loadOrder),
    ...(thumbnail ? { thumbnail } : {}),
    ...(settings.length > 0 ? { settings } : {}),
    createdAt: stamp,
    updatedAt: stamp,
  };
}

/**
 * Keeps only plain XML settings files with bounded size. A name with a path
 * separator is refused so a pack can never write outside the Config folder.
 */
export function normalizeSettings(input: unknown): ModpackSetting[] {
  return normalizeModpackSettings(input);
}

export function serializeModpack(pack: Modpack): string {
  return `${JSON.stringify(pack, null, 2)}\n`;
}

function asText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Only an inline picture is accepted: a link would break when it goes away. */
function dataUrlOrEmpty(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^data:image\//i.test(text)) return '';
  return text.slice(0, MAX_THUMBNAIL);
}

/**
 * Reads a modpack file. Throws a message a user can act on when the file is not
 * a modpack, or is one this build is too old to understand.
 */
export function parseModpack(text: string): Modpack {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not a RIMU modpack (it is not valid JSON).');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('That file is not a RIMU modpack.');
  }

  const doc = raw as Record<string, unknown>;
  const schema = asText(doc.schema, 64).toLowerCase();
  if (!schema) {
    throw new Error(
      'That file is not a RIMU modpack (it has no "schema" field).'
    );
  }
  if (schema !== MODPACK_SCHEMA) {
    throw new Error(
      `This modpack uses "${schema}", which this version of RIMU does not understand. Update RIMU and try again.`
    );
  }

  const name = asText(doc.name, MAX_NAME);
  if (!name) throw new Error('The modpack has no name.');

  const mods: ModpackMod[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(doc.mods) ? doc.mods : []) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const packageId = asText(item.packageId, 200).toLowerCase();
    if (!packageId || !PACKAGE_ID_PATTERN.test(packageId)) continue;
    if (seen.has(packageId)) continue;
    seen.add(packageId);
    const workshopId = asText(item.workshopId, 12);
    mods.push({
      workshopId: WORKSHOP_ID_PATTERN.test(workshopId) ? workshopId : '',
      packageId,
      name: asText(item.name, MAX_NAME),
    });
    if (mods.length >= MAX_MODPACK_MODS) break;
  }
  if (mods.length === 0) {
    throw new Error('The modpack does not list any usable mods.');
  }

  return {
    schema: MODPACK_SCHEMA,
    id: asText(doc.id, 60) || 'modpack',
    name,
    version: asText(doc.version, MAX_VERSION),
    gameVersion: asText(doc.gameVersion, MAX_VERSION),
    description: typeof doc.description === 'string'
      ? doc.description.slice(0, MAX_DESCRIPTION)
      : '',
    author: asText(doc.author, MAX_NAME),
    mods,
    loadOrder: normalizeLoadOrder(
      Array.isArray(doc.loadOrder)
        ? doc.loadOrder.filter((item): item is string => typeof item === 'string')
        : []
    ),
    createdAt: asText(doc.createdAt, 40),
    updatedAt: asText(doc.updatedAt, 40),
    ...(dataUrlOrEmpty(doc.thumbnail)
      ? { thumbnail: dataUrlOrEmpty(doc.thumbnail) }
      : {}),
    ...(normalizeSettings(doc.settings).length > 0
      ? { settings: normalizeSettings(doc.settings) }
      : {}),
  };
}

export type ModpackComparison = import('../src/utils/modpackCompare').ModpackComparison;

/** Compares two packs by package id. Read-only. */
export function compareModpacks(base: Modpack, other: Modpack): ModpackComparison {
  return comparePacks(base, other);
}

/** Merges two packs, keeping the base's identity and order. */
export function mergeModpacks(base: Modpack, other: Modpack): Modpack {
  return mergePacks(base, other);
}

/**
 * The load order to write for an install: the pack's own order, limited to mods
 * that really landed on disk, then any other installed mod the pack forgot.
 */
export function orderForInstalled(
  loadOrder: string[],
  installedPackageIds: string[]
): string[] {
  const installed = new Set(
    installedPackageIds.map((id) => id.trim().toLowerCase()).filter(Boolean)
  );
  const ordered = normalizeLoadOrder(loadOrder).filter((id) => installed.has(id));
  const extra = [...installed]
    .filter((id) => !ordered.includes(id))
    .sort((a, b) => a.localeCompare(b));
  return normalizeLoadOrder([...ordered, ...extra]);
}
