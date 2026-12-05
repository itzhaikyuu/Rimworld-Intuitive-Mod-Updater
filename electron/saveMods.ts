import fsp from 'node:fs/promises';

/**
 * Reads the mod list that RimWorld stores inside a save file.
 *
 * A `.rws` save is XML. RimWorld writes a `<meta>` block as the first child of
 * the root `<savegame>` element, and that block holds the game version, the
 * package ids of every mod the save was played with, and their Workshop ids.
 * The block is at the very start of the file, so a head read is enough: saves
 * can be tens of megabytes (map, pawns, history) and none of that is needed to
 * answer "which mods does this colony use?".
 *
 * Everything here is deliberately Electron-free and read-only so it can be
 * tested with plain Node and used by the main process without a window.
 */

export interface SaveMods {
  /** Colony name when the save records one, otherwise ''. */
  colonyName: string;
  /** `<gameVersion>` as written, e.g. "1.6.4109 rev435". */
  gameVersion: string;
  /** Package ids in the order the save lists them, normalized to lowercase. */
  packageIds: string[];
  /** Workshop file ids the save recorded, as strings. */
  workshopIds: string[];
}

export interface SaveComparison {
  /** Save mods that are neither installed nor active. */
  missing: string[];
  /** Save mods that are installed but not in the active list. */
  inactive: string[];
  /** Active mods the save never used. */
  extraActive: string[];
  /** Mods both lists share whose relative order differs. */
  orderChanged: string[];
}

const DEFAULT_META_BYTES = 262_144;

/** Package ids are compared case-insensitively everywhere in RimWorld. */
export function normalizePackageId(value: string): string {
  return value.trim().toLowerCase();
}

function stripBom(xml: string): string {
  return xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
}

/** All `<li>` values inside a block, trimmed and with empties dropped. */
function listItems(block: string): string[] {
  const items: string[] = [];
  const pattern = /<li>([\s\S]*?)<\/li>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(block)) !== null) {
    const value = match[1].trim();
    if (value) items.push(value);
  }
  return items;
}

/** First `<tag>` text inside a document, trimmed; '' when absent. */
function tagText(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? match[1].trim() : '';
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      unique.push(value);
    }
  }
  return unique;
}

/**
 * Parses the metadata block of a save file.
 *
 * Returns null when the document has no recognizable meta block or no
 * `<modIds>` list, which is the caller's signal that this is not a save it can
 * compare against (a scenario, an unrelated XML file, or a truncated read).
 */
export function parseSaveMods(xml: string): SaveMods | null {
  if (typeof xml !== 'string' || !xml) return null;
  const document = stripBom(xml);

  const metaStart = document.search(/<meta>/i);
  const metaEnd = document.search(/<\/meta>/i);
  // A meta block without its closing tag usually means the head read stopped
  // early; the meta always comes first, so parsing up to the end is still safe.
  const meta =
    metaStart >= 0
      ? document.slice(
          metaStart,
          metaEnd > metaStart ? metaEnd : document.length
        )
      : '';

  const modIdsOpen = (meta || document).search(/<modIds>/i);
  if (modIdsOpen < 0) return null;
  const source = meta || document;
  const blockStart = modIdsOpen + '<modIds>'.length;
  const modIdsClose = source.search(/<\/modIds>/i);
  const nextBlock = source.search(/<modSteamIds>/i);
  let blockEnd = source.length;
  if (modIdsClose > modIdsOpen) blockEnd = modIdsClose;
  else if (nextBlock > modIdsOpen) blockEnd = nextBlock;
  const packageBlock = source.slice(blockStart, blockEnd);

  const packageIds = dedupe(
    listItems(packageBlock).map(normalizePackageId).filter(Boolean)
  );
  if (packageIds.length === 0) return null;

  const steamBlock = (() => {
    const start = source.search(/<modSteamIds>/i);
    if (start < 0) return '';
    const from = start + '<modSteamIds>'.length;
    const close = source.search(/<\/modSteamIds>/i);
    return source.slice(from, close > start ? close : source.length);
  })();
  const workshopIds = dedupe(
    listItems(steamBlock).filter((value) => /^\d+$/.test(value))
  );

  const colonyName = tagText(meta, 'name') || tagText(document, 'name');

  return {
    colonyName,
    gameVersion: tagText(meta, 'gameVersion'),
    packageIds,
    workshopIds,
  };
}

/**
 * Reads only the head of a save file and parses its mod list.
 *
 * `maxBytes` exists for callers that want to be extra careful on a slow disk;
 * the meta block is always in the first few kilobytes of a real save.
 */
export async function parseSaveModsFromFile(
  filePath: string,
  maxBytes = DEFAULT_META_BYTES
): Promise<SaveMods | null> {
  const handle = await fsp.open(filePath, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return null;
    const length = Math.min(stat.size, Math.max(0, maxBytes));
    if (length === 0) return null;
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, 0);
    return parseSaveMods(buffer.toString('utf8'));
  } finally {
    await handle.close();
  }
}

/**
 * Ids that keep their relative order in both sequences (longest common
 * subsequence). Everything else is what actually moved, so swapping two mods
 * reports those two instead of the whole list.
 */
function longestCommonSubset(a: string[], b: string[]): Set<string> {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const kept = new Set<string>();
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      kept.add(a[i]);
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return kept;
}

/**
 * Compares a save's mod list with the active load order.
 *
 * - `missing`: the save needs these and they are neither installed nor active.
 * - `inactive`: installed, but switched off (the usual "enabled the wrong set").
 * - `extraActive`: active mods the colony never ran with.
 * - `orderChanged`: the smallest set of ids whose relative position differs,
 *   which is worth flagging even when the set matches exactly.
 *
 * The first three arrays keep the save's own order so the UI can present them
 * the way the file lists them. All ids are normalized before comparison.
 */
export function compareSaveToActive(
  save: { packageIds: string[]; workshopIds: string[] },
  active: string[],
  installedPackageIds: Set<string>
): SaveComparison {
  const saveIds = dedupe(
    (save?.packageIds ?? []).map(normalizePackageId).filter(Boolean)
  );
  const activeIds = dedupe(
    (active ?? []).map(normalizePackageId).filter(Boolean)
  );
  const installed = new Set(
    [...(installedPackageIds ?? new Set<string>())]
      .map(normalizePackageId)
      .filter(Boolean)
  );

  const saveSet = new Set(saveIds);
  const activeSet = new Set(activeIds);

  const missing = saveIds.filter(
    (id) => !installed.has(id) && !activeSet.has(id)
  );
  const inactive = saveIds.filter((id) => installed.has(id) && !activeSet.has(id));
  const extraActive = activeIds.filter((id) => !saveSet.has(id));

  const saveOrder = saveIds.filter((id) => activeSet.has(id));
  const activeOrder = activeIds.filter((id) => saveSet.has(id));
  const orderChanged =
    saveOrder.join('\n') === activeOrder.join('\n')
      ? []
      : saveOrder.filter((id) => !longestCommonSubset(saveOrder, activeOrder).has(id));

  return { missing, inactive, extraActive, orderChanged };
}
