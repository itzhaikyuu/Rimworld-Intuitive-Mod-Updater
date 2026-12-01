import type {
  WorkshopDependencyResolution,
  WorkshopItemDetails,
} from '../src/types/mods';

const STEAM_FILE_DETAILS_API =
  'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/';

const STEAM_COLLECTION_DETAILS_API =
  'https://api.steampowered.com/ISteamRemoteStorage/GetCollectionDetails/v1/';

const FALLBACK_DEP_MAP: Record<string, string[]> = {
  '2009463077': [],
  '818773962': ['2009463077'],
  '2023507013': ['2009463077', '818773962'],
  '2890901044': ['2009463077', '818773962'],
  '1909914131': ['2009463077', '818773962', '2023507013'],
  '836308268': ['2009463077'],
  '1508850027': ['2009463077'],
  '1279012058': ['2009463077'],
  '761421485': ['2009463077', '818773962'],
  '2878346573': ['2009463077'],
};

export function extractWorkshopIdFromUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^\d{5,12}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(
    /steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/?\?(?:[^#]*&)?id=(\d{5,12})\b/i
  );
  if (match) {
    return match[1];
  }
  const genericMatch = trimmed.match(/[?&]id=(\d{5,12})\b/);
  return genericMatch ? genericMatch[1] : null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function extractRequiredItemsContainer(html: string): string[] {
  const marker = html.search(/<div[^>]*id=["']RequiredItems["'][^>]*>/i);
  if (marker === -1) return [];

  // Walk div open/close tags starting at RequiredItems to isolate just that block
  let depth = 0;
  let endIndex = html.length;
  const tagRegex = /<\/?div\b[^>]*>/gi;
  tagRegex.lastIndex = marker;

  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(html)) !== null) {
    if (m[0].startsWith('</')) {
      depth -= 1;
      if (depth <= 0) {
        endIndex = m.index + m[0].length;
        break;
      }
    } else {
      depth += 1;
    }
  }

  const block = html.slice(marker, endIndex);
  const ids: string[] = [];
  const seen = new Set<string>();
  const linkMatches = block.matchAll(/href=["'][^"']*?[?&]id=(\d+)[^"']*["']/gi);
  for (const lm of linkMatches) {
    const id = lm[1];
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

function formatSize(bytesNum: number): { label: string; mb: number } {
  if (!Number.isFinite(bytesNum) || bytesNum <= 0) {
    return { label: 'SteamCMD', mb: 1.0 };
  }
  const mb = Math.max(0.01, bytesNum / (1024 * 1024));
  return {
    label: `${mb.toFixed(2)} MB`,
    mb: Number(mb.toFixed(2)),
  };
}

export async function fetchWorkshopItemDetails(
  workshopId: string
): Promise<WorkshopItemDetails> {
  const cleanId = workshopId.trim();
  const url = `https://steamcommunity.com/sharedfiles/filedetails/?id=${cleanId}`;

  let title = `Workshop Mod ${cleanId}`;
  let author = 'Steam Workshop';
  let fileSizeBytes = 0;
  let requiredWorkshopIds: string[] = [];

  // 1. Fetch Steam Web API metadata (title, file size)
  try {
    const body = new URLSearchParams({
      itemcount: '1',
      'publishedfileids[0]': cleanId,
    });
    const apiRes = await fetch(STEAM_FILE_DETAILS_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (apiRes.ok) {
      const json = (await apiRes.json()) as {
        response?: {
          publishedfiledetails?: Array<{
            title?: string;
            file_size?: string | number;
            creator?: string;
          }>;
        };
      };
      const detail = json.response?.publishedfiledetails?.[0];
      if (detail?.title?.trim()) {
        title = detail.title.trim();
      }
      if (detail?.file_size) {
        fileSizeBytes = Number(detail.file_size) || 0;
      }
    }
  } catch {
    // Fall through to HTML scrape / defaults
  }

  // 2. Fetch Steam Workshop item page HTML for RequiredItems + author/title fallback
  try {
    const htmlRes = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      requiredWorkshopIds = extractRequiredItemsContainer(html).filter(
        (id) => id !== cleanId
      );

      if (title === `Workshop Mod ${cleanId}`) {
        const titleMatch = html.match(
          /<div class="workshopItemTitle">([\s\S]*?)<\/div>/i
        );
        if (titleMatch) {
          title = decodeHtmlEntities(titleMatch[1]);
        }
      }

      const authorMatch = html.match(
        /<div class="friendBlockContent">\s*([^<\n]+)/i
      );
      if (authorMatch && authorMatch[1].trim()) {
        author = decodeHtmlEntities(authorMatch[1]);
      }
    }
  } catch {
    // Fallback to known dependency map if network fails
  }

  if (requiredWorkshopIds.length === 0 && FALLBACK_DEP_MAP[cleanId]) {
    requiredWorkshopIds = [...FALLBACK_DEP_MAP[cleanId]];
  }

  const sizeInfo = formatSize(fileSizeBytes);
  return {
    workshopId: cleanId,
    title,
    author,
    fileSizeLabel: sizeInfo.label,
    sizeMb: sizeInfo.mb,
    requiredWorkshopIds,
    url,
  };
}

export async function resolveWorkshopDependencyTree(
  rootWorkshopId: string
): Promise<WorkshopDependencyResolution> {
  const detailsById: Record<string, WorkshopItemDetails> = {};
  const orderedDependencyIds: string[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const MAX_DEPTH = 4;
  const MAX_ITEMS = 30;

  const visit = async (id: string, isRoot: boolean, depth: number) => {
    if (visited.has(id) || visiting.has(id) || depth > MAX_DEPTH) return;
    if (Object.keys(detailsById).length >= MAX_ITEMS) return;

    visiting.add(id);
    const details =
      detailsById[id] ?? (await fetchWorkshopItemDetails(id));
    detailsById[id] = details;

    for (const depId of details.requiredWorkshopIds) {
      await visit(depId, false, depth + 1);
    }

    visiting.delete(id);
    visited.add(id);
    if (!isRoot) {
      orderedDependencyIds.push(id);
    }
  };

  await visit(rootWorkshopId.trim(), true, 0);

  return {
    rootItem: detailsById[rootWorkshopId.trim()],
    orderedDependencyIds,
    detailsById,
  };
}

/**
 * Pulls the member ids out of a collection page. Used when Steam's collection
 * API is unavailable; only links inside `collectionItemDetails` blocks count, so
 * unrelated links on the page are never mistaken for mods.
 */
export function parseCollectionChildIds(html: string): string[] {
  // Each member starts with this marker; the first item link after it is that
  // member's own page. Splitting avoids nested <div>s ending a match early.
  const parts = html.split(/<div class="collectionItemDetails">/i).slice(1);
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const part of parts) {
    const match = part.match(/filedetails\/\?id=(\d{5,12})/i);
    if (!match) continue;
    const id = match[1];
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Reads a Workshop collection: its title and every member item.
 *
 * A collection is not downloadable through SteamCMD *as a collection*, so the
 * app expands it into the individual mods before queueing anything.
 */
/** Cheap API-only lookup: no page fetch, so it is safe to call for every mod. */
export async function fetchCollectionChildIdsViaApi(
  collectionId: string
): Promise<string[]> {
  const cleanId = collectionId.trim();
  if (!/^\d{5,12}$/.test(cleanId)) return [];

  const body = new URLSearchParams({
    collectioncount: '1',
    'publishedfileids[0]': cleanId,
  });
  const res = await fetch(STEAM_COLLECTION_DETAILS_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];

  const json = (await res.json()) as {
    response?: {
      collectiondetails?: Array<{
        publishedfileid?: string;
        children?: Array<{ publishedfileid?: string }>;
      }>;
    };
  };
  const childIds: string[] = [];
  for (const child of json.response?.collectiondetails?.[0]?.children ?? []) {
    const id = String(child.publishedfileid ?? '').trim();
    if (/^\d{5,12}$/.test(id) && !childIds.includes(id)) childIds.push(id);
  }
  return childIds;
}

/** Session cache so a dependency shared by many members is fetched once. */
const detailsCache = new Map<string, WorkshopItemDetails>();

async function cachedDetails(id: string): Promise<WorkshopItemDetails> {
  const hit = detailsCache.get(id);
  if (hit) return hit;
  const details = await fetchWorkshopItemDetails(id);
  detailsCache.set(id, details);
  return details;
}

async function eachWithConcurrency<T>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<void>
): Promise<void> {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const item = items[next];
        next += 1;
        await work(item);
      }
    }
  );
  await Promise.all(workers);
}

/**
 * Dependencies before the mods that need them, members first in Steam's order.
 * A mod whose own requirements are unknown is treated as a leaf.
 */
export function dependencyFirstOrder(
  memberIds: string[],
  requiredBy: Map<string, string[]>
): string[] {
  const MAX_ITEMS = 400;
  const MAX_DEPTH = 3;
  const seen = new Set<string>();
  const order: string[] = [];

  const visit = (id: string, depth: number) => {
    if (!id || seen.has(id) || depth > MAX_DEPTH) return;
    if (order.length >= MAX_ITEMS) return;
    seen.add(id);
    for (const dep of requiredBy.get(id) ?? []) {
      visit(dep, depth + 1);
    }
    order.push(id);
  };

  for (const id of memberIds) visit(id, 0);
  return order;
}

export interface WorkshopCollectionPlan {
  collectionId: string;
  title: string;
  /** The collection's own items, in Steam's order. */
  memberIds: string[];
  /** Members plus their missing dependencies, dependencies first. */
  orderedIds: string[];
  names: Record<string, string>;
}

/**
 * Expands a Workshop collection: its members, their dependencies and titles.
 *
 * SteamCMD cannot download a collection, and a collection's members do not
 * always list everything they need, so the requirements are resolved here and
 * ordered ahead of the mods that ask for them. Returns an empty plan for an
 * ordinary mod (one cheap API call).
 */
export async function planWorkshopCollection(
  collectionId: string
): Promise<WorkshopCollectionPlan> {
  const cleanId = collectionId.trim();
  const empty: WorkshopCollectionPlan = {
    collectionId: cleanId,
    title: '',
    memberIds: [],
    orderedIds: [],
    names: {},
  };
  if (!/^\d{5,12}$/.test(cleanId)) return empty;

  let memberIds = await fetchCollectionChildIdsViaApi(cleanId).catch(
    () => [] as string[]
  );
  if (memberIds.length === 0) {
    // Older or private collections: fall back to the page's member blocks.
    try {
      const res = await fetch(
        `https://steamcommunity.com/sharedfiles/filedetails/?id=${cleanId}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(12000),
        }
      );
      if (res.ok) memberIds = parseCollectionChildIds(await res.text());
    } catch {
      // No members available; the caller falls back to a single-mod download.
    }
  }
  if (memberIds.length === 0) return empty;

  let title = '';
  await eachWithConcurrency(memberIds, 5, async (id) => {
    try {
      await cachedDetails(id);
    } catch {
      // A member that cannot be read is still queued by id.
    }
  });
  title = detailsCache.get(cleanId)?.title ?? '';
  if (!title) {
    title = await cachedDetails(cleanId).then((d) => d.title).catch(() => '');
  }

  const requiredBy = () => {
    const map = new Map<string, string[]>();
    for (const [id, details] of detailsCache) {
      map.set(id, details.requiredWorkshopIds);
    }
    return map;
  };

  // Two passes: fetch the dependencies the first pass discovers, then order
  // again with their own requirements known.
  let orderedIds = dependencyFirstOrder(memberIds, requiredBy());
  const unknown = orderedIds.filter((id) => !detailsCache.has(id));
  if (unknown.length > 0) {
    await eachWithConcurrency(unknown, 5, async (id) => {
      try {
        await cachedDetails(id);
      } catch {
        // Missing metadata does not block the download.
      }
    });
    orderedIds = dependencyFirstOrder(memberIds, requiredBy());
  }

  const names: Record<string, string> = {};
  for (const id of orderedIds) {
    const name = detailsCache.get(id)?.title;
    if (name) names[id] = name;
  }

  return { collectionId: cleanId, title, memberIds, orderedIds, names };
}

export interface WorkshopUpdateInfo {
  timeUpdated: number;
  fileSizeBytes: number;
  title: string;
}

export async function checkWorkshopModUpdates(
  workshopIds: string[]
): Promise<Record<string, WorkshopUpdateInfo>> {
  const cleanIds = Array.from(
    new Set(workshopIds.map((id) => id.trim()).filter((id) => /^\d{5,12}$/.test(id)))
  );
  const results: Record<string, WorkshopUpdateInfo> = {};
  if (cleanIds.length === 0) return results;

  const BATCH_SIZE = 100;
  for (let i = 0; i < cleanIds.length; i += BATCH_SIZE) {
    const batch = cleanIds.slice(i, i + BATCH_SIZE);
    try {
      const form = new URLSearchParams();
      form.set('itemcount', String(batch.length));
      batch.forEach((id, idx) => {
        form.set(`publishedfileids[${idx}]`, id);
      });

      const res = await fetch(
        'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!res.ok) continue;

      const json = (await res.json()) as {
        response?: {
          publishedfiledetails?: Array<{
            publishedfileid?: string;
            result?: number;
            title?: string;
            file_size?: string | number;
            time_updated?: number;
          }>;
        };
      };

      for (const item of json.response?.publishedfiledetails ?? []) {
        if (item.result !== 1 || !item.publishedfileid) continue;
        results[item.publishedfileid] = {
          timeUpdated: Number(item.time_updated || 0),
          fileSizeBytes: Number(item.file_size || 0),
          title: item.title || '',
        };
      }
    } catch {
      // ignore transient Steam API errors for this batch
    }
  }

  return results;
}
