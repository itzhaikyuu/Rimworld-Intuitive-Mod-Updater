import type { QueueItem } from '../types/mods';

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** "12.4 MB", "1.32 GB" — the units a download is actually judged by. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** SteamCMD's reported size, or the Workshop API's size when it is unknown. */
export function itemTotalBytes(item: QueueItem): number {
  if (item.totalBytes && item.totalBytes > 0) return item.totalBytes;
  return item.sizeMb > 0 ? item.sizeMb * MB : 0;
}

/**
 * Seconds left for one item, from the bytes still to come and the average
 * speed since it started. Null when there is nothing to base it on yet: a
 * queued item, a size Steam has not reported, or the first seconds of a run.
 */
export function estimateRemainingSeconds(
  item: QueueItem,
  now = Date.now()
): number | null {
  const total = itemTotalBytes(item);
  const done = item.downloadedBytes ?? 0;
  if (!item.startedAtMs || total <= 0 || done <= 0 || done >= total) {
    return null;
  }
  const elapsed = (now - item.startedAtMs) / 1000;
  if (elapsed < 2) return null;
  const bytesPerSecond = done / elapsed;
  if (bytesPerSecond <= 0) return null;
  return (total - done) / bytesPerSecond;
}

export interface DownloadSummary {
  /** Mods still to download (downloading + queued). */
  activeCount: number;
  totalBytes: number;
  downloadedBytes: number;
  percent: number;
  /** Active mods Steam has not reported a size for yet. */
  unknownSizeCount: number;
}

/**
 * Totals for the running batch.
 *
 * Only real byte counts are added to `downloadedBytes`, so the bar never jumps
 * ahead of what SteamCMD has actually written; queued mods contribute their
 * size to the total from the start.
 */
export function summarizeDownloads(queue: QueueItem[]): DownloadSummary {
  const active = queue.filter(
    (item) => item.status === 'Downloading' || item.status === 'Queued'
  );

  let totalBytes = 0;
  let downloadedBytes = 0;
  let unknownSizeCount = 0;

  for (const item of active) {
    const total = itemTotalBytes(item);
    if (total === 0) unknownSizeCount += 1;
    totalBytes += total;
    if (item.status !== 'Downloading') continue;
    const done = item.downloadedBytes ?? 0;
    downloadedBytes += total > 0 ? Math.min(done, total) : done;
  }

  return {
    activeCount: active.length,
    totalBytes,
    downloadedBytes,
    percent:
      totalBytes > 0
        ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
        : 0,
    unknownSizeCount,
  };
}
