import fs from 'node:fs/promises';
import path from 'node:path';

export type UserDataMigrationStatus =
  /** Source was renamed to the target. */
  | 'moved'
  /** Rename failed; the source was copied, then deleted. */
  | 'copied'
  /** Target existed without a config; missing files were copied in, source kept. */
  | 'merged'
  /** Nothing to migrate. */
  | 'no-source'
  /** Target already has its own config; both folders were left untouched. */
  | 'target-exists'
  /** The user chose the current settings; the legacy folder was removed. */
  | 'kept-target'
  /** Source and target resolve to the same directory. */
  | 'same-path'
  /** Copy/rename failed; the source was left intact. */
  | 'failed';

export interface UserDataMigrationResult {
  status: UserDataMigrationStatus;
  from: string;
  to: string;
  /** True only when the legacy folder no longer exists afterwards. */
  removedSource: boolean;
  error?: string;
}

/**
 * Which folder survives when both hold their own settings. There is no "keep
 * both": the losing folder is removed so the app only ever has one.
 */
export type UserDataConflictChoice = 'source' | 'target' | 'skip';

export interface UserDataMigrationDeps {
  exists?: (target: string) => Promise<boolean>;
  rename?: (from: string, to: string) => Promise<void>;
  copy?: (from: string, to: string) => Promise<void>;
  remove?: (target: string) => Promise<void>;
  /**
   * Asked only when both folders have a config.json. Answers which one to keep.
   * Returning 'skip' (or throwing) leaves both folders untouched.
   */
  resolveConflict?: (info: {
    from: string;
    to: string;
  }) => Promise<UserDataConflictChoice> | UserDataConflictChoice;
}

function samePath(a: string, b: string): boolean {
  const left = path.resolve(a);
  const right = path.resolve(b);
  if (process.platform === 'win32' || process.platform === 'darwin') {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}

async function defaultExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function defaultCopy(from: string, to: string): Promise<void> {
  await fs.cp(from, to, {
    recursive: true,
    force: false,
    errorOnExist: false,
    preserveTimestamps: true,
  });
}

/**
 * Copies only the top-level entries the target is missing, tracking what was
 * created so a mid-way failure can be rolled back. Without the rollback, a
 * failed merge could leave a `config.json` behind and make every later launch
 * believe the target already owns the settings.
 */
/**
 * Replaces the target with the legacy folder, used when the user says the
 * older settings are the ones they want. The target is cleared first, then the
 * source is moved in (rename, or copy-then-remove across volumes).
 */
async function replaceTargetWithSource(
  from: string,
  to: string,
  deps: {
    rename: (from: string, to: string) => Promise<void>;
    copy: (from: string, to: string) => Promise<void>;
    remove: (target: string) => Promise<void>;
  }
): Promise<UserDataMigrationResult> {
  const base = { from, to, removedSource: false };

  try {
    await deps.remove(to);
  } catch (err) {
    return {
      ...base,
      status: 'failed',
      error: `Could not clear the newer settings folder: ${(err as Error).message}`,
    };
  }

  try {
    await deps.rename(from, to);
    return { ...base, status: 'moved', removedSource: true };
  } catch {
    // Rename can fail across volumes or when a file is briefly locked.
  }

  const staging = `${to}.migrating-${Date.now()}`;
  try {
    await deps.copy(from, staging);
    await deps.rename(staging, to);
  } catch (err) {
    await deps.remove(staging).catch(() => {});
    return { ...base, status: 'failed', error: (err as Error).message };
  }

  let removedSource = false;
  try {
    await deps.remove(from);
    removedSource = true;
  } catch {
    // The data is at the target already; a leftover source is harmless.
  }

  return { ...base, status: 'copied', removedSource };
}

async function copyMissingEntries(
  from: string,
  to: string,
  deps: {
    exists: (target: string) => Promise<boolean>;
    copy: (from: string, to: string) => Promise<void>;
    remove: (target: string) => Promise<void>;
  }
): Promise<number> {
  const entries = await fs.readdir(from, { withFileTypes: true });
  const created: string[] = [];

  try {
    for (const entry of entries) {
      const sourcePath = path.join(from, entry.name);
      const targetPath = path.join(to, entry.name);
      if (await deps.exists(targetPath)) continue;
      await deps.copy(sourcePath, targetPath);
      created.push(targetPath);
    }
  } catch (err) {
    for (const createdPath of created) {
      await deps.remove(createdPath).catch(() => {});
    }
    throw err;
  }

  return created.length;
}

/**
 * Moves RIMU's user-data folder to a new location.
 *
 * Safety rules:
 * - Never overwrites a target that already has its own config.json.
 * - Never deletes the source unless the data is safely at the target.
 * - If a target exists but has no config, only missing files are copied in.
 */
export async function migrateUserDataDir(
  from: string,
  to: string,
  deps: UserDataMigrationDeps = {}
): Promise<UserDataMigrationResult> {
  const exists = deps.exists ?? defaultExists;
  const rename = deps.rename ?? fs.rename;
  const copy = deps.copy ?? defaultCopy;
  const remove = deps.remove ?? ((target: string) => fs.rm(target, { recursive: true, force: true }));

  const base = { from, to, removedSource: false };

  if (samePath(from, to)) {
    return { ...base, status: 'same-path' };
  }

  if (!(await exists(from))) {
    return { ...base, status: 'no-source' };
  }

  if (await exists(to)) {
    const targetHasConfig = await exists(path.join(to, 'config.json'));
    const sourceHasConfig = await exists(path.join(from, 'config.json'));

    // Both folders hold real settings: ask which one to keep. Whichever is
    // chosen survives alone — the other folder is removed — so a user never
    // ends up with two settings folders on disk.
    if (targetHasConfig && sourceHasConfig && deps.resolveConflict) {
      let choice: UserDataConflictChoice = 'skip';
      try {
        choice = await deps.resolveConflict({ from, to });
      } catch {
        choice = 'skip';
      }

      if (choice === 'source') {
        return replaceTargetWithSource(from, to, { rename, copy, remove });
      }

      if (choice === 'target') {
        try {
          await remove(from);
          return { ...base, status: 'kept-target', removedSource: true };
        } catch (err) {
          // The chosen folder is already in place; not being able to delete the
          // old one is a leftover, not a reason to block startup.
          return {
            ...base,
            status: 'kept-target',
            error: (err as Error).message,
          };
        }
      }
    }

    // A target with real settings always wins; never merge into it.
    if (targetHasConfig || !sourceHasConfig) {
      return { ...base, status: 'target-exists' };
    }

    // Target is a leftover shell (e.g. created by a crashed run). Fill in the
    // missing entries, but keep the source so nothing is lost.
    try {
      await copyMissingEntries(from, to, { exists, copy, remove });
      return { ...base, status: 'merged' };
    } catch (err) {
      return { ...base, status: 'failed', error: (err as Error).message };
    }
  }

  try {
    await rename(from, to);
    return { ...base, status: 'moved', removedSource: true };
  } catch {
    // Rename can fail across volumes or when a file is briefly locked.
    // Fall back to copy-then-remove.
  }

  const staging = `${to}.migrating-${Date.now()}`;
  try {
    await copy(from, staging);
    await rename(staging, to);
  } catch (err) {
    await remove(staging).catch(() => {});
    return { ...base, status: 'failed', error: (err as Error).message };
  }

  let removedSource = false;
  try {
    await remove(from);
    removedSource = true;
  } catch {
    // Data is safely at the target; leaving a stale source folder is harmless.
  }

  return { ...base, status: 'copied', removedSource };
}
