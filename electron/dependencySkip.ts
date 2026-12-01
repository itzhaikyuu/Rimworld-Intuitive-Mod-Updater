import type {
  SteamCmdDownloadProgressEvent,
  SteamCmdDownloadResult,
} from '../src/types/mods';
import { findInstalledWorkshopMod, readModDisplayName } from './aboutXml';

/**
 * Returns the result a dependency download should finish with when the mod is
 * already installed in the target mods folder, or null when it must download.
 *
 * Auto-queued dependencies are only queued because the queue believed they were
 * missing. Re-checking the filesystem here is what stops a mod (e.g. Harmony)
 * from being downloaded again on every download that requires it, even when the
 * renderer's scan was stale. No electron/config access, so it is unit testable.
 */
export async function buildDependencySkipResult(params: {
  queueItemId: string;
  workshopId: string;
  modsFolderPath: string;
  onProgress?: (event: SteamCmdDownloadProgressEvent) => void;
}): Promise<SteamCmdDownloadResult | null> {
  const workshopId = params.workshopId.trim();
  const existing = await findInstalledWorkshopMod(
    params.modsFolderPath,
    workshopId
  );
  if (!existing) return null;

  const modName = await readModDisplayName(
    existing.modDir,
    `Workshop Mod ${workshopId}`
  );

  params.onProgress?.({
    queueItemId: params.queueItemId,
    workshopId,
    progress: 100,
    statusText: 'Already installed',
    logLine: `${modName} (${workshopId}) is already installed in ${params.modsFolderPath}; skipped download.`,
    level: 'info',
  });

  return {
    ok: true,
    workshopId,
    installedPath: existing.modDir,
    modName,
    aboutDependencies: [],
    skipped: true,
  };
}
