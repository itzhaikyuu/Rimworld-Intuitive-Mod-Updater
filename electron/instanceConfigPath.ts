import fs from 'node:fs';
import path from 'node:path';
import type { GameInstance } from '../src/types/mods';
import { isInsideFolder } from './instancesView';
import { replaceActiveModsInXml } from './loadOrder';

/** Where an isolated instance keeps its own ModsConfig.xml. */
export function expectedInstanceConfigPath(modsFolderPath: string): string {
  return path.join(
    path.dirname(path.resolve(modsFolderPath)),
    'SaveData',
    'Config',
    'ModsConfig.xml'
  );
}

/**
 * Decides whether an instance points at the wrong ModsConfig.xml.
 *
 * An isolated instance keeps its mods in `<instances>/<Name>/Mods` and its load
 * order in `<instances>/<Name>/SaveData/Config`. Moving that folder by hand, or
 * editing one instance after another, can leave the two halves in different
 * instances. RIMU then switches mods on in one list while the game reads the
 * other, so the mod shows as installed but never loads.
 *
 * Only the unambiguous cases are repaired: a config that lives in a different
 * RIMU instance, or a saved config that no longer exists. `templateFrom` is
 * only the source of the surrounding XML (version, known expansions): the
 * other instance's enabled-mod list is never carried over.
 */
export function planInstanceConfigRepair(
  instance: Pick<GameInstance, 'modsFolderPath' | 'modsConfigPath'>,
  instancesFolder: string
): { modsConfigPath: string; templateFrom: string | null } | null {
  const modsDir = path.resolve(instance.modsFolderPath || '');
  if (path.basename(modsDir).toLowerCase() !== 'mods') return null;
  if (!isInsideFolder(modsDir, instancesFolder)) return null;

  const current = (instance.modsConfigPath || '').trim();
  // Already inside this instance's own folder: nothing to fix.
  if (current && isInsideFolder(current, path.dirname(modsDir))) return null;

  const expected = expectedInstanceConfigPath(modsDir);
  const inAnotherInstance =
    current !== '' && isInsideFolder(current, instancesFolder);
  if (inAnotherInstance) {
    return {
      modsConfigPath: expected,
      templateFrom: fs.existsSync(current) ? current : null,
    };
  }

  // A saved path that points at a file which is gone: use the one on disk.
  if (current !== '' && !fs.existsSync(current) && fs.existsSync(expected)) {
    return { modsConfigPath: expected, templateFrom: null };
  }

  // No path saved, but the instance already has a config the game would read.
  if (current === '' && fs.existsSync(expected)) {
    return { modsConfigPath: expected, templateFrom: null };
  }

  return null;
}

/**
 * A ModsConfig.xml for one instance, built from a template file and that
 * instance's own enabled list. Returns null when the template is not a
 * ModsConfig.xml, so a damaged file is never written over a good one.
 */
export function buildInstanceConfigXml(
  templateXml: string,
  orderedIds: string[]
): string | null {
  try {
    return replaceActiveModsInXml(templateXml, orderedIds);
  } catch {
    return null;
  }
}
