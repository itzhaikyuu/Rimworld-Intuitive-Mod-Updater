import type {
  WorkshopDependencyResolution,
  WorkshopItemDetails,
} from '../src/types/mods';

const STEAM_FILE_DETAILS_API =
  'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/';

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
    /steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/?\?(?:[^#]*&)?id=(\d+)/i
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
