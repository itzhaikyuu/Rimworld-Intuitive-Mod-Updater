import { app, shell } from 'electron';
import { execFile } from 'node:child_process';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  DiagnosticCheck,
  DiagnosticStatus,
  DiagnosticsReport,
  DiskScannedMod,
} from '../src/types/mods';
import { resolveGitExecutable } from './collabProject';
import {
  detectDefaultRimWorldGameFolder,
  getUserDataDir,
  readConfig,
  resolveRimWorldExePath,
} from './config';
import { resolveEffectivePaths } from './instances';
import { findGameLogPath } from './logs';
import { isManagedPath } from './managedPaths';
import { isConfinedChild, readActiveModPackageIds, scanModsFolder } from './mods';
import { findOrphanConfigs, readConfigFileNames } from './orphanConfigs';

const execFileAsync = promisify(execFile);

/**
 * Read-only health check for the things that actually go wrong for RIMU users:
 * a moved mods folder, a ModsConfig that no longer matches the disk, SteamCMD
 * or Git missing, an instance whose folders were deleted, and leftovers from an
 * interrupted install. Nothing is repaired here; the only delete RIMU offers is
 * its own staging folders.
 */

const STAGING_PREFIXES = ['.rimu-git-', '.rimu-install-'];

function check(
  status: DiagnosticStatus,
  id: string,
  label: string,
  detail: string,
  hint?: string
): DiagnosticCheck {
  return hint ? { id, label, status, detail, hint } : { id, label, status, detail };
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    return (await fsp.stat(target)).isDirectory();
  } catch {
    return false;
  }
}

async function isFile(target: string): Promise<boolean> {
  try {
    return (await fsp.stat(target)).isFile();
  } catch {
    return false;
  }
}

