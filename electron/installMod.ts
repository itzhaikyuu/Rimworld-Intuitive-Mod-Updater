import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { isConfinedChild } from './aboutXml';

/**
 * Installing a prepared mod folder over an existing one.
 *
 * The new copy is written to a dot-prefixed sibling first and the destination
 * is only replaced once that copy is complete and looks like a mod. A failed
 * copy (locked file, antivirus, full disk) therefore leaves the old mod intact
 * instead of a half-written folder with the old one already deleted — which is
 * how a mod ends up with no About.xml and shows up in sorters as "missing
 * packageId".
 */

export interface InstallModParams {
  stagingModDir: string;
  modsFolderPath: string;
  modId: string;
  /** Folder for a backup of the replaced copy; '' disables backups. */
  backupRoot?: string;
}

/**
 * RimWorld ignores a folder without About/About.xml, and sorters report it as a
 * mod with a missing packageId, so a copy like that must never be installed.
 */
async function assertModContent(dir: string): Promise<void> {
  if (fs.existsSync(path.join(dir, 'About', 'About.xml'))) return;
  throw new Error(
    'The downloaded copy has no About/About.xml, so RimWorld would not load it as a mod. Nothing was changed.'
  );
}

export async function installModFolder(
  params: InstallModParams
): Promise<{ destDir: string; backedUpPath?: string }> {
  const { stagingModDir, modsFolderPath, modId, backupRoot } = params;
  const destDir = isConfinedChild(modsFolderPath, modId);
  if (!destDir) {
    throw new Error(`Invalid destination mod ID: ${modId}`);
  }

  await fsp.mkdir(modsFolderPath, { recursive: true });

  // Dot-prefixed, so a crashed run's leftover is never scanned as a mod.
  const stagingTarget = path.join(
    modsFolderPath,
    `.rimu-new-${path.basename(destDir)}`
  );
  await fsp.rm(stagingTarget, { recursive: true, force: true });
  try {
    await fsp.cp(stagingModDir, stagingTarget, { recursive: true });
    await assertModContent(stagingTarget);
  } catch (err) {
    await fsp.rm(stagingTarget, { recursive: true, force: true }).catch(() => {});
    throw err;
  }

  let backedUpPath: string | undefined;
  if (fs.existsSync(destDir)) {
    if (backupRoot) {
      await fsp.mkdir(backupRoot, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      backedUpPath = path.join(backupRoot, `${modId}-${stamp}`);
      await fsp.cp(destDir, backedUpPath, { recursive: true, force: true });
    }
    await fsp.rm(destDir, { recursive: true, force: true });
  }

  try {
    await fsp.rename(stagingTarget, destDir);
  } catch (err) {
    // Put the previous version back rather than leaving the mod missing.
    if (backedUpPath && !fs.existsSync(destDir)) {
      await fsp
        .cp(backedUpPath, destDir, { recursive: true, force: true })
        .catch(() => {});
    }
    await fsp.rm(stagingTarget, { recursive: true, force: true }).catch(() => {});
    throw err;
  }

  return { destDir, backedUpPath };
}
