/**
 * Pure helpers for SteamCMD Workshop downloads.
 *
 * Kept free of Electron imports so the argument builder can be unit tested.
 */

/** RimWorld's Steam app id; Workshop items are looked up under it. */
export const RIMWORLD_APP_ID = '294100';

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
