import path from 'node:path';
import { app } from 'electron';
import { readConfig, getUserDataDir, resolveRimWorldExePath } from './config';
import { loadBackendInstances, resolveEffectivePaths } from './instances';
import { findGameLogPath } from './logs';
import { isInsideAnyRoot } from './pathGuard';

/**
 * The folders RIMU owns, used to decide what a renderer-supplied path may touch.
 *
 * The renderer is the least trusted part of the app: it renders Workshop pages
 * and mod metadata, and a bug there should never be able to turn `openPath` or a
 * config write into "anywhere on this disk". Anything that opens, writes over or
 * spawns a path from IPC checks it against this list first.
 *
 * The list is derived, never hard-coded: it follows the user's own settings for
 * the Mods folder, the instances folder and the game, so moving any of them
 * keeps the checks correct.
 */
export async function getManagedRoots(
  options: { includeTemp?: boolean } = {}
): Promise<string[]> {
  const roots: string[] = [getUserDataDir()];

  let cfg = null;
  try {
    cfg = await readConfig();
  } catch {
    // Config unreadable: the user-data folder is still RIMU's own.
  }

  try {
    const effective = await resolveEffectivePaths(cfg ?? undefined);
    roots.push(effective.modsFolderPath);
  } catch {
    // No instance resolved; the configured folder is added instead below.
  }

  // Every instance, not just the active one: the Instances tab opens any
  // instance's Mods folder, including instances relocated to another drive
  // and RimSort's own instances, which live outside RIMU's folders.
  if (cfg) {
    try {
      const { instances } = await loadBackendInstances(cfg);
      for (const instance of instances) {
        if (instance.modsFolderPath) roots.push(instance.modsFolderPath);
      }
    } catch {
      // Unreadable instance list: the active and configured folders still apply.
    }
  }

  if (cfg?.modsFolderPath) roots.push(cfg.modsFolderPath);
  if (cfg?.instancesFolder) roots.push(cfg.instancesFolder);

  // The game folder and RimWorld's log folder are read-only neighbours users
  // legitimately open from the app; both are outside RIMU's own tree.
  try {
    const exePath = resolveRimWorldExePath(cfg?.rimWorldExePath);
    if (exePath) roots.push(path.dirname(exePath));
  } catch {
    // No game installed: nothing to add.
  }

  try {
    roots.push(path.dirname(findGameLogPath()));
  } catch {
    // Without a resolvable log path there is no folder to allow.
  }

  if (options.includeTemp) {
    try {
      roots.push(app.getPath('temp'));
    } catch {
      // No temp folder available; the remaining roots still apply.
    }
  }

  return roots.filter((root) => Boolean(root && root.trim()));
}

/** True when the path is RIMU's own folder, inside the game or inside an instance. */
export async function isManagedPath(
  target: string,
  options: { includeTemp?: boolean } = {}
): Promise<boolean> {
  const trimmed = target?.trim();
  if (!trimmed) return false;
  return isInsideAnyRoot(trimmed, await getManagedRoots(options));
}

/** Same check, as a throw, for handlers that answer with a rejected promise. */
export async function assertManagedPath(
  target: unknown,
  label = 'folder'
): Promise<string> {
  const trimmed = typeof target === 'string' ? target.trim() : '';
  if (!trimmed) throw new Error(`No ${label} given.`);
  if (!(await isManagedPath(trimmed))) {
    throw new Error(`That ${label} is outside the folders RIMU manages.`);
  }
  return trimmed;
}
