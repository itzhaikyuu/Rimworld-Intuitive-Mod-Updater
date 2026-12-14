/**
 * Pure helpers for batched Workshop downloads.
 *
 * One SteamCMD run can carry several `+workshop_download_item` commands, which
 * means one anonymous login for the whole batch instead of one per mod. Steam's
 * rate limit is a login-attempt limit, so batching is what keeps a large update
 * queue from being throttled.
 *
 * Kept free of Electron imports so the argument builder and the output parser
 * can be unit tested.
 */

/** RimWorld's Steam app id; Workshop items are looked up under it. */
export const RIMWORLD_APP_ID = '294100';

/**
 * How many Workshop items one SteamCMD run downloads before it logs in again.
 *
 * Small enough that a single bad item costs little, large enough that a queue
 * of updates spends one login on several mods.
 */
export const STEAMCMD_BATCH_SIZE = 5;

export interface WorkshopDownloadArgsOptions {
  /**
   * Ask Steam to re-check every file of the item it fetches.
   *
   * `validate` makes Steam hash the whole item on every download, which is what
   * the staging cache avoids: with the cached files and the recorded manifest
   * still in place Steam only fetches what changed. Off, Steam trusts its own
   * manifest; a verify pass is what re-checks the files.
   */
  validate?: boolean;
}

export function buildWorkshopDownloadArgs(
  stagingDir: string,
  workshopId: string,
  options: WorkshopDownloadArgsOptions = {}
): string[] {
  const args = [
    '+force_install_dir',
    stagingDir,
    '+login',
    'anonymous',
    '+workshop_download_item',
    RIMWORLD_APP_ID,
    workshopId,
  ];
  if (options.validate !== false) args.push('validate');
  args.push('+quit');
  return args;
}

export function buildWorkshopBatchArgs(
  stagingDir: string,
  workshopIds: string[],
  options: WorkshopDownloadArgsOptions = {}
): string[] {
  const args = [
    '+force_install_dir',
    stagingDir,
    '+login',
    'anonymous',
  ];
  for (const id of workshopIds) {
    args.push('+workshop_download_item', RIMWORLD_APP_ID, id);
    if (options.validate !== false) args.push('validate');
  }
  args.push('+quit');
  return args;
}

export interface BatchLineParse {
  /** Workshop ID the line names, when it names one. */
  workshopId: string | null;
  sawSuccess: boolean;
  isError: boolean;
  percent: number | null;
  downloadedBytes: number | null;
  totalBytes: number | null;
}

const ITEM_ID_PATTERN = /item\s+294100\s+(\d{5,12})/i;

/**
 * Reads one SteamCMD output line from a batched run.
 *
 * Steam prints the item it is working on (`Downloading item 294100 1234 ...`,
 * `Success. Downloaded item 294100 1234 ...`), so the caller can attribute the
 * progress that follows to the right queue item.
 */
export function parseBatchOutputLine(line: string): BatchLineParse {
  const lower = line.toLowerCase();
  const itemMatch = line.match(ITEM_ID_PATTERN);

  const percentMatch =
    line.match(/progress:\s*(\d{1,3}(?:\.\d+)?)\s*(?:%|\()/i) ??
    line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
  const parsedPercent = percentMatch ? Number(percentMatch[1]) : NaN;

  const bytesMatch = line.match(/\((\d+)\s*\/\s*(\d+)\)/);
  const downloadedBytes = bytesMatch ? Number(bytesMatch[1]) : NaN;
  const totalBytes = bytesMatch ? Number(bytesMatch[2]) : NaN;

  const sawFailure =
    lower.includes('error! download item') ||
    lower.includes('failed (failure)') ||
    lower.includes('no connection') ||
    lower.includes('failed to download');
  const sawSuccess = lower.includes('success. downloaded item');

  return {
    workshopId: itemMatch ? itemMatch[1] : null,
    sawSuccess,
    isError: sawFailure || (lower.includes('error') && !sawSuccess),
    percent:
      Number.isFinite(parsedPercent) &&
      parsedPercent > 0 &&
      parsedPercent <= 100
        ? parsedPercent
        : null,
    downloadedBytes:
      Number.isFinite(downloadedBytes) && totalBytes >= downloadedBytes
        ? downloadedBytes
        : null,
    totalBytes: Number.isFinite(totalBytes) ? totalBytes : null,
  };
}
