/**
 * Comparing and merging two modpacks.
 *
 * Kept free of filesystem or Electron imports so the same rules run in the
 * renderer and in tests: a pack is only a list of package ids, Workshop ids
 * and a load order, so comparing them is a set comparison.
 */

export interface PackSetting {
  name: string;
  content: string;
}

export interface PackLikeMod {
  workshopId: string;
  packageId: string;
  name: string;
}

export interface PackLike {
  name: string;
  gameVersion: string;
  description?: string;
  mods: PackLikeMod[];
  loadOrder: string[];
  settings?: PackSetting[];
}

const MAX_SETTINGS_FILES = 300;
const MAX_SETTING_BYTES = 512_000;
const MAX_SETTINGS_TOTAL = 4_000_000;
const PACKAGE_ID_PATTERN = /^[a-z0-9._-]+$/i;

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Only plain XML settings files with bounded size; never a path. */
export function normalizeModpackSettings(input: unknown): PackSetting[] {
  if (!Array.isArray(input)) return [];
  const result: PackSetting[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const content = typeof item.content === 'string' ? item.content : '';
    if (!/\.xml$/i.test(name)) continue;
    if (name.startsWith('.') || /[\\/]/.test(name) || name.length > 120) continue;
    if (!content || byteLength(content) > MAX_SETTING_BYTES) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    total += byteLength(content);
    if (total > MAX_SETTINGS_TOTAL) break;
    result.push({ name, content });
    if (result.length >= MAX_SETTINGS_FILES) break;
  }
  return result;
}

function normalizeOrder(order: string[]): string[] {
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

export interface ModpackComparison {
  baseName: string;
  otherName: string;
  baseGameVersion: string;
  otherGameVersion: string;
  /** Mods only the other pack lists. */
  added: PackLikeMod[];
  /** Mods only the base pack lists. */
  removed: PackLikeMod[];
  /** Mods in both packs. */
  shared: { packageId: string; name: string; workshopId: string }[];
  /** True when the shared mods are in a different relative order. */
  orderChanged: boolean;
  settingsOnlyInBase: string[];
  settingsOnlyInOther: string[];
  settingsChanged: string[];
}

export function compareModpacks(base: PackLike, other: PackLike): ModpackComparison {
  const baseIds = new Set(base.mods.map((mod) => mod.packageId));
  const otherIds = new Set(other.mods.map((mod) => mod.packageId));
  const added = other.mods.filter((mod) => !baseIds.has(mod.packageId));
  const removed = base.mods.filter((mod) => !otherIds.has(mod.packageId));
  const shared = base.mods
    .filter((mod) => otherIds.has(mod.packageId))
    .map((mod) => ({
      packageId: mod.packageId,
      name: mod.name || mod.packageId,
      workshopId: mod.workshopId,
    }));

  const sharedIds = new Set(shared.map((mod) => mod.packageId));
  const baseSharedOrder = normalizeOrder(base.loadOrder).filter((id) =>
    sharedIds.has(id)
  );
  const otherSharedOrder = normalizeOrder(other.loadOrder).filter((id) =>
    sharedIds.has(id)
  );
  const orderChanged = baseSharedOrder.join('|') !== otherSharedOrder.join('|');

  const baseSettings = new Map(
    (base.settings ?? []).map((item) => [item.name.toLowerCase(), item.content])
  );
  const otherSettings = new Map(
    (other.settings ?? []).map((item) => [item.name.toLowerCase(), item.content])
  );
  const settingsOnlyInBase: string[] = [];
  const settingsOnlyInOther: string[] = [];
  const settingsChanged: string[] = [];
  for (const [name, content] of baseSettings) {
    if (!otherSettings.has(name)) settingsOnlyInBase.push(name);
    else if (otherSettings.get(name) !== content) settingsChanged.push(name);
  }
  for (const name of otherSettings.keys()) {
    if (!baseSettings.has(name)) settingsOnlyInOther.push(name);
  }

  return {
    baseName: base.name,
    otherName: other.name,
    baseGameVersion: base.gameVersion,
    otherGameVersion: other.gameVersion,
    added,
    removed,
    shared,
    orderChanged,
    settingsOnlyInBase,
    settingsOnlyInOther,
    settingsChanged,
  };
}

/**
 * Merges two packs: the base keeps its identity and order, and mods only the
 * other pack lists are appended in that pack's order. Settings the base does
 * not carry are added; a setting both have keeps the base's copy.
 */
export function mergeModpacks<T extends PackLike>(base: T, other: PackLike): T {
  const known = new Set(base.mods.map((mod) => mod.packageId));
  const mods = [
    ...base.mods,
    ...other.mods.filter((mod) => !known.has(mod.packageId)),
  ];

  const order = normalizeOrder(base.loadOrder);
  const addedOrder = normalizeOrder(other.loadOrder).filter(
    (id) => !order.includes(id)
  );
  const loadOrder = normalizeOrder([...order, ...addedOrder]);

  const settingsByName = new Map(
    (base.settings ?? []).map((item) => [item.name.toLowerCase(), item])
  );
  const settings: PackSetting[] = [...(base.settings ?? [])];
  for (const item of other.settings ?? []) {
    const key = item.name.toLowerCase();
    if (settingsByName.has(key)) continue;
    settingsByName.set(key, item);
    settings.push(item);
  }

  return {
    ...base,
    gameVersion: base.gameVersion || other.gameVersion,
    description: base.description || other.description || '',
    mods,
    loadOrder,
    ...(settings.length > 0 ? { settings } : {}),
    updatedAt: new Date().toISOString(),
  } as T;
}