async function isWritable(target: string): Promise<boolean> {
  try {
    await fsp.access(target, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

async function listStagingFolders(modsFolderPath: string): Promise<string[]> {
  try {
    const entries = await fsp.readdir(modsFolderPath, { withFileTypes: true });
    return entries
      .filter(
        (entry) =>
          entry.isDirectory() &&
          STAGING_PREFIXES.some((prefix) => entry.name.startsWith(prefix))
      )
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

async function gitCheck(): Promise<DiagnosticCheck> {
  try {
    const { stdout } = await execFileAsync(resolveGitExecutable(), ['--version'], {
      timeout: 5000,
      windowsHide: true,
      shell: false,
    });
    const version = stdout.trim().replace(/^git version\s*/i, '');
    return check('ok', 'git', 'Git', `git ${version}`);
  } catch {
    return check(
      'warn',
      'git',
      'Git',
      'Git was not found on PATH or in Program Files.',
      'FCP/ESCP updates, the GitHub mod downloader and git-based mods need it. Install Git for Windows from git-scm.com.'
    );
  }
}

export async function runDiagnostics(): Promise<DiagnosticsReport> {
  const cfg = await readConfig();
  const effective = await resolveEffectivePaths(cfg);
  const userData = getUserDataDir();
  const gameFolder = detectDefaultRimWorldGameFolder();
  const gameExe = resolveRimWorldExePath(cfg.rimWorldExePath);
  const playerLog = findGameLogPath();
  const pathsFile = path.join(userData, 'paths.txt');
  const backups = path.join(userData, 'backups');
  const checks: DiagnosticCheck[] = [];

  // 1. RIMU's own data folder.
  const dataWritable = await isWritable(userData);
  checks.push(
    check(
      dataWritable ? 'ok' : 'fail',
      'app-data',
      'RIMU data folder',
      dataWritable ? userData : `${userData} cannot be written to.`,
      dataWritable
        ? undefined
        : 'RIMU cannot save settings, backups or logs there. Check folder permissions or antivirus protection.'
    )
  );

  // 2. Mods folder.
  const modsFolderExists = await isDirectory(effective.modsFolderPath);
  let mods: DiskScannedMod[] = [];
  let scanError = '';
  if (modsFolderExists) {
    try {
      mods = await scanModsFolder(effective.modsFolderPath, effective.modsConfigPath);
    } catch (err) {
      scanError = (err as Error).message;
    }
  }
  checks.push(
    check(
      !modsFolderExists ? 'fail' : scanError ? 'warn' : 'ok',
      'mods-folder',
      'Mods folder',
      !modsFolderExists
        ? `${effective.modsFolderPath} does not exist.`
        : scanError
          ? `Found the folder but could not read every mod: ${scanError}`
          : `${mods.length} mod folder${mods.length === 1 ? '' : 's'} in ${effective.modsFolderPath}`,
      !modsFolderExists
        ? 'Point Settings → Paths at the folder that contains About/About.xml for your mods.'
        : undefined
    )
  );

  // 2b. Folders that RimWorld will silently ignore.
  const brokenMods = mods.filter((mod) => mod.brokenReason);
  checks.push(
    check(
      brokenMods.length === 0 ? 'ok' : 'warn',
      'broken-mods',
      'Broken mod folders',
      brokenMods.length === 0
        ? 'Every mod folder has an About.xml with a packageId.'
        : `${brokenMods.length} folder${brokenMods.length === 1 ? '' : 's'} cannot load: ${brokenMods.map((mod) => mod.folder).join(', ')}`,
      brokenMods.length === 0
        ? undefined
        : 'Re-download the mod or restore it from Backups. A folder without About/About.xml is ignored by the game and flagged by RimSort as a missing packageId.'
    )
  );

  // 3. ModsConfig.xml.
  const active = await readActiveModPackageIds(effective.modsConfigPath);
  checks.push(
    check(
      active.found ? 'ok' : 'warn',
      'mods-config',
      'ModsConfig.xml',
      active.found
        ? `${active.activePackageIds.size} active mods · ${active.path}`
        : `Not found at ${active.path}. RimWorld writes it when the game starts with mods enabled.`,
      active.found
        ? undefined
        : 'Launch RimWorld once so it creates ModsConfig.xml, then re-run this check.'
    )
  );

  // 4. Active mods that are not on disk.
  const diskKeys = new Set<string>();
  for (const mod of mods) {
    diskKeys.add(mod.packageId.trim().toLowerCase());
    diskKeys.add(mod.folder.trim().toLowerCase());
  }
  const missingActive = [...active.activePackageIds].filter((id) => {
    const key = id.trim().toLowerCase();
    // Core and DLC live in the game's Data folder, not the Mods folder.
    if (key.startsWith('ludeon.')) return false;
    return !diskKeys.has(key);
  });
  checks.push(
    check(
      missingActive.length === 0 ? 'ok' : 'warn',
      'active-missing',
      'Active mods missing from disk',
      missingActive.length === 0
        ? 'Every active packageId exists in the mods folder.'
        : `${missingActive.length} active id${missingActive.length === 1 ? '' : 's'} not found: ${missingActive
            .slice(0, 6)
            .join(', ')}${missingActive.length > 6 ? ', …' : ''}`,
      missingActive.length === 0
        ? undefined
        : 'RIMU prunes these on the next launch so the game does not hang on a missing mod. Re-download the mod in Updater if you still want it.'
    )
  );

  // 5. Mods without About.xml, and duplicate packageIds.
  const withoutAbout = mods.filter((mod) =>
    mod.packageId.trim().toLowerCase().startsWith('local.')
  );
  const byPackageId = new Map<string, number>();
  for (const mod of mods) {
    const key = mod.packageId.trim().toLowerCase();
    byPackageId.set(key, (byPackageId.get(key) ?? 0) + 1);
  }
  const duplicates = [...byPackageId.values()].filter((count) => count > 1).length;

  // The count above says how many ids are doubled; the groups say which
  // folders, which is what the user has to look at to pick one.
  const groupsById = new Map<
    string,
    { packageId: string; names: string[]; folders: string[] }
  >();
  for (const mod of mods) {
    const key = mod.packageId.trim().toLowerCase();
    if (!key) continue;
    const group = groupsById.get(key) ?? {
      packageId: mod.packageId,
      names: [],
      folders: [],
    };
    if (mod.name) group.names.push(mod.name);
    group.folders.push(mod.folder);
    groupsById.set(key, group);
  }
  const duplicatePackageIdGroups = [...groupsById.values()].filter(
    (group) => group.folders.length > 1
  );

  // RimWorld leaves a removed mod's settings in Config/. Matching is done
  // against everything on disk so a re-subscribed mod keeps its old settings.
  const configDir = path.dirname(effective.modsConfigPath);
  let orphanConfigs: { configDir: string; files: string[] } = {
    configDir,
    files: [],
  };
  try {
    const configFiles = await readConfigFileNames(configDir);
    orphanConfigs = {
      configDir,
      files: findOrphanConfigs(
        configFiles,
        mods.map((mod) => mod.packageId),
        mods.map((mod) => mod.name)
      ),
    };
  } catch {
    // An unreadable Config folder is not a failed report.
  }
  const metadataStatus: DiagnosticStatus =
    withoutAbout.length === 0 && duplicates === 0
      ? 'ok'
      : duplicates > 0
        ? 'warn'
        : 'warn';
  checks.push(
    check(
      metadataStatus,
      'mod-metadata',
      'Mod manifests',
      [
        withoutAbout.length === 0
          ? 'Every mod has a readable About/About.xml.'
          : `${withoutAbout.length} folder${withoutAbout.length === 1 ? '' : 's'} without About.xml (${withoutAbout
              .slice(0, 4)
              .map((mod) => mod.folder)
              .join(', ')}${withoutAbout.length > 4 ? ', …' : ''})`,
        duplicates === 0
          ? ''
          : `${duplicates} packageId${duplicates === 1 ? '' : 's'} installed twice`,
      ]
        .filter(Boolean)
        .join(' · '),
      withoutAbout.length > 0 || duplicates > 0
        ? 'RimWorld ignores folders without About.xml, and two copies of one packageId can fail to load. Remove one of the copies in Installed Mods.'
        : undefined
    )
  );

  // 6. Interrupted installs.
  const stagingFolders = await listStagingFolders(effective.modsFolderPath);
  checks.push(
    check(
      stagingFolders.length === 0 ? 'ok' : 'warn',
      'staging',
      'Interrupted installs',
      stagingFolders.length === 0
        ? 'No leftover RIMU staging folders.'
        : `${stagingFolders.length} leftover staging folder${stagingFolders.length === 1 ? '' : 's'} from an install that did not finish.`,
      stagingFolders.length === 0
        ? undefined
        : 'Safe to clean: these are hidden folders RIMU created itself, never a mod you installed.'
    )
  );

  // 7. Game install and executable.
  const exeFound = Boolean(gameExe) && (await isFile(gameExe));
  checks.push(
    check(
      exeFound ? 'ok' : 'warn',
      'game-exe',
      'RimWorld executable',
      exeFound
        ? gameExe
        : gameExe
          ? `The saved executable does not exist: ${gameExe}`
          : gameFolder
            ? `No executable was detected in ${gameFolder} (RIMU looks for RimWorld.exe or RimWorldWin64.exe there).`
            : 'RimWorld was not found in any Steam library, and Settings → Paths has no executable saved.',
      exeFound
        ? undefined
        : 'Set the executable in Settings → Paths so Play and instance launches work.'
    )
  );

  // 8. SteamCMD.
  const steamCmdPath = cfg.steamCmdPath?.trim() ?? '';
  const steamCmdFound = Boolean(steamCmdPath) && (await isFile(steamCmdPath));
  checks.push(
    check(
      steamCmdFound ? 'ok' : 'warn',
      'steamcmd',
      'SteamCMD',
      steamCmdFound
        ? steamCmdPath
        : steamCmdPath
          ? `Configured path does not exist: ${steamCmdPath}`
          : 'SteamCMD is not configured.',
      steamCmdFound
        ? undefined
        : 'Downloads from the Workshop browser need it. Settings → Paths can auto-detect and install SteamCMD.'
    )
  );

  // 9. Git.
  checks.push(await gitCheck());

  // 10. Instance folders.
  if (cfg.instanceMode && effective.activeInstance) {
    const instance = effective.activeInstance;
    const modsOk = await isDirectory(instance.modsFolderPath);
    const configOk = await isFile(instance.modsConfigPath);
    checks.push(
      check(
        modsOk && configOk ? 'ok' : 'fail',
        'instance',
        'Active instance',
        `"${instance.name}" · mods ${modsOk ? 'ok' : 'missing'} · ModsConfig ${configOk ? 'ok' : 'missing'}`,
        modsOk && configOk
          ? undefined
          : `Expected folders under ${cfg.instancesFolder}. Restore them, or recreate the instance in the Instances tab.`
      )
    );
  } else {
    checks.push(
      check(
        'ok',
        'instance',
        'Active instance',
        'Single-install mode: RIMU is using the configured Mods folder directly.'
      )
    );
  }

  // 11. Player.log, the first thing to look at after a crash.
  const playerLogExists = await isFile(playerLog);
  let logDetail = 'No Player.log yet.';
  if (playerLogExists) {
    try {
      const stat = await fsp.stat(playerLog);
      logDetail = `${playerLog} · last written ${new Date(stat.mtimeMs).toLocaleString()}`;
    } catch {
      logDetail = playerLog;
    }
  }
  checks.push(
    check(
      playerLogExists ? 'ok' : 'warn',
      'player-log',
      'RimWorld Player.log',
      logDetail,
      playerLogExists
        ? undefined
        : 'Launch RimWorld once; the log is written on every start and is the fastest way to see a broken mod.'
    )
  );

  // 12. The plain-text path reference RIMU writes on every start.
  const pathsDocExists = await isFile(pathsFile);
  checks.push(
    check(
      pathsDocExists ? 'ok' : 'warn',
      'paths-doc',
      'Paths reference',
      pathsDocExists ? pathsFile : 'paths.txt is missing from the RIMU data folder.',
      pathsDocExists
        ? undefined
        : 'Restart RIMU; it rewrites this file on every start so your folders and backups are always documented.'
    )
  );

  const summary = { ok: 0, warn: 0, fail: 0 };
  for (const entry of checks) summary[entry.status] += 1;

  const portable = Boolean(
    process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR
  );

  return {
    generatedAt: new Date().toISOString(),
    summary,
    checks,
    paths: {
      modsFolder: effective.modsFolderPath,
      modsConfig: effective.modsConfigPath,
      gameExe,
      userData,
      backups,
      instancesFolder: cfg.instancesFolder,
      playerLog,
      pathsFile,
    },
    counts: {
      mods: mods.length,
      active: active.activePackageIds.size,
      activeMissingOnDisk: missingActive.length,
      duplicatePackageIds: duplicates,
      withoutAbout: withoutAbout.length,
    },
    env: {
      appVersion: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      installKind: portable ? 'portable' : 'setup',
      electron: process.versions.electron ?? '',
      node: process.versions.node,
    },
    stagingFolders,
    duplicatePackageIdGroups,
    orphanConfigs,
  };
}

/** Removes only RIMU's own abandoned staging folders. */
export async function cleanStagingFolders(): Promise<{
  ok: boolean;
  removed: string[];
  error?: string;
}> {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  const staging = await listStagingFolders(modsFolderPath);
  const removed: string[] = [];

  for (const name of staging) {
    const target = isConfinedChild(modsFolderPath, name);
    if (!target) continue;
    try {
      await fsp.rm(target, { recursive: true, force: true });
      removed.push(name);
    } catch (err) {
      return {
        ok: false,
        removed,
        error: (err as Error).message,
      };
    }
  }

  return { ok: true, removed };
}

/**
 * Opens a path from the report, but only inside the folders RIMU already
 * manages, so a malformed report cannot point the shell somewhere else.
 */
export async function openDiagnosticPath(
  target: string
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = target?.trim();
  if (!trimmed) return { ok: false, error: 'No path given.' };

  const resolved = path.resolve(trimmed);

  // "A folder RIMU manages" is defined once, in managedPaths.ts, so this report
  // cannot drift from the rule every other handler applies.
  if (!(await isManagedPath(resolved))) {
    return { ok: false, error: 'That path is outside the folders RIMU manages.' };
  }

  const error = await shell.openPath(resolved);
  return error ? { ok: false, error } : { ok: true };
}
