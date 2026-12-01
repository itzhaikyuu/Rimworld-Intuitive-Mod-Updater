import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { findInstalledWorkshopMod } from './aboutXml';
import { parseAboutXml } from './aboutParse';
import { setActiveModInXml } from './modsConfigXml';

/**
 * Turns a finished download batch into enabled load-order entries.
 *
 * Game Folder mode has no instance to provision: SteamCMD drops the mods into
 * the game's own Mods folder and nothing else happens, so the new mods stay
 * disabled until the user finds them in RimWorld's mod list. This resolves each
 * finished Workshop ID back to the folder it landed in (SteamCMD names the
 * folder after the Workshop ID, but copies installed by Steam use the mod's own
 * name), reads that mod's real package id from its About.xml and switches it on
 * in the game's ModsConfig.xml.
 *
 * Deliberately tolerant: one unreadable mod must not stop the rest, and a
 * missing ModsConfig.xml is reported instead of throwing, because RimWorld only
 * creates that file after the game has been started once.
 */

export interface EnableDownloadedResult {
  /** Package ids now enabled in the load order. */
  enabled: string[];
  /** Workshop ids that could not be enabled, with a short reason each. */
  failed: { workshopId: string; reason: string }[];
  /** True when the list could not be read or written at all. */
  configMissing: boolean;
}

export async function enableDownloadedWorkshopMods(params: {
  modsFolderPath: string;
  modsConfigPath: string;
  workshopIds: string[];
}): Promise<EnableDownloadedResult> {
  const result: EnableDownloadedResult = {
    enabled: [],
    failed: [],
    configMissing: false,
  };

  const modsFolderPath = params.modsFolderPath?.trim() ?? '';
  const modsConfigPath = params.modsConfigPath?.trim() ?? '';
  if (!modsFolderPath || !fs.existsSync(modsFolderPath)) {
    result.failed = (params.workshopIds ?? []).map((workshopId) => ({
      workshopId,
      reason: 'Mods folder not found',
    }));
    return result;
  }

  let xml = '';
  try {
    xml = await fsp.readFile(modsConfigPath, 'utf-8');
  } catch {
    result.configMissing = true;
    result.failed = (params.workshopIds ?? []).map((workshopId) => ({
      workshopId,
      reason: 'ModsConfig.xml not found',
    }));
    return result;
  }

  const seen = new Set<string>();
  for (const rawId of params.workshopIds ?? []) {
    const workshopId = rawId?.trim() ?? '';
    if (!/^\d{5,12}$/.test(workshopId) || seen.has(workshopId)) continue;
    seen.add(workshopId);

    const found = await findInstalledWorkshopMod(modsFolderPath, workshopId);
    if (!found) {
      result.failed.push({ workshopId, reason: 'Mod folder not found' });
      continue;
    }

    let packageId = '';
    try {
      const aboutXml = await fsp.readFile(
        path.join(found.modDir, 'About', 'About.xml'),
        'utf-8'
      );
      const about = parseAboutXml(aboutXml, found.folder);
      // Without a declared package id the parser invents one, and inventing a
      // load-order entry would enable nothing at all in RimWorld.
      packageId = about.declaresPackageId ? about.packageId : '';
    } catch {
      packageId = '';
    }
    if (!packageId) {
      result.failed.push({ workshopId, reason: 'About.xml has no packageId' });
      continue;
    }

    try {
      const next = setActiveModInXml(xml, packageId, true);
      if (next.changed) {
        xml = next.xml;
        const tempPath = `${modsConfigPath}.rimu.tmp`;
        await fsp.writeFile(tempPath, xml, 'utf-8');
        await fsp.rename(tempPath, modsConfigPath);
      }
      result.enabled.push(packageId);
    } catch (err) {
      result.failed.push({
        workshopId,
        reason: (err as Error).message || 'Could not write ModsConfig.xml',
      });
    }
  }

  return result;
}
