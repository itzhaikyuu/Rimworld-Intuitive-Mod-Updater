import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  session,
  shell,
} from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ConfigUpdatePatch } from '../src/types/mods';
import {
  checkAppUpdate,
  downloadAndInstallAppUpdate,
} from './appUpdater';
import { ARCHIVE_EXTENSIONS } from './archiveFormats';
import {
  detectGameInstall,
  ensureDir,
  getConfigFilePath,
  getUserDataDir,
  readConfig,
  resolveRimWorldExePath,
  resolveRimWorldModsFolder,
  sanitizePublicConfig,
  writeConfig,
} from './config';
import {
  checkEscpUpdates,
  checkFcpUpdates,
  getEscpHistory,
  getEscpRepos,
  getFcpHistory,
  getFcpRepos,
  runEscpGitAction,
  runFcpGitAction,
} from './fcp';
import {
  createInstance,
  deleteInstance,
  listInstances,
  loadInstancesFromFolder,
  repairInstanceConfigPaths,
  repairLegacyNamePaths,
  resolveEffectivePaths,
  saveInstancesToFolder,
  setActiveInstance,
  updateInstance,
} from './instances';
import { listModBackups, pruneOldBackups, restoreModBackup } from './modBackups';
import { clearStorageArea, measureStorageAreas } from './storageUsage';
import type { WorkshopItemStatus } from './steamPageScripts';
import { compareSaveToActive, normalizePackageId, parseSaveModsFromFile } from './saveMods';
import { checkLoadOrderFromDisk } from './loadOrderCheck';
import {
  bundledReplacementRules,
  findReplacementSuggestions,
} from './useThisInstead';
import {
  buildTranslationCoverage,
  scanModLanguageFolders,
} from './translationFinder';
import { isRimWorldRunning } from './gameProcess';
import {
  buildLinuxLaunchSpec,
  nativeRuntimeExeError,
  normalizeLinuxRuntime,
} from './linuxRuntime';
import { getSteamLibraryFolders } from './steamPaths';
import { quarantineConfigFiles } from './orphanConfigs';
import { replaceActiveModsInXml } from './loadOrder';
import {
  backfillInstanceConfigAndScenarios,
  collectPackageIdsFromModsFolder,
  importAndSyncFromRimSort,
  migrateSingleInstallToInstance,
  provisionInstance,
  syncInstanceToRimPy,
  syncInstanceToRimSort,
  type MigrateSingleInstallInput,
  type ProvisionInstanceInput,
} from './instanceProvisioner';
import { checkSteamStatus } from './steamStatus';
import {
  cancelWorkshopDownload,
  prewarmSteamCmd,
  releaseSteamCmdProcess,
} from './steamcmd';
import {
  backupInstance,
  cloneInstance,
  getInstanceBackupsDir,
  listInstanceBackups,
  restoreInstanceBackup,
} from './instanceBackup';
import { readGameLog } from './logs';
import { copyModsToInstance, listInstanceMods } from './instanceMods';
import type { TransferProgress } from './transferProgress';
import { detectGamePackages, findRimWorldGameFolder } from './dlc';
import {
  mirrorModsConfig,
  moveModInModsConfig,
  pruneModsConfigToAvailable,
  type LoadOrderMove,
} from './modsConfigXml';
import { searchModsText } from './modTextSearch';
import {
  readTexturePreview,
  scanTextureConflicts,
} from './textureConflicts';
import {
  clearLastScan,
  gameCachePaths,
  optimizeTextures,
  readLastScan,
  rollbackTextures,
  scanTextures,
  writeLastScan,
  type MaxSize,
} from './textureOptimizer';
import {
  applyModMeta,
  readModMeta,
  writeModMeta,
} from './modMeta';
import {
  normalizeOrderIds,
  readSavedLoadOrders,
  upsertSavedLoadOrder,
  writeSavedLoadOrders,
} from './loadOrders';
import { writePathsReference } from './pathsDoc';
import { detectRimPy } from './rimpy';
import { isAppUrl } from './appUrl';
import { enableDownloadedWorkshopMods } from './downloadedMods';
import { isManagedPath } from './managedPaths';
import { normalizePathForCompare } from './pathGuard';
import {
  installGithubMod,
  listGithubMods,
  lookupGithubRepo,
  updateGithubMod,
} from './gitMods';
import {
  installLocalModArchive,
  installLocalModFolder,
} from './localMods';
import { startMemoryWatch } from './memoryWatch';
import {
  cleanStagingFolders,
  openDiagnosticPath,
  runDiagnostics,
} from './diagnostics';
import { modFolderSizes } from './folderSizes';
import { closeRimSort, detectRimSort, launchRimSort, watchRimSortSettings } from './rimsort';
import {
  readLoadOrderHistory,
  recordLoadOrderHistory,
} from './loadOrderHistory';
import {
  browseDirectory,
  deleteModFolder,
  getDefaultRimWorldModsConfigPath,
  isConfinedChild,
  readActiveModList,
  readActiveModPackageIds,
  readModAboutXml,
  resolveModsConfigPath,
  scanModsFolder,
  setModActive,
  sortModsLoadOrder,
  checkLoadOrderSorted,
} from './mods';
import {
  detectExistingSteamCmd,
  downloadWorkshopModWithSteamCmd,
  runSteamCmdAutoSetup,
} from './steamcmd';
import {
  closeBrowserTab,
  createOrNavigateBrowserTab,
  goBackBrowserTab,
  goForwardBrowserTab,
  initBrowserTabs,
  reloadBrowserTab,
  setActiveBrowserTab,
  setBrowserPageScale,
  setBrowserPaneBounds,
  setEnabledDlcProvider,
  setWorkshopItemStatusProvider,
  stopBrowserTab,
} from './browserTabs';
import {
  NORMAL_TAB_PACING_MS,
  steamLoadGate,
  THROTTLED_TAB_PACING_MS,
} from './steamLoadGate';
import {
  migrateUserDataDir,
  type UserDataMigrationResult,
} from './userDataMigration';
import {
  MAX_PROMPT_ATTEMPTS,
  clearPromptState,
  readPromptAttempts,
  recordPromptAttempt,
} from './migrationPromptState';
import { migrateLegacyNameFolders } from './legacyNames';
import { repairWindowsImportedPaths } from './windowsImport';
import { listUnusedGameMods, removeUnusedGameMods } from './unusedMods';
import {
  deleteSorterInstances,
  detectSorterImport,
  importSorterSetup,
} from './sorterImport';
import {
  exportInstanceModpack,
  copyHeldBackMods,
  installModpack,
  pickModpackFile,
  saveMergedModpack,
} from './modpackFiles';
import { fetchModpackLink, fetchPackInfo, shareModpackLink } from './modpackShare';
import { readPackExtra, savePackExtra } from './packExtras';
import { submitModpackToRegistry } from './registrySubmit';
import { resolveCollabMods } from './collabMods';
import { fetchRegistry } from './registry';
import { issueVotes, voteRegistryPack } from './registryVotes';
import {
  removeSubmission,
  submissionOf,
  updateSubmission,
} from './registryManage';
import { normalizeRepoSlug } from './registryUrls';
import { isReadOnlyChannel, isSandboxMode, sandboxRefusal } from './sandbox';
import { loadRimSortSortConfig } from './rimsortSortConfig';
import { isAllowedLaunchArg } from '../src/utils/launchOptions';
import { syncModsToGameFolder } from './modsSync';
import {
  checkWorkshopModUpdates,
  fetchWorkshopItemDetails,
  planWorkshopCollection,
  resolveWorkshopDependencyTree,
} from './workshop';

let mainWindow: BrowserWindow | null = null;

/** Result of the one-time settings/scenario backfill, read by the renderer. */
let scenariosRestoredInfo: { instances: number; files: number } = {
  instances: 0,
  files: 0,
};

/** Result of the old-name folder migration, read by the renderer on startup. */
let legacyMigrationInfo: {
  migratedFolders: number;
  repairedPaths: number;
  repairedInstanceConfigs: number;
  importedWindowsPaths: number;
} = {
  migratedFolders: 0,
  repairedPaths: 0,
  repairedInstanceConfigs: 0,
  importedWindowsPaths: 0,
};

// RIMU's user-data folder moved from "rimworld-mod-updater" to "RIMU".
// Electron derives the folder from package.json, which differs between dev and
// packaged builds, so pin both the name and the path explicitly.
const APP_DATA_DIR = app.getPath('appData');
const LEGACY_USER_DATA_DIR = path.join(APP_DATA_DIR, 'rimworld-mod-updater');
// Read-only demo mode runs against a throwaway folder, so it starts exactly
// like a first launch and cannot touch the real settings.
const sandboxMode = isSandboxMode(process.env, app.isPackaged);
const SANDBOX_USER_DATA_DIR = sandboxMode
  ? path.join(app.getPath('temp'), `rimu-sandbox-${Date.now()}`)
  : '';
if (sandboxMode) {
  fs.mkdirSync(SANDBOX_USER_DATA_DIR, { recursive: true });
  console.log(
    `[sandbox] Read-only demo: settings and instances live in ${SANDBOX_USER_DATA_DIR}. Nothing real is written.`
  );
}

// Test run: settings, instances and the SteamCMD staging cache live in a
// throwaway folder, so a click-through cannot change the real setup. Unlike the
// sandbox, writes are allowed, because downloads and deletions have to work.
// Dev only; `npm run dev:test` sets the folder and seeds its settings.
const TEST_USER_DATA_DIR =
  !app.isPackaged && typeof process.env.RIMU_TEST_USER_DATA === 'string'
    ? process.env.RIMU_TEST_USER_DATA.trim()
    : '';
const testMode = TEST_USER_DATA_DIR !== '';
if (testMode) {
  fs.mkdirSync(TEST_USER_DATA_DIR, { recursive: true });
  console.log(`[test] Test run: settings and instances live in ${TEST_USER_DATA_DIR}.`);
}

const USER_DATA_DIR = sandboxMode
  ? SANDBOX_USER_DATA_DIR
  : testMode
    ? TEST_USER_DATA_DIR
    : path.join(APP_DATA_DIR, 'RIMU');
// Outside both settings folders, so moving either one cannot lose the count.
const migrationPromptStatePath = path.join(APP_DATA_DIR, 'rimu-migration-prompt.json');

app.setName('RIMU');
app.setPath('userData', USER_DATA_DIR);

if (sandboxMode) {
  // Refuse every channel that writes, using an allowlist of read-only ones so a
  // future feature cannot quietly slip a write through the demo.
  type InvokeListener = (
    event: Electron.IpcMainInvokeEvent,
    ...args: unknown[]
  ) => unknown;
  const originalHandle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = ((channel: string, listener: InvokeListener) =>
    originalHandle(channel, async (event, ...args) => {
      if (channel === 'config:save') {
        // The window shows the change; the disk does not see it.
        const patch = (args[0] ?? {}) as Record<string, unknown>;
        const current = await readConfig();
        return {
          ...sanitizePublicConfig({ ...current, ...patch } as never),
          autoResolvedFromExe: '',
          createdModsDir: false,
        };
      }
      if (isReadOnlyChannel(channel)) return listener(event, ...args);
      console.warn(`[sandbox] refused ${channel}`);
      return sandboxRefusal(channel);
    })) as typeof ipcMain.handle;
}

// Temporary visual check of the settings-folder prompt:
//   RIMU_MOCK_SETTINGS_CONFLICT=1 npm run dev
// Shows the in-app question with the real paths, but neither button touches a
// folder, no launch is counted, and nothing restarts.
const settingsConflictMock =
  !app.isPackaged && process.env.RIMU_MOCK_SETTINGS_CONFLICT === '1';

// Both folders holding their own settings is settled in the app window, so the
// question looks like the rest of RIMU instead of a separate OS dialog. The
// sandbox starts on an empty folder, so there is nothing to reconcile.
const userDataConflict =
  !sandboxMode &&
  !testMode &&
  (settingsConflictMock ||
    (fs.existsSync(path.join(LEGACY_USER_DATA_DIR, 'config.json')) &&
      fs.existsSync(path.join(USER_DATA_DIR, 'config.json'))));
const userDataConflictAttempts =
  userDataConflict && !settingsConflictMock
    ? readPromptAttempts(migrationPromptStatePath)
    : 0;
// After two unanswered launches, stop asking and leave both folders in place.
const userDataConflictPending =
  userDataConflict && (settingsConflictMock || userDataConflictAttempts < MAX_PROMPT_ATTEMPTS);

if (settingsConflictMock) {
  console.log(
    '[userData] MOCK settings-folder prompt active (dev only): nothing will be moved or deleted.'
  );
} else if (userDataConflictPending) {
  // This launch counts as unanswered until a folder is actually picked.
  recordPromptAttempt(migrationPromptStatePath, userDataConflictAttempts);
} else if (userDataConflict) {
  console.warn(
    `[userData] Not asking which settings folder to keep: the question went unanswered ${userDataConflictAttempts} times. Using ${USER_DATA_DIR} and leaving ${LEGACY_USER_DATA_DIR} in place.`
  );
}

// Kick off the move immediately (before app.ready) so Chromium cannot create
// the new folder first and turn the move into a merge. Awaited in whenReady
// before config is read. The two-config case is left alone here on purpose: it
// is resolved through the in-app prompt below.
// In the sandbox the target is a fresh temp folder, so running the move would
// pull the real legacy folder into it.
const userDataMigration = (sandboxMode || testMode
  ? Promise.resolve({
      status: 'no-source' as const,
      from: LEGACY_USER_DATA_DIR,
      to: USER_DATA_DIR,
      removedSource: false,
    })
  : migrateUserDataDir(LEGACY_USER_DATA_DIR, USER_DATA_DIR)
).catch(
  (err: unknown): UserDataMigrationResult => ({
    status: 'failed',
    from: LEGACY_USER_DATA_DIR,
    to: USER_DATA_DIR,
    removedSource: false,
    error: (err as Error).message,
  })
);

function reportUserDataMigration(result: UserDataMigrationResult): void {
  switch (result.status) {
    case 'moved':
    case 'copied':
      console.log(`[userData] Migrated settings to ${result.to}`);
      break;
    case 'merged':
      console.log(
        `[userData] Copied missing settings into ${result.to}; kept legacy folder at ${result.from}`
      );
      break;
    case 'target-exists':
      console.warn(
        `[userData] Both folders exist; using ${result.to} and leaving ${result.from} untouched.`
      );
      break;
    case 'kept-target':
      console.log(
        result.removedSource
          ? `[userData] Kept current settings in ${result.to}; removed the older folder ${result.from}`
          : `[userData] Kept current settings in ${result.to}; the older folder ${result.from} could not be removed (${result.error ?? 'unknown error'})`
      );
      break;
    case 'failed':
      console.warn(
        `[userData] Could not migrate ${result.from} (${result.error ?? 'unknown error'}). Using ${LEGACY_USER_DATA_DIR} for this session.`
      );
      break;
    default:
      break;
  }
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../build/icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

/**
 * Reads the saved theme before the page loads so the window's very first frame
 * is already in the user's theme. The config file is tiny, and any failure just
 * means this start falls back to the default theme.
 */
function readStartupTheme(): string | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(getConfigFilePath(), 'utf-8')
    ) as { theme?: unknown };
    return typeof parsed.theme === 'string' &&
      /^[a-z0-9-]+$/.test(parsed.theme)
      ? parsed.theme
      : null;
  } catch {
    return null;
  }
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    // Matches the dark canvas, so resizing or an early paint never flashes a
    // grey window behind the near-black UI.
    backgroundColor: '#040506',
    // Shown once the first frame is painted, so the window never appears with
    // the default background before the user's theme is applied.
    show: false,
    title: 'RimWorld Mod Updater',
    icon: resolveAppIconPath(),
    autoHideMenuBar: true,
    // On Windows the window buttons are drawn over the app's own top bar, so
    // the strip above the UI carries the theme's color instead of the system's
    // grey. The renderer recolors it whenever the theme changes. RIMU ships
    // Windows builds; the macOS branch keeps its native bar.
    ...(process.platform === 'darwin'
      ? {}
      : {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: '#040506',
            symbolColor: '#e6edf3',
            // Shorter than the strip the renderer draws (44px) with room to
            // spare: this painted area sits on top of the page, so anything of
            // the strip inside it is hidden, including its bottom border.
            height: 34,
          },
        }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // Steam pages are WebContentsViews owned below, not <webview> elements,
      // so the renderer cannot create a guest page of its own.
      webviewTag: false,
      sandbox: false,
    },
  });

  win.setMenuBarVisibility(false);

  win.once('ready-to-show', () => {
    win.show();
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  const startupTheme = readStartupTheme();
  if (devServerUrl) {
    const url = new URL(devServerUrl);
    if (startupTheme) url.searchParams.set('theme', startupTheme);
    win.loadURL(url.toString());
  } else {
    win.loadFile(
      path.join(__dirname, '../dist/index.html'),
      startupTheme ? { query: { theme: startupTheme } } : undefined
    );
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // The app frame itself never navigates: an in-page link must not replace the
  // UI with a remote document, which would keep the preload bridge attached to
  // someone else's page. External links open in the real browser instead.
  const distDir = path.resolve(path.join(__dirname, '../dist'));
  win.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url, { devServerUrl, distDir })) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
  });

  // Steam pages have no preload and no Node, and no reason to ask for the
  // camera, microphone, location or notifications, so every permission request
  // is refused.
  session
    .fromPartition('persist:steam-workshop')
    .setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });

  // Steam pages are Chromium views owned here, so a resize, maximize or
  // unmaximize places the page on the pane's rectangle directly.
  initBrowserTabs(win);

  // Resolving the load order reads the config, the instance list and
  // ModsConfig.xml, and a tab asks for it on every page, so the answer is kept
  // for a few seconds. It changes only when the user edits DLC in the app, and
  // a stale answer lasts no longer than this.
  const ENABLED_DLC_CACHE_MS = 10_000;
  let enabledDlcCache: { at: number; ids: readonly string[] } | null = null;

  // A Workshop item's DLC bar is marked from this: the DLC the game's Data
  // folder holds *and* the active ModsConfig.xml enables. A DLC that is here
  // but switched off cannot satisfy a mod, so it must not read as present.
  setEnabledDlcProvider(async () => {
    if (
      enabledDlcCache &&
      Date.now() - enabledDlcCache.at < ENABLED_DLC_CACHE_MS
    ) {
      return enabledDlcCache.ids;
    }
    const cfg = await readConfig();
    const gameFolder = findRimWorldGameFolder(
      cfg.rimWorldExePath,
      cfg.modsFolderPath
    );
    const packages = await detectGamePackages(gameFolder);
    const installed = packages
      .filter((pkg) => !pkg.isCore)
      .map((pkg) => pkg.packageId.trim().toLowerCase());
    // Nothing is created here: reading where the load order lives must not
    // provision or touch the instance's Mods folder.
    const effective = await resolveEffectivePaths(cfg, { createDirs: false });
    const { found, activePackageIds } = await readActiveModPackageIds(
      effective.modsConfigPath
    );
    // With no ModsConfig.xml there is no load order to follow, and a DLC that
    // is on disk is the most useful answer left.
    const ids = found
      ? installed.filter((id) => activePackageIds.has(id))
      : installed;
    enabledDlcCache = { at: Date.now(), ids };
    return ids;
  });

  // A Workshop item page says whether its item is already installed and whether
  // Steam has a newer copy than the one on disk. The answer is per item and
  // changes slowly, so it is cached; both facts come from the same reads the
  // rest of the app uses.
  const PAGE_STATUS_CACHE_MS = 60_000;
  const pageStatusCache = new Map<
    string,
    { at: number; value: WorkshopItemStatus | null }
  >();

  setWorkshopItemStatusProvider(async (workshopId) => {
    const cached = pageStatusCache.get(workshopId);
    if (cached && Date.now() - cached.at < PAGE_STATUS_CACHE_MS) {
      return cached.value;
    }

    let value: WorkshopItemStatus | null = null;
    try {
      const cfg = await readConfig();
      const effective = await resolveEffectivePaths(cfg, { createDirs: false });
      const mods = await scanModsFolder(
        effective.modsFolderPath,
        effective.modsConfigPath
      );
      const installed = mods.find(
        (mod) => (mod.workshopId ?? '').trim() === workshopId
      );
      if (!installed) {
        value = { installed: false, updateAvailable: false };
      } else {
        let updateAvailable = false;
        const updates = await checkWorkshopModUpdates([workshopId]).catch(
          () => null
        );
        const steamMs = (updates?.[workshopId]?.timeUpdated ?? 0) * 1000;
        if (steamMs > 0) {
          const aboutPath = path.join(
            effective.modsFolderPath,
            installed.folder,
            'About',
            'About.xml'
          );
          const stat = await fs.promises.stat(aboutPath).catch(() => null);
          // A minute of slack: copying a mod in rewrites the file's time.
          updateAvailable = stat ? steamMs > stat.mtimeMs + 60_000 : false;
        }
        value = { installed: true, updateAvailable };
      }
    } catch {
      // A page with no answer simply gets no mark.
      value = null;
    }

    pageStatusCache.set(workshopId, { at: Date.now(), value });
    return value;
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  return win;
}

/**
 * The closest folder that exists on disk, walking up from a path.
 *
 * A file dialog needs a folder that exists, and an instance's SaveData/Config
 * folder may not be created yet, so the picker starts at the nearest parent
 * instead of jumping to an unrelated folder.
 */
function nearestExistingDir(target: string): string {
  let current = target ? path.resolve(target) : '';
  while (current) {
    try {
      if (fs.statSync(current).isDirectory()) return current;
    } catch {
      // Missing path: try the parent.
    }
    const parent = path.dirname(current);
    if (parent === current) return '';
    current = parent;
  }
  return '';
}

/**
 * RimWorld writes its version to Version.txt next to the executable. Returns
 * the raw first line (e.g. "1.7.2610 rev1") or an empty string when the file
 * cannot be read, so the UI can hide compatibility hints instead of guessing.
 */
function readInstalledGameVersion(params: {
  modsFolderPath?: string;
  rimWorldExePath?: string;
}): string {
  const candidates: string[] = [];
  const exe = params.rimWorldExePath?.trim();
  if (exe) candidates.push(path.dirname(exe));
  if (params.modsFolderPath?.trim()) {
    candidates.push(path.dirname(path.resolve(params.modsFolderPath)));
  }
  for (const dir of candidates) {
    try {
      const raw = fs.readFileSync(path.join(dir, 'Version.txt'), 'utf-8');
      const first = raw.split(/\r?\n/)[0]?.trim() ?? '';
      if (first) return first;
    } catch {
      // Not a game folder; try the next candidate.
    }
  }
  return '';
}

function registerIpcHandlers(): void {
  /**
   * Registers an IPC handler only the app's own window may call.
   *
   * Every channel is reachable from the renderer, and a renderer bug is the most
   * likely way an unexpected path or argument reaches one of them. Comparing the
   * sender against the single window RIMU creates keeps any other web contents
   * out and records the refusal in the log instead of failing deeper inside a
   * handler.
   */
  type InvokeListener = Parameters<typeof ipcMain.handle>[1];
  const registerRawHandler = ipcMain.handle.bind(ipcMain);
  const ipcHandle = (channel: string, listener: InvokeListener): void => {
    registerRawHandler(channel, (event, ...args) => {
      if (
        mainWindow &&
        !mainWindow.isDestroyed() &&
        event.sender !== mainWindow.webContents
      ) {
        console.warn(`[ipc] refused "${channel}" from an unrecognized sender`);
        throw new Error(`Refused "${channel}" from an unrecognized sender.`);
      }
      return listener(event, ...args);
    });
  };

  /**
   * Snapshot of the active list after a write. Cheap to call after anything
   * that touches ModsConfig.xml: identical lists are dropped by the store.
   */
  const recordActiveOrder = async (
    effective: Awaited<ReturnType<typeof resolveEffectivePaths>>
  ): Promise<void> => {
    try {
      const ids = await readActiveModList(effective.modsConfigPath);
      await recordLoadOrderHistory(
        getUserDataDir(),
        effective.activeInstance?.id ?? '',
        ids
      );
    } catch {
      // History is a convenience; never let it fail a real change.
    }
  };

  /**
   * Paths the user just chose in a native dialog, for this session.
   *
   * A dialog is the one place a path outside RIMU's folders is legitimate: a mod
   * archive in Downloads, a backup on another drive. Remembering the answer
   * lets the install handlers accept it without asking the user again, while a
   * path that never went through a picker is still confirmed before use.
   */
  const pickedPaths = new Set<string>();
  const rememberPick = <T>(value: T): T => {
    if (typeof value === 'string' && value.trim()) {
      pickedPaths.add(normalizePathForCompare(value));
    }
    return value;
  };
  const isRememberedPick = (value: unknown): boolean =>
    typeof value === 'string' && pickedPaths.has(normalizePathForCompare(value));

  /**
   * The source path a local install should read from.
   *
   * A picker answer is trusted, and so is anything inside a folder RIMU owns
   * (staging, temp, an instance's Mods folder). Any other path is not refused
   * outright: the user is asked to confirm it in a native dialog first, which
   * also covers paths typed or dropped in rather than browsed to. That keeps a
   * bug in the window from silently reading an arbitrary file, without tying
   * installs to whichever picker answer this session happens to remember.
   */
  const confirmInstallSource = async (
    rawPath: unknown,
    kind: 'archive' | 'folder' | 'modpack'
  ): Promise<string | null> => {
    const candidate = typeof rawPath === 'string' ? rawPath.trim() : '';
    if (!candidate) return null;
    if (isRememberedPick(candidate)) return candidate;

    const insideManaged = await isManagedPath(candidate, {
      includeTemp: true,
    }).catch(() => false);
    if (insideManaged) return candidate;

    const options: Electron.OpenDialogOptions = {
      title:
        kind === 'folder'
          ? 'Choose the mod folder'
          : kind === 'archive'
            ? 'Choose the mod archive'
            : 'Choose the modpack file',
      defaultPath: fs.existsSync(candidate)
        ? candidate
        : path.dirname(candidate),
      properties: kind === 'folder' ? ['openDirectory'] : ['openFile'],
      filters:
        kind === 'archive'
          ? [{ name: 'Mod archives', extensions: ARCHIVE_EXTENSIONS }]
          : undefined,
    };
    const owner =
      mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return rememberPick(result.filePaths[0]);
  };

  ipcHandle('config:get', async () => {
    const cfg = await readConfig();
    return sanitizePublicConfig(cfg);
  });

  ipcHandle('config:save', async (_event, patch: ConfigUpdatePatch) => {
    const current = await readConfig();
    let nextModsPath = current.modsFolderPath;
    let autoResolvedFromExe = false;
    let createdModsDir = false;

    if (typeof patch.modsFolderPath === 'string' && patch.modsFolderPath.trim()) {
      const resolved = await resolveRimWorldModsFolder(patch.modsFolderPath);
      nextModsPath = resolved.resolvedPath;
      autoResolvedFromExe = resolved.autoResolvedFromExe;
      createdModsDir = resolved.createdModsDir;
    }

    let nextInstancesFolder = current.instancesFolder;
    if (
      typeof patch.instancesFolder === 'string' &&
      patch.instancesFolder.trim()
    ) {
      nextInstancesFolder = path.resolve(patch.instancesFolder.trim());
      await ensureDir(nextInstancesFolder);
      if (
        nextInstancesFolder !== current.instancesFolder &&
        !fs.existsSync(path.join(nextInstancesFolder, 'instances.json'))
      ) {
        const prevInstances = await loadInstancesFromFolder(
          current.instancesFolder
        );
        if (prevInstances.length > 0) {
          await saveInstancesToFolder(nextInstancesFolder, prevInstances);
        }
      }
    }

    const updated = {
      modsFolderPath: nextModsPath,
      modsConfigPath:
        typeof patch.modsConfigPath === 'string'
          ? patch.modsConfigPath.trim()
          : current.modsConfigPath,
      rimWorldExePath:
        typeof patch.rimWorldExePath === 'string'
          ? patch.rimWorldExePath.trim()
          : current.rimWorldExePath,
      steamCmdPath:
        typeof patch.steamCmdPath === 'string' && patch.steamCmdPath.trim()
          ? patch.steamCmdPath.trim()
          : current.steamCmdPath,
      theme: patch.theme ?? current.theme,
      githubToken:
        patch.clearGithubToken === true
          ? ''
          : typeof patch.githubToken === 'string' && patch.githubToken.trim()
            ? patch.githubToken.trim()
            : current.githubToken,
      backupUpdatedMods:
        typeof patch.backupUpdatedMods === 'boolean'
          ? patch.backupUpdatedMods
          : current.backupUpdatedMods,
      autoDownloadDependencies:
        typeof patch.autoDownloadDependencies === 'boolean'
          ? patch.autoDownloadDependencies
          : current.autoDownloadDependencies,
      autoUpdateMods:
        typeof patch.autoUpdateMods === 'boolean'
          ? patch.autoUpdateMods
          : current.autoUpdateMods,
      modUpdateCheckMinutes:
        typeof patch.modUpdateCheckMinutes === 'number' &&
        [0, 10, 30, 60].includes(patch.modUpdateCheckMinutes)
          ? patch.modUpdateCheckMinutes
          : current.modUpdateCheckMinutes,
      instanceMode:
        typeof patch.instanceMode === 'boolean'
          ? patch.instanceMode
          : current.instanceMode,
      activeInstanceId:
        typeof patch.activeInstanceId === 'string'
          ? patch.activeInstanceId.trim()
          : current.activeInstanceId,
      instancesFolder: nextInstancesFolder,
      instanceBackend:
        patch.instanceBackend === 'rimsort' ||
        patch.instanceBackend === 'rimpy' ||
        patch.instanceBackend === 'standalone' ||
        patch.instanceBackend === 'auto'
          ? patch.instanceBackend
          : current.instanceBackend,
      syncRimPyConfig:
        typeof patch.syncRimPyConfig === 'boolean'
          ? patch.syncRimPyConfig
          : current.syncRimPyConfig ?? false,
      autoProvisionInstances:
        typeof patch.autoProvisionInstances === 'boolean'
          ? patch.autoProvisionInstances
          : current.autoProvisionInstances,
      hasCompletedSetup:
        typeof patch.hasCompletedSetup === 'boolean'
          ? patch.hasCompletedSetup
          : current.hasCompletedSetup,
      showCollabProjects:
        typeof patch.showCollabProjects === 'boolean'
          ? patch.showCollabProjects
          : current.showCollabProjects,
      sorterImportPromptSeen:
        typeof patch.sorterImportPromptSeen === 'boolean'
          ? patch.sorterImportPromptSeen
          : (current.sorterImportPromptSeen ?? false),
      // Stored in the form the reader expects, so a pasted repository URL works.
      sharedPacksRepo:
        typeof patch.sharedPacksRepo === 'string'
          ? (normalizeRepoSlug(patch.sharedPacksRepo) ?? '')
          : (current.sharedPacksRepo ?? ''),
      language:
        typeof patch.language === 'string' &&
        ['en', 'zh', 'ru', 'es', 'de', 'ja'].includes(patch.language)
          ? patch.language
          : current.language,
      modVersionLocks:
        patch.modVersionLocks && typeof patch.modVersionLocks === 'object'
          ? Object.fromEntries(
              Object.entries(patch.modVersionLocks)
                .map(([key, value]) => [
                  key.trim().toLowerCase(),
                  typeof value === 'string' ? value.trim() : '',
                ])
                .filter(([key, value]) => Boolean(key) && Boolean(value))
            )
          : (current.modVersionLocks ?? {}),
      hideOlderVersionWarnings:
        typeof patch.hideOlderVersionWarnings === 'boolean'
          ? patch.hideOlderVersionWarnings
          : (current.hideOlderVersionWarnings ?? false),
      hideLogErrorBanner:
        typeof patch.hideLogErrorBanner === 'boolean'
          ? patch.hideLogErrorBanner
          : (current.hideLogErrorBanner ?? false),
      backupRetention:
        typeof patch.backupRetention === 'number' &&
        [0, 2, 3, 5].includes(patch.backupRetention)
          ? patch.backupRetention
          : (current.backupRetention ?? 0),
      // A settings save has to keep the download flag: it is not in the form,
      // so leaving it out here would switch it off on every save.
      steamCmdFastMode: current.steamCmdFastMode === true,
      // Linux runtime (Proton/Wine): kept when a save does not touch it.
      linuxRuntime:
        patch.linuxRuntime === 'native' ||
        patch.linuxRuntime === 'proton' ||
        patch.linuxRuntime === 'wine'
          ? patch.linuxRuntime
          : normalizeLinuxRuntime(current.linuxRuntime),
      linuxProtonPrefix:
        typeof patch.linuxProtonPrefix === 'string'
          ? patch.linuxProtonPrefix.trim()
          : (current.linuxProtonPrefix ?? ''),
      linuxWinePrefix:
        typeof patch.linuxWinePrefix === 'string'
          ? patch.linuxWinePrefix.trim()
          : (current.linuxWinePrefix ?? ''),
      linuxRuntimeCommand:
        typeof patch.linuxRuntimeCommand === 'string'
          ? patch.linuxRuntimeCommand.trim()
          : (current.linuxRuntimeCommand ?? ''),
    };

    await writeConfig(updated);
    return {
      ...sanitizePublicConfig(updated),
      autoResolvedFromExe,
      createdModsDir,
    };
  });

  ipcHandle(
    'dialog:selectDirectory',
    async (_event, requestedDefaultPath?: string) => {
      const cfg = await readConfig();
      const requested =
        typeof requestedDefaultPath === 'string'
          ? requestedDefaultPath.trim()
          : '';
      const fallback = fs.existsSync(cfg.modsFolderPath)
        ? cfg.modsFolderPath
        : undefined;
      // Prefer the caller's folder (e.g. the instances directory) so the
      // dialog does not unexpectedly open in the global Mods folder.
      const defaultPath = requested || fallback;
      const result = await dialog.showOpenDialog(mainWindow!, {
        title: 'Select Folder',
        defaultPath,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      return rememberPick(result.filePaths[0]);
    }
  );

  ipcHandle('dialog:selectSteamCmdFile', async () => {
    const cfg = await readConfig();
    const defaultDir =
      cfg.steamCmdPath && fs.existsSync(path.dirname(cfg.steamCmdPath))
        ? path.dirname(cfg.steamCmdPath)
        : undefined;
    const result = await dialog.showOpenDialog(mainWindow!, {
      title:
        process.platform === 'win32'
          ? 'Select steamcmd.exe'
          : 'Select steamcmd.sh',
      defaultPath: defaultDir,
      filters: [
        {
          name: 'SteamCMD',
          extensions:
            process.platform === 'win32' ? ['exe'] : ['sh', 'bin', '*'],
        },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcHandle(
    'dialog:selectModsConfigFile',
    async (_event, requestedPath?: string) => {
    const cfg = await readConfig();
    const requested =
      typeof requestedPath === 'string' ? requestedPath.trim() : '';
    // A path that belongs to an instance decides where the dialog opens, even
    // when the file does not exist yet. Falling back to the game's own config
    // folder made the picker open in LocalLow and hid the instance's SaveData
    // folder, which is the one the user is trying to set.
    const startPoint = requested || resolveModsConfigPath(cfg.modsConfigPath);
    const startDir =
      fs.existsSync(startPoint) && fs.statSync(startPoint).isDirectory()
        ? startPoint
        : nearestExistingDir(path.dirname(startPoint));
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select RimWorld ModsConfig.xml',
      defaultPath: startDir || undefined,
      filters: [
        { name: 'ModsConfig.xml', extensions: ['xml'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
    }
  );

  ipcHandle('dialog:selectRimWorldExe', async () => {
    const cfg = await readConfig();
    const current = resolveRimWorldExePath(cfg.rimWorldExePath);
    const defaultDir =
      current && fs.existsSync(path.dirname(current))
        ? path.dirname(current)
        : undefined;
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select the RimWorld executable',
      defaultPath: defaultDir,
      filters: [
        { name: 'RimWorld Executable', extensions: ['exe'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  /**
   * RimWorld reads ModsConfig.xml from its save-data folder. An instance keeps
   * its own config at <instance>/SaveData/Config, so launching without
   * -savedatafolder would start the game with the global config and the wrong
   * mod list.
   */
  // Watches the active Mods folder so a mod installed by Steam, RimSort or
  // Explorer shows up without the user pressing Refresh. Debounced because a
  // single download fires dozens of events.
  let modsWatcher: fs.FSWatcher | null = null;
  let modsWatchPath = '';
  let modsWatchTimer: NodeJS.Timeout | null = null;

  async function watchModsFolder(): Promise<void> {
    try {
      const effective = await resolveEffectivePaths(undefined, {
        createDirs: false,
      });
      const target = effective.modsFolderPath;
      if (!target || target === modsWatchPath) return;
      modsWatcher?.close();
      modsWatchPath = target;
      modsWatcher = fs.watch(target, { persistent: false }, () => {
        if (modsWatchTimer) clearTimeout(modsWatchTimer);
        modsWatchTimer = setTimeout(() => {
          mainWindow?.webContents.send('mods:folderChanged');
        }, 1200);
      });
      modsWatcher.on('error', () => {
        modsWatcher?.close();
        modsWatcher = null;
        modsWatchPath = '';
      });
    } catch {
      // A missing folder is normal before setup; the next scan retries.
      modsWatcher = null;
      modsWatchPath = '';
    }
  }

  function resolveInstanceSaveDataFolder(
    modsConfigPath: string,
    modsFolderPath: string
  ): string {
    const configDir = modsConfigPath ? path.dirname(modsConfigPath) : '';
    if (configDir && path.basename(configDir).toLowerCase() === 'config') {
      const saveDataDir = path.dirname(configDir);
      if (fs.existsSync(saveDataDir)) return saveDataDir;
    }
    const fallback = path.join(path.dirname(modsFolderPath), 'SaveData');
    return fs.existsSync(fallback) ? fallback : '';
  }

  ipcHandle('game:launch', async (_event, requestedArgs: unknown) => {
    const cfg = await readConfig();
    const exePath = resolveRimWorldExePath(cfg.rimWorldExePath);
    if (!exePath) {
      throw new Error('Set the RimWorld executable path in Settings first.');
    }
    if (!fs.existsSync(exePath)) {
      throw new Error(`RimWorld executable not found at ${exePath}.`);
    }
    const args = Array.isArray(requestedArgs)
      ? requestedArgs.filter((arg): arg is string => typeof arg === 'string')
      : [];
    if (args.length > 12 || !args.every(isAllowedLaunchArg)) {
      throw new Error('Invalid RimWorld launch arguments.');
    }

    const effective = await resolveEffectivePaths(cfg);
    const launchArgs = [...args];
    if (effective.activeInstance) {
      const saveDataDir = resolveInstanceSaveDataFolder(
        effective.activeInstance.modsConfigPath,
        effective.activeInstance.modsFolderPath
      );
      const hasSaveDataArg = launchArgs.some((arg) =>
        arg.toLowerCase().startsWith('-savedatafolder')
      );
      if (saveDataDir && !hasSaveDataArg) {
        launchArgs.push(`-savedatafolder=${saveDataDir}`);
      }
    }

    // RimWorld only loads mods that exist in <game>/Mods, so make sure every
    // mod enabled by the active instance is physically present there. Copies
    // are additive and never overwrite existing folders.
    let modsCopied = 0;
    let modsFailed = 0;
    if (effective.activeInstance) {
      const gameModsFolder = path.join(path.dirname(exePath), 'Mods');
      const sameFolder =
        path.resolve(gameModsFolder) === path.resolve(effective.modsFolderPath);
      if (!sameFolder) {
        try {
          const sync = await syncModsToGameFolder({
            sourceModsFolder: effective.modsFolderPath,
            gameModsFolder,
            onProgress: (event) => {
              mainWindow?.webContents.send('game:mod-sync', event);
            },
          });
          modsCopied = sync.copied;
          modsFailed = sync.failed;
        } catch {
          // A copy failure must not prevent the game from launching.
        }
      }
    }

    // The instance folder is the source of truth: drop load-order entries for
    // mods the user deleted, so a stale entry plus a leftover copy in the game
    // Mods folder cannot keep loading a mod that is no longer in the instance.
    let modsRemoved = 0;
    if (effective.activeInstance) {
      try {
        const available = new Set(
          (await collectPackageIdsFromModsFolder(effective.modsFolderPath)).map(
            (id) => id.trim().toLowerCase()
          )
        );
        for (const pkg of await detectGamePackages(path.dirname(exePath))) {
          available.add(pkg.packageId.trim().toLowerCase());
        }
        if (available.size > 0) {
          const pruned = await pruneModsConfigToAvailable(
            effective.modsConfigPath,
            available
          );
          modsRemoved = pruned.removed.length;
        }
      } catch {
        // Config cleanup is best effort; never block launching.
      }
    }

    // Also write the instance's list into the game's default config folder.
    // Launchers and shortcuts can strip command-line arguments, and then the
    // game would otherwise read a stale global ModsConfig.xml.
    if (effective.activeInstance) {
      try {
        await mirrorModsConfig(
          effective.modsConfigPath,
          getDefaultRimWorldModsConfigPath()
        );
      } catch {
        // Mirroring is best effort; -savedatafolder still points at the instance.
      }
    }

    // A Windows .exe cannot start directly on Linux; say so instead of failing
    // with a bare EACCES.
    const exeRuntimeError = nativeRuntimeExeError(cfg, exePath);
    if (exeRuntimeError) throw new Error(exeRuntimeError);

    // On Linux the Windows game runs through Proton or Wine when selected.
    // The native runtime starts the executable directly, as before.
    const linuxSpec = buildLinuxLaunchSpec({
      cfg,
      exePath,
      launchArgs,
      libraries: getSteamLibraryFolders(process.platform, process.env, os.homedir()),
      home: os.homedir(),
    });
    // A spawn failure arrives as an 'error' event; without a listener it is an
    // uncaught exception and Electron shows its crash dialog. Wait for the
    // start (or the error) and report a readable message instead.
    const spawnGame = (
      command: string,
      spawnArgs: string[],
      env?: NodeJS.ProcessEnv
    ): Promise<ReturnType<typeof spawn>> =>
      new Promise((resolve, reject) => {
        const child = spawn(command, spawnArgs, {
          cwd: path.dirname(exePath),
          detached: true,
          stdio: 'ignore',
          ...(env ? { env } : {}),
        });
        const onError = (err: NodeJS.ErrnoException) => {
          child.removeListener('spawn', onSpawn);
          reject(err);
        };
        const onSpawn = () => {
          child.removeListener('error', onError);
          // Errors after a successful start must never crash the app.
          child.on('error', () => {});
          resolve(child);
        };
        child.once('error', onError);
        child.once('spawn', onSpawn);
      });
    let child: ReturnType<typeof spawn>;
    try {
      child = linuxSpec
        ? await spawnGame(linuxSpec.command, linuxSpec.args, {
            ...process.env,
            ...linuxSpec.env,
          })
        : await spawnGame(exePath, launchArgs);
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      const reason =
        nodeErr.code === 'EACCES'
          ? `Permission denied for ${path.basename(exePath)}. Check the file permissions or the Linux game runtime in Settings.`
          : nodeErr.message;
      throw new Error(reason);
    }
    child.unref();
    return {
      ok: true,
      exePath,
      args: launchArgs,
      modsCopied,
      modsFailed,
      modsRemoved,
    };
  });

  ipcHandle(
    'mods:resolveFolder',
    async (
      _event,
      selectedPath: string,
      options?: { persist?: boolean }
    ) => {
      const resolved = await resolveRimWorldModsFolder(selectedPath);
      const current = await readConfig();
      const updated =
        options?.persist === false
          ? current
          : { ...current, modsFolderPath: resolved.resolvedPath };
      if (options?.persist !== false) {
        await writeConfig(updated);
      }
      return {
        ...resolved,
        config: sanitizePublicConfig(updated),
      };
    }
  );

  // `shell.openPath` runs an executable when the path names one, so a
  // renderer-supplied path is only opened when it is a folder RIMU manages.
  ipcHandle('mods:openFolder', async (_event, target?: string) => {
    const effective = await resolveEffectivePaths();
    const folderPath = target?.trim() || effective.modsFolderPath;
    if (!(await isManagedPath(folderPath)) && !isRememberedPick(folderPath)) {
      return {
        ok: false,
        path: folderPath,
        message: 'That folder is outside the folders RIMU manages.',
      };
    }
    await ensureDir(folderPath).catch(() => {});
    const errText = await shell.openPath(folderPath);
    if (errText) {
      return { ok: false, path: folderPath, message: errText };
    }
    return { ok: true, path: folderPath, message: `Opened ${folderPath}` };
  });

  // Opens one mod's folder inside whichever Mods folder is active, so the
  // name the row shows is all the renderer has to send.
  ipcHandle('mods:openModFolder', async (_event, folderName: unknown) => {
    const effective = await resolveEffectivePaths();
    const target = isConfinedChild(
      effective.modsFolderPath,
      String(folderName ?? '').trim()
    );
    if (!target || !fs.existsSync(target)) {
      return {
        ok: false,
        path: '',
        message: 'That mod folder was not found in the active Mods folder.',
      };
    }
    const errText = await shell.openPath(target);
    if (errText) return { ok: false, path: target, message: errText };
    return { ok: true, path: target, message: `Opened ${target}` };
  });

  // Checked before setup finishes, so a typo in the exe path is caught while
  // the user is still looking at the field instead of on the next launch.
  ipcHandle('app:checkRimWorldExePath', async (_event, target: string) => {
    if (typeof target !== 'string' || !target.trim()) {
      return { ok: false as const, isEmpty: true as const };
    }
    try {
      const stats = await fs.promises.stat(target.trim());
      if (!stats.isFile()) {
        return {
          ok: true as const,
          isFile: false as const,
          exists: true as const,
          message: 'That path is a folder, not RimWorld.exe.',
        };
      }
      return { ok: true as const, isFile: true as const, exists: true as const };
    } catch {
      return {
        ok: true as const,
        isFile: false as const,
        exists: false as const,
        message: 'No file exists at that path.',
      };
    }
  });

  // Used by setup to warn about an empty mods folder instead of silently
  // creating a first instance that would start with nothing in it.
  ipcHandle('app:countModsInFolder', async (_event, dir: string) => {
    if (typeof dir !== 'string' || !dir.trim()) {
      return { ok: false as const, count: 0, error: 'No folder given.' };
    }
    try {
      const entries = await fs.promises.readdir(dir.trim(), {
        withFileTypes: true,
      });
      return {
        ok: true as const,
        count: entries.filter((entry) => entry.isDirectory()).length,
      };
    } catch (err) {
      return {
        ok: false as const,
        count: 0,
        error: (err as Error).message,
      };
    }
  });

  // Measured separately from the scan: walking every mod folder is seconds of
  // disk I/O, so the Updater table renders first and these fill in afterwards.
  ipcHandle('mods:folderSizes', async () => {
    const effective = await resolveEffectivePaths();
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(effective.modsFolderPath, {
        withFileTypes: true,
      });
    } catch {
      return {};
    }
    const folders = entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name);
    return modFolderSizes(effective.modsFolderPath, folders);
  });

  // Finds the game for a user-facing auto-detect action. It spawns `reg`
  // queries, so it runs when the user asks (setup, settings) and never during
  // startup.
  ipcHandle('app:detectGameInstall', () => detectGameInstall());


  ipcHandle('fs:browse', async (_event, dir?: string) => {
    const effective = await resolveEffectivePaths();
    return browseDirectory(effective.modsFolderPath, dir);
  });

  ipcHandle('mods:scan', async () => {
    const effective = await resolveEffectivePaths();
    // Cheap when the path is unchanged: it only re-attaches after a switch.
    void watchModsFolder();
    const cfg = await readConfig();
    const mods = await scanModsFolder(
      effective.modsFolderPath,
      effective.modsConfigPath,
      {
        exePath: cfg.rimWorldExePath,
        fallbackModsFolderPath: cfg.modsFolderPath,
      }
    );
    return {
      modsFolderPath: effective.modsFolderPath,
      gameVersion: readInstalledGameVersion({
        modsFolderPath: effective.modsFolderPath,
        rimWorldExePath: resolveRimWorldExePath(cfg.rimWorldExePath),
      }),
      mods,
    };
  });

  ipcHandle('mods:delete', async (_event, folder: string) => {
    const effective = await resolveEffectivePaths();
    // Read the package id first: deleting the folder would also remove the only
    // record of which load-order entry belongs to it.
    let packageId = '';
    try {
      const about = await readModAboutXml(
        path.join(effective.modsFolderPath, folder),
        folder
      );
      packageId = about?.packageId ?? '';
    } catch {
      packageId = '';
    }
    const removed = await deleteModFolder(effective.modsFolderPath, folder);
    if (packageId) {
      await setModActive(effective.modsConfigPath, packageId, false).catch(
        () => {}
      );
    }
    return { ok: true, removed };
  });

  // Used after a download batch in Game Folder mode: the mods are already on
  // disk, so the only remaining step is switching them on in ModsConfig.xml.
  // Queue items carry their destination Mods folder, never the new folder name,
  // so the Workshop ID is resolved back to whatever folder SteamCMD created.
  ipcHandle(
    'mods:enableDownloaded',
    async (
      _event,
      // Both paths come from the resolved config and the active instance, never
      // from the window: a ModsConfig.xml path is a file RIMU rewrites, so it
      // must be the one the app already decided on.
      input: { workshopIds?: string[] }
    ) => {
      const effective = await resolveEffectivePaths();
      return enableDownloadedWorkshopMods({
        modsFolderPath: effective.modsFolderPath,
        modsConfigPath: effective.modsConfigPath,
        workshopIds: Array.isArray(input?.workshopIds) ? input.workshopIds : [],
      });
    }
  );

  ipcHandle(
    'mods:setEnabled',
    async (_event, input: { packageId: string; enabled: boolean }) => {
      const effective = await resolveEffectivePaths();
      const result = await setModActive(
        effective.modsConfigPath,
        input.packageId,
        input.enabled
      );
      await recordActiveOrder(effective);
      return result;
    }
  );

  // The caption buttons sit on top of the app, so their two colors follow the
  // active theme. Anything that is not a plain hex color is ignored.
  ipcHandle(
    'app:titleBarOverlay',
    async (
      event,
      colors: { color?: string; symbolColor?: string }
    ): Promise<{ ok: boolean }> => {
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window || typeof window.setTitleBarOverlay !== 'function') {
        return { ok: false };
      }
      const hex = (value: unknown, fallback: string) =>
        typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())
          ? value.trim()
          : fallback;
      try {
        window.setTitleBarOverlay({
          color: hex(colors?.color, '#040506'),
          symbolColor: hex(colors?.symbolColor, '#e6edf3'),
          height: 40,
        });
        return { ok: true };
      } catch {
        return { ok: false };
      }
    }
  );

  ipcHandle('mods:sortLoadOrder', async () => {
    const effective = await resolveEffectivePaths();
    const sortConfig = await loadRimSortSortConfig(effective.modsConfigPath);
    const result = await sortModsLoadOrder({
      modsFolderPath: effective.modsFolderPath,
      configuredModsConfigPath: effective.modsConfigPath,
      options: { ...sortConfig.settings, externalRules: sortConfig.rules },
    });
    await recordActiveOrder(effective);
    return result;
  });

  // The same sort without writing: used to show whether the list is out of
  // order before anything is changed.
  ipcHandle('mods:sortState', async () => {
    const effective = await resolveEffectivePaths();
    const sortConfig = await loadRimSortSortConfig(effective.modsConfigPath);
    return checkLoadOrderSorted({
      modsFolderPath: effective.modsFolderPath,
      configuredModsConfigPath: effective.modsConfigPath,
      options: { ...sortConfig.settings, externalRules: sortConfig.rules },
    });
  });

  // Tags and private notes, keyed by packageId so they survive mod updates.
  ipcHandle('modMeta:list', async () => readModMeta(getUserDataDir()));

  ipcHandle(
    'modMeta:set',
    async (_event, input: { packageId?: string; tags?: unknown; note?: unknown }) => {
      const packageId = typeof input?.packageId === 'string' ? input.packageId : '';
      if (!packageId.trim()) throw new Error('A packageId is required.');
      const dir = getUserDataDir();
      const meta = await readModMeta(dir);
      const next = applyModMeta(meta, packageId, {
        tags: input?.tags,
        note: input?.note,
      });
      await writeModMeta(dir, next);
      return next;
    }
  );

  // Saved load orders ("profiles") for the active instance. The ids are the
  // same ones ModsConfig.xml holds, and applying one goes through
  // mods:setLoadOrder, so a snapshot can never write a mod that is gone.
  ipcHandle('loadOrders:list', async () => {
    const effective = await resolveEffectivePaths(undefined, {
      createDirs: false,
    });
    const instanceId = effective.activeInstance?.id ?? '';
    const list = await readSavedLoadOrders(getUserDataDir());
    return list.filter((entry) => entry.instanceId === instanceId);
  });

  ipcHandle(
    'loadOrders:save',
    async (_event, input: { name?: string; ids?: unknown }) => {
      const effective = await resolveEffectivePaths(undefined, {
        createDirs: false,
      });
      const instanceId = effective.activeInstance?.id ?? '';
      const ids = normalizeOrderIds(input?.ids);
      if (ids.length === 0) {
        throw new Error('There is no active load order to save yet.');
      }
      const dir = getUserDataDir();
      const list = await readSavedLoadOrders(dir);
      const name =
        (typeof input?.name === 'string' ? input.name : '').trim().slice(0, 80) ||
        'Untitled order';
      const next = upsertSavedLoadOrder(list, {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        instanceId,
        ids,
        createdAt: new Date().toISOString(),
      });
      await writeSavedLoadOrders(dir, next);
      return next.filter((entry) => entry.instanceId === instanceId);
    }
  );

  ipcHandle('loadOrders:delete', async (_event, id: unknown) => {
    const effective = await resolveEffectivePaths(undefined, {
      createDirs: false,
    });
    const instanceId = effective.activeInstance?.id ?? '';
    const dir = getUserDataDir();
    const list = await readSavedLoadOrders(dir);
    const next = list.filter((entry) => entry.id !== id);
    await writeSavedLoadOrders(dir, next);
    return next.filter((entry) => entry.instanceId === instanceId);
  });

  // Texture paths provided by more than one mod. Read-only: RimWorld loads
  // the last one, so this only tells the user what is overlapping.
  ipcHandle('mods:textureConflicts', async () => {
    const effective = await resolveEffectivePaths();
    return scanTextureConflicts({ modsFolderPath: effective.modsFolderPath });
  });

  // One conflicting texture, as an image the renderer can show next to the
  // other mod's copy so the user can see which one they want. Read-only.
  ipcHandle(
    'mods:texturePreview',
    async (_event, input: { folder?: unknown; path?: unknown }) => {
      const effective = await resolveEffectivePaths();
      return readTexturePreview({
        modsFolderPath: effective.modsFolderPath,
        folder: typeof input?.folder === 'string' ? input.folder : '',
        relativePath: typeof input?.path === 'string' ? input.path : '',
      });
    }
  );

  // Batch optimizer. The renderer picks the scope, so it sends the folders it
  // means; names are validated here rather than trusted.
  const optimizerFolders = (input: unknown): string[] => {
    const list = (input as { folders?: unknown })?.folders;
    if (!Array.isArray(list)) return [];
    return list.filter(
      (item): item is string =>
        typeof item === 'string' &&
        item.length > 0 &&
        item !== '.' &&
        item !== '..' &&
        !/[\\/]/.test(item)
    );
  };
  const optimizerMaxSize = (input: unknown): MaxSize => {
    const value = (input as { maxSize?: unknown })?.maxSize;
    return value === 512 || value === 1024 || value === 2048 ? value : 0;
  };

  ipcHandle(
    'textures:optimizeScan',
    async (
      _event,
      input: {
        folders?: unknown;
        forceReencode?: unknown;
        maxSize?: unknown;
        scope?: unknown;
      }
    ) => {
      const effective = await resolveEffectivePaths();
      const userData = getUserDataDir();
      const maxSize = optimizerMaxSize(input);
      const forceReencode = input?.forceReencode === true;
      const scan = await scanTextures({
        modsFolderPath: effective.modsFolderPath,
        folders: optimizerFolders(input),
        forceReencode,
      });
      // Remember the numbers so the tab opens with them next time instead of
      // asking for another scan.
      await writeLastScan(userData, {
        modsFolderPath: effective.modsFolderPath,
        scope: input?.scope === 'all' ? 'all' : 'active',
        maxSize,
        forceReencode,
        scannedAt: new Date().toISOString(),
        scan,
      }).catch(() => {});
      return scan;
    }
  );

  ipcHandle('textures:optimizeLastScan', async () => {
    const effective = await resolveEffectivePaths();
    const saved = await readLastScan(getUserDataDir());
    // A scan of another Mods folder says nothing about this one.
    return saved && saved.modsFolderPath === effective.modsFolderPath
      ? saved
      : null;
  });

  ipcHandle(
    'textures:optimize',
    async (
      event,
      input: {
        folders?: unknown;
        forceReencode?: unknown;
        maxSize?: unknown;
        backupOriginals?: unknown;
      }
    ) => {
      const effective = await resolveEffectivePaths();
      const userData = getUserDataDir();
      const result = await optimizeTextures({
        modsFolderPath: effective.modsFolderPath,
        folders: optimizerFolders(input),
        forceReencode: input?.forceReencode === true,
        maxSize: optimizerMaxSize(input),
        backupOriginals: input?.backupOriginals === true,
        backupRoot: path.join(userData, 'texture-backups'),
        manifestDir: userData,
        onProgress: (done, total) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('textures:optimizeProgress', { done, total });
          }
        },
      });
      // The files changed under the saved scan, so its numbers no longer hold.
      await clearLastScan(userData);
      return result;
    }
  );

  ipcHandle('textures:optimizeRollback', async () => {
    const userData = getUserDataDir();
    const result = await rollbackTextures({ manifestDir: userData });
    await clearLastScan(userData);
    return result;
  });

  // RimWorld rebuilds these caches on start. Trashing rather than deleting
  // keeps a mistake recoverable from the Recycle Bin.
  ipcHandle('textures:resetCache', async () => {
    const { texture, shader } = gameCachePaths(app.getPath('home'));
    const moved: string[] = [];
    const errors: string[] = [];
    for (const dir of [texture, shader]) {
      try {
        await fsp.access(dir);
        await shell.trashItem(dir);
        moved.push(path.basename(dir));
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'ENOENT') errors.push(`${path.basename(dir)}: ${(err as Error).message}`);
      }
    }
    return { moved, errors };
  });

  // Read-only text search across the installed mods. Every cap lives in the
  // scanner, so a broad term returns promptly and reports a partial result.
  ipcHandle('mods:searchText', async (_event, input: { query?: string }) => {
    const effective = await resolveEffectivePaths();
    return searchModsText({
      modsFolderPath: effective.modsFolderPath,
      query: typeof input?.query === 'string' ? input.query : '',
    });
  });

  // Undo/redo writes a whole order back. Mods that are no longer installed are
  // dropped rather than written into the config, the same rule saves:applyList
  // follows, so an undone order can never resurrect a deleted mod.
  // Automatic history of the active list, newest first, per instance.
  ipcHandle('loadOrders:history', async () => {
    const effective = await resolveEffectivePaths(undefined, {
      createDirs: false,
    });
    return readLoadOrderHistory(
      getUserDataDir(),
      effective.activeInstance?.id ?? ''
    );
  });

  ipcHandle('mods:setLoadOrder', async (_event, rawIds: unknown) => {
    const effective = await resolveEffectivePaths();
    const ids = Array.isArray(rawIds)
      ? rawIds.filter((value): value is string => typeof value === 'string')
      : [];
    if (ids.length === 0) throw new Error('No mods to apply.');
    const installed = new Set(
      await collectPackageIdsFromModsFolder(effective.modsFolderPath)
    );
    const applied: string[] = [];
    for (const raw of ids) {
      const id = normalizePackageId(raw);
      if (!id) continue;
      // Core and the DLC ship with the game, so they are never missing.
      if (installed.has(id) || id.startsWith('ludeon.')) applied.push(id);
    }
    if (applied.length === 0) {
      throw new Error('None of those mods are installed in this instance.');
    }
    const xml = await fs.promises.readFile(effective.modsConfigPath, 'utf-8');
    const next = replaceActiveModsInXml(xml, applied);
    const temp = `${effective.modsConfigPath}.rimu-undo.tmp`;
    await fs.promises.writeFile(temp, next, 'utf-8');
    await fs.promises.rename(temp, effective.modsConfigPath);
    await recordActiveOrder(effective);
    return { path: effective.modsConfigPath, order: applied };
  });

  // Hand-made load order: one slot up or down, or dropped next to another mod.
  // Only the instance's own ModsConfig.xml is written, the same file the
  // enable/disable toggle and the sorter already edit.
  ipcHandle(
    'mods:moveMod',
    async (
      _event,
      input: { packageId?: string; move?: LoadOrderMove }
    ) => {
      const effective = await resolveEffectivePaths();
      const packageId = input?.packageId;
      if (typeof packageId !== 'string' || !packageId.trim()) {
        throw new Error('No mod was chosen.');
      }
      const move = input?.move;
      const valid =
        move === undefined
          ? false
          : 'direction' in move
            ? move.direction === 'up' || move.direction === 'down'
            : ('before' in move && typeof move.before === 'string') ||
              ('after' in move && typeof move.after === 'string');
      if (!move || !valid) throw new Error('Unsupported load-order move.');
      const result = await moveModInModsConfig(
        effective.modsConfigPath,
        packageId,
        move
      );
      await recordActiveOrder(effective);
      return result;
    }
  );

  // Cheap check the renderer polls so changes made in RimSort or RimWorld show
  // up without reloading the whole mods folder.
  ipcHandle('mods:activeModIds', async () => {
    const effective = await resolveEffectivePaths();
    const active = await readActiveModPackageIds(effective.modsConfigPath);
    let signature = '';
    try {
      const st = fs.statSync(active.path);
      signature = `${st.mtimeMs}:${st.size}:${st.ctimeMs}`;
    } catch {
      signature = '';
    }
    // The renderer polls this, so an order changed in RimSort or RimWorld is
    // captured here without adding a watcher. Identical lists are dropped.
    await recordActiveOrder(effective);
    return {
      path: active.path,
      found: active.found,
      ids: [...active.activePackageIds],
      signature,
    };
  });

  ipcHandle('mods:parseAbout', async (_event, folder: string) => {
    const effective = await resolveEffectivePaths();
    const modDir = isConfinedChild(effective.modsFolderPath, folder);
    if (!modDir) {
      throw new Error('Invalid mod folder.');
    }
    const parsed = await readModAboutXml(modDir, folder);
    return {
      name: parsed?.name ?? folder,
      packageId: parsed?.packageId ?? folder,
      dependencies: parsed?.dependencies ?? [],
    };
  });

  ipcHandle('steam:status', async () => {
    const status = await checkSteamStatus();
    // A throttled Steam slows every later page load down for the session.
    steamLoadGate.setMinGapMs(
      status.level === 'issues' ? THROTTLED_TAB_PACING_MS : NORMAL_TAB_PACING_MS
    );
    return status;
  });

  // Steam pages live in the main process, so every navigation and layout
  // change is a command rather than a DOM call.
  ipcHandle(
    'browser:create',
    async (_event, params: { tabId: string; url: string }) =>
      createOrNavigateBrowserTab(params)
  );
  ipcHandle('browser:close', async (_event, tabId: string) => {
    closeBrowserTab(tabId);
  });
  ipcHandle('browser:activate', async (_event, tabId: string) => {
    setActiveBrowserTab(tabId);
  });
  ipcHandle(
    'browser:bounds',
    async (
      _event,
      bounds: { x: number; y: number; width: number; height: number }
    ) => {
      setBrowserPaneBounds(bounds);
    }
  );
  ipcHandle(
    'browser:navigate',
    async (_event, params: { tabId: string; url: string }) =>
      createOrNavigateBrowserTab(params)
  );
  ipcHandle('browser:back', async (_event, tabId: string) =>
    goBackBrowserTab(tabId)
  );
  ipcHandle('browser:forward', async (_event, tabId: string) =>
    goForwardBrowserTab(tabId)
  );
  ipcHandle('browser:reload', async (_event, tabId: string) => {
    reloadBrowserTab(tabId);
  });
  ipcHandle('browser:stop', async (_event, tabId: string) => {
    stopBrowserTab(tabId);
  });
  // The pages are drawn at the size a window gives them times this factor, so
  // the browser's size control reaches the views owned here.
  ipcHandle('browser:pageScale', async (_event, scale: number) =>
    setBrowserPageScale(scale)
  );

  ipcHandle('steamcmd:status', async () => {
    const cfg = await readConfig();
    const detected = await detectExistingSteamCmd(cfg.steamCmdPath);
    return {
      configuredPath: cfg.steamCmdPath,
      found: Boolean(detected.foundPath),
      foundPath: detected.foundPath,
      checkedPaths: detected.checkedPaths,
    };
  });

  // Stops a SteamCMD run that belongs to a queue item the user removed.
  ipcHandle('steamcmd:cancelDownload', (_event, queueItemId: string) => {
    return { ok: cancelWorkshopDownload(String(queueItemId ?? '')) };
  });

  ipcHandle('steamcmd:autoSetup', async (event) => {
    await runSteamCmdAutoSetup((payload) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('steamcmd:setup-event', payload);
      }
    });
  });

  ipcHandle(
    'steamcmd:downloadMod',
    async (
      event,
      params: {
        queueItemId: string;
        workshopId: string;
        targetFolder?: string;
        backupUpdatedMods?: boolean;
      }
    ) => {
      return downloadWorkshopModWithSteamCmd({
        ...params,
        onProgress: (progressEvent) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('steamcmd:download-progress', progressEvent);
          }
        },
      });
    }
  );

  ipcHandle('workshop:fetchDetails', async (_event, workshopId: string) => {
    return fetchWorkshopItemDetails(workshopId);
  });

  // A collection is expanded into its members plus their missing dependencies;
  // SteamCMD cannot download a collection itself. Read-only.
  ipcHandle('workshop:planCollection', async (_event, workshopId: string) =>
    planWorkshopCollection(workshopId)
  );

  ipcHandle(
    'workshop:resolveDependencies',
    async (_event, workshopId: string) => {
      return resolveWorkshopDependencyTree(workshopId);
    }
  );

  ipcHandle(
    'workshop:checkUpdates',
    async (_event, workshopIds: string[]) => {
      return checkWorkshopModUpdates(workshopIds);
    }
  );

  ipcHandle('clipboard:writeText', async (_event, text: string) => {
    clipboard.writeText(text);
  });

  ipcHandle('github:lookupRepo', async (_event, input: string) => {
    return lookupGithubRepo(input);
  });

  ipcHandle('github:installMod', async (event, input: string) => {
    return installGithubMod(input, (gitEvent) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('github:mod-event', gitEvent);
      }
    });
  });

  ipcHandle('github:updateMod', async (event, folder: string) => {
    return updateGithubMod(folder, (gitEvent) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('github:mod-event', gitEvent);
      }
    });
  });

  ipcHandle('github:listMods', async () => {
    return listGithubMods();
  });

  ipcHandle('localMods:pickArchive', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a mod archive',
      properties: ['openFile'],
      filters: [{ name: 'Mod archives', extensions: ARCHIVE_EXTENSIONS }],
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return rememberPick(result.filePaths[0]);
  });

  ipcHandle(
    'localMods:installArchive',
    async (
      event,
      filePath: string,
      options?: { replaceExisting?: boolean }
    ) => {
      const source = await confirmInstallSource(filePath, 'archive');
      if (!source) {
        return {
          ok: false as const,
          error: 'No mod archive was chosen.',
        };
      }
      return installLocalModArchive(
        source,
        (modEvent) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('localMods:mod-event', modEvent);
          }
        },
        options
      );
    }
  );

  ipcHandle(
    'localMods:installFolder',
    async (
      event,
      folderPath: string,
      options?: { replaceExisting?: boolean }
    ) => {
      const source = await confirmInstallSource(folderPath, 'folder');
      if (!source) {
        return {
          ok: false as const,
          error: 'No mod folder was chosen.',
        };
      }
      return installLocalModFolder(
        source,
        (modEvent) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('localMods:mod-event', modEvent);
          }
        },
        options
      );
    }
  );

  // Troubleshooting: read-only checks, plus cleanup of RIMU's own staging.
  ipcHandle('diagnostics:run', async () => {
    return runDiagnostics();
  });

  ipcHandle('diagnostics:cleanStaging', async () => {
    return cleanStagingFolders();
  });

  ipcHandle('diagnostics:openPath', async (_event, target: string) => {
    return openDiagnosticPath(target);
  });

  ipcHandle('fcp:getRepos', async () => {
    return getFcpRepos();
  });

  ipcHandle('fcp:checkUpdates', async (_event, repos?: string[]) => {
    return checkFcpUpdates(repos);
  });

  // One repo's recent commits, fetched only when its changelog is opened.
  ipcHandle('fcp:getHistory', async (_event, repo: string) => {
    return getFcpHistory(String(repo ?? ''));
  });

  ipcHandle(
    'fcp:runGitAction',
    async (
      event,
      payload: {
        action: 'install' | 'update' | 'update-all' | 'migrate';
        repo?: string;
      }
    ) => {
      await runFcpGitAction(payload.action, payload.repo, (gitEvent) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('fcp:git-event', gitEvent);
        }
      });
    }
  );

  ipcHandle('escp:getRepos', async () => {
    return getEscpRepos();
  });

  ipcHandle('escp:checkUpdates', async (_event, repos?: string[]) => {
    return checkEscpUpdates(repos);
  });

  ipcHandle('escp:getHistory', async (_event, repo: string) => {
    return getEscpHistory(String(repo ?? ''));
  });

  ipcHandle(
    'escp:runGitAction',
    async (
      event,
      payload: {
        action: 'install' | 'update' | 'update-all' | 'migrate';
        repo?: string;
      }
    ) => {
      await runEscpGitAction(payload.action, payload.repo, (gitEvent) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('escp:git-event', gitEvent);
        }
      });
    }
  );

  ipcHandle('instances:list', async () => {
    return listInstances();
  });

  // Progress for backups/clones/restores, which can take a while on big mods.
  const reportTransfer = (event: Electron.IpcMainInvokeEvent) => (
    progress: TransferProgress
  ) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('instances:transfer-progress', progress);
    }
  };

  ipcHandle('instances:backup', async (event, id: string) => {
    return backupInstance(id, reportTransfer(event));
  });

  ipcHandle(
    'instances:clone',
    async (event, payload: { id: string; name?: string }) => {
      return cloneInstance(payload.id, payload.name, reportTransfer(event));
    }
  );

  ipcHandle('instances:listMods', async (_event, id?: string) => {
    return listInstanceMods(id);
  });

  ipcHandle(
    'instances:copyMods',
    async (
      event,
      payload: {
        targetInstanceId: string;
        sourceInstanceId?: string;
        folders: string[];
        enableInConfig?: boolean;
      }
    ) => {
      return copyModsToInstance(payload, reportTransfer(event));
    }
  );

  ipcHandle('instances:listBackups', async () => {
    return listInstanceBackups();
  });

  ipcHandle(
    'instances:restoreBackup',
    async (
      event,
      payload?: { archivePath?: string; instanceId?: string }
    ) => {
      await ensureDir(getInstanceBackupsDir());
      let archivePath = payload?.archivePath?.trim() ?? '';
      if (!archivePath) {
        const pick = await dialog.showOpenDialog({
          title: 'Restore an instance from a backup',
          defaultPath: getInstanceBackupsDir(),
          properties: ['openFile'],
          filters: [{ name: 'Instance backup', extensions: ['zip'] }],
        });
        if (pick.canceled || pick.filePaths.length === 0) {
          return { ok: false, canceled: true };
        }
        archivePath = rememberPick(pick.filePaths[0]);
      }
      // Backups live in RIMU's own folder; the other accepted case is a file the
      // user picked a moment ago in the dialog above.
      if (!(await isManagedPath(archivePath)) && !isRememberedPick(archivePath)) {
        return {
          ok: false,
          error: 'That backup is outside the folders RIMU manages.',
        };
      }
      return restoreInstanceBackup(archivePath, reportTransfer(event), {
        instanceId: payload?.instanceId,
      });
    }
  );

  ipcHandle('instances:openBackups', async () => {
    const backupsDir = getInstanceBackupsDir();
    await ensureDir(backupsDir);
    const error = await shell.openPath(backupsDir);
    return {
      ok: !error,
      path: backupsDir,
      error: error || undefined,
    };
  });

  ipcHandle('logs:readGameLog', async () => {
    return readGameLog();
  });

  // ---------------------------------------------------------------------
  // Undoing a mod update: the copies `installModFolder` writes before a mod
  // is replaced are only useful if the app can list and restore them.
  // ---------------------------------------------------------------------
  const modBackupsRoot = () => path.join(getUserDataDir(), 'backups');

  ipcHandle('modBackups:list', async () => listModBackups(modBackupsRoot()));

  // ---------------------------------------------------------------------
  // Disk the app itself holds. Every folder RIMU writes to outside Mods is
  // measured and can be emptied here, so these copies never grow unseen.
  // ---------------------------------------------------------------------
  const storageAreas = () => [
    { key: 'backups', path: modBackupsRoot() },
    { key: 'staging', path: path.join(getUserDataDir(), 'steamcmd-staging') },
    {
      key: 'textureBackups',
      path: path.join(getUserDataDir(), 'texture-backups'),
    },
  ];

  ipcHandle('storage:read', async () => measureStorageAreas(storageAreas()));

  ipcHandle('storage:clear', async (_event, key: unknown) => {
    if (typeof key !== 'string' || !key.trim()) {
      throw new Error('No storage folder was chosen.');
    }
    return clearStorageArea(storageAreas(), key.trim());
  });

  ipcHandle('storage:pruneBackups', async (_event, keep: unknown) => {
    const keepPerMod =
      typeof keep === 'number' && Number.isFinite(keep) ? keep : 0;
    return pruneOldBackups(modBackupsRoot(), keepPerMod);
  });

  ipcHandle('modBackups:restore', async (_event, backupName: unknown) => {
    if (typeof backupName !== 'string' || !backupName.trim()) {
      throw new Error('No backup was chosen.');
    }
    const effective = await resolveEffectivePaths();
    return restoreModBackup({
      backupRoot: modBackupsRoot(),
      backupName: backupName.trim(),
      modsFolderPath: effective.modsFolderPath,
    });
  });

  // ---------------------------------------------------------------------
  // Saves: the mod list a colony was played with lives inside the .rws file,
  // one level above ModsConfig.xml's Config folder.
  // ---------------------------------------------------------------------
  const instanceSavesDir = (modsConfigPath: string) =>
    path.join(path.dirname(path.dirname(modsConfigPath)), 'Saves');

  ipcHandle('saves:list', async () => {
    const effective = await resolveEffectivePaths();
    const savesDir = instanceSavesDir(effective.modsConfigPath);
    let entries: fs.Dirent[] = [];
    try {
      entries = await fs.promises.readdir(savesDir, { withFileTypes: true });
    } catch {
      return { savesDir, saves: [] };
    }
    const saves: Array<{ name: string; modifiedAt: string; sizeBytes: number }> = [];
    for (const entry of entries) {
      if (!entry.isFile() || !/\.rws$/i.test(entry.name)) continue;
      const full = path.join(savesDir, entry.name);
      const stat = await fs.promises.stat(full).catch(() => null);
      if (!stat) continue;
      saves.push({
        name: entry.name,
        modifiedAt: stat.mtime.toISOString(),
        sizeBytes: stat.size,
      });
    }
    saves.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    return { savesDir, saves };
  });

  ipcHandle('saves:compare', async (_event, saveName: unknown) => {
    if (typeof saveName !== 'string' || !saveName.trim()) {
      throw new Error('No save was chosen.');
    }
    const effective = await resolveEffectivePaths();
    const savesDir = instanceSavesDir(effective.modsConfigPath);
    // The name comes from the window, so it has to stay inside Saves/.
    const savePath = isConfinedChild(savesDir, saveName.trim());
    if (!savePath) throw new Error('Invalid save file.');
    const save = await parseSaveModsFromFile(savePath);
    if (!save) {
      throw new Error(
        'That file has no mod list. RimWorld writes one into every colony save, so this is probably not a save file.'
      );
    }
    const [installed, active] = await Promise.all([
      collectPackageIdsFromModsFolder(effective.modsFolderPath),
      readActiveModPackageIds(effective.modsConfigPath),
    ]);
    return {
      save,
      comparison: compareSaveToActive(
        save,
        [...active.activePackageIds],
        new Set(installed)
      ),
    };
  });

  // Rewrites the active list to the save's order. Only mods that are actually
  // installed can be written: a missing packageId in ModsConfig.xml makes the
  // game complain on every launch. The write goes through a temp file so a
  // failure never leaves ModsConfig.xml half written.
  ipcHandle('saves:applyList', async (_event, rawIds: unknown) => {
    const effective = await resolveEffectivePaths();
    const ids = Array.isArray(rawIds)
      ? rawIds.filter((value): value is string => typeof value === 'string')
      : [];
    if (ids.length === 0) throw new Error('No mods to apply.');
    const installed = new Set(
      await collectPackageIdsFromModsFolder(effective.modsFolderPath)
    );
    const applied: string[] = [];
    const skipped: string[] = [];
    for (const raw of ids) {
      const id = normalizePackageId(raw);
      if (!id) continue;
      // Core and the DLC ship with the game rather than this Mods folder, so
      // they are never "missing" and must stay in the written list.
      if (installed.has(id) || id.startsWith('ludeon.')) applied.push(id);
      else skipped.push(id);
    }
    if (applied.length === 0) {
      throw new Error('None of that save\'s mods are installed in this instance.');
    }
    const xml = await fs.promises.readFile(effective.modsConfigPath, 'utf-8');
    const next = replaceActiveModsInXml(xml, applied);
    const temp = `${effective.modsConfigPath}.rimu-tmp`;
    await fs.promises.mkdir(path.dirname(effective.modsConfigPath), {
      recursive: true,
    });
    await fs.promises.writeFile(temp, next, 'utf-8');
    await fs.promises.rename(temp, effective.modsConfigPath);
    await recordActiveOrder(effective);
    return { applied, skipped };
  });

  // ---------------------------------------------------------------------
  // Load-order problems: dependencies that are off or absent, mods that
  // declare each other incompatible, active folders that cannot load.
  // ---------------------------------------------------------------------
  ipcHandle('mods:checkLoadOrder', async () => {
    const effective = await resolveEffectivePaths();
    const cfg = await readConfig();
    const exePath = resolveRimWorldExePath(cfg.rimWorldExePath);
    return checkLoadOrderFromDisk({
      modsFolderPath: effective.modsFolderPath,
      modsConfigPath: effective.modsConfigPath,
      // Core and the DLCs live beside the executable, not in the Mods folder.
      gameFolderPath: exePath ? path.dirname(exePath) : undefined,
      gameLine: readInstalledGameVersion({
        modsFolderPath: effective.modsFolderPath,
        rimWorldExePath: exePath,
      }),
    });
  });

  // "Use This Instead": installed mods that the community replacement list
  // names as replaced. Read-only; the window only shows suggestions and lets
  // the user download a replacement if they choose to.
  ipcHandle('mods:useThisInstead', async () => {
    const effective = await resolveEffectivePaths();
    const cfg = await readConfig();
    const exePath = resolveRimWorldExePath(cfg.rimWorldExePath);
    const mods = await scanModsFolder(
      effective.modsFolderPath,
      effective.modsConfigPath,
      {
        exePath: cfg.rimWorldExePath,
        fallbackModsFolderPath: cfg.modsFolderPath,
      }
    );
    return findReplacementSuggestions({
      mods: mods.map((mod) => ({
        folder: mod.folder,
        name: mod.name,
        packageId: mod.packageId,
        workshopId: mod.workshopId,
        enabled: mod.enabled,
      })),
      rules: bundledReplacementRules(),
      gameLine: readInstalledGameVersion({
        modsFolderPath: effective.modsFolderPath,
        rimWorldExePath: exePath,
      }),
    });
  });

  // Translation finder: which installed mods ship text in the chosen
  // language, read from each mod's own Languages/ folder. Read-only.
  ipcHandle('mods:translations', async (_event, language?: unknown) => {
    const effective = await resolveEffectivePaths();
    const cfg = await readConfig();
    const mods = await scanModsFolder(
      effective.modsFolderPath,
      effective.modsConfigPath,
      {
        exePath: cfg.rimWorldExePath,
        fallbackModsFolderPath: cfg.modsFolderPath,
      }
    );
    const withLanguages = await Promise.all(
      mods
        .filter((mod) => !mod.isDlc && !mod.isCore)
        .map(async (mod) => ({
          folder: mod.folder,
          name: mod.name,
          packageId: mod.packageId,
          enabled: mod.enabled,
          languages: await scanModLanguageFolders(
            path.join(effective.modsFolderPath, mod.folder)
          ),
        }))
    );
    return buildTranslationCoverage(
      withLanguages,
      typeof language === 'string' && language.trim() ? language : 'English'
    );
  });

  // Settings files for mods that are no longer installed. Only the active
  // instance's Config folder is accepted, and files are moved, never deleted.
  ipcHandle(
    'configs:quarantineOrphans',
    async (_event, input: { configDir?: string; files?: unknown }) => {
      const effective = await resolveEffectivePaths();
      const allowedDir = path.resolve(path.dirname(effective.modsConfigPath));
      const requested = input?.configDir ? path.resolve(input.configDir) : allowedDir;
      const sameDir =
        process.platform === 'win32'
          ? requested.toLowerCase() === allowedDir.toLowerCase()
          : requested === allowedDir;
      if (!sameDir) {
        throw new Error('Only the active instance\'s Config folder can be changed.');
      }
      const files = Array.isArray(input?.files)
        ? input.files.filter((value): value is string => typeof value === 'string')
        : [];
      if (files.length === 0) return { moved: [] as string[] };
      const quarantineDir = path.join(
        getUserDataDir(),
        'config-quarantine',
        new Date().toISOString().replace(/[:.]/g, '-')
      );
      return quarantineConfigFiles(allowedDir, files, quarantineDir);
    }
  );

  ipcHandle('instances:scenariosRestored', async () => {
    return scenariosRestoredInfo;
  });

  // Whether the game is open, so auto-update can wait until it closes.
  ipcHandle('app:isGameRunning', async () => ({
    running: await isRimWorldRunning(),
  }));

  ipcHandle('app:legacyMigration', async () => {
    return legacyMigrationInfo;
  });

  ipcHandle('app:sorterImportDetect', async () => detectSorterImport());

  // Space left behind by instance switching: additive copies are never
  // removed automatically, so the user picks what to move aside.
  ipcHandle('instances:listUnusedMods', async () => listUnusedGameMods());
  ipcHandle(
    'instances:removeUnusedMods',
    async (_event, paths: string[]) => {
      if (!Array.isArray(paths) || paths.length === 0) {
        throw new Error('Pick at least one mod folder to move out.');
      }
      return removeUnusedGameMods(paths.map(String));
    }
  );

  ipcHandle('app:sorterImportRun', async (_event, names: string[]) => {
    if (!Array.isArray(names) || names.length === 0) {
      throw new Error('Pick at least one setup to import.');
    }
    return importSorterSetup(names.map(String), (event) => {
      mainWindow?.webContents.send('sorter:importProgress', event);
    });
  });

  // Deletes old RimSort instance folders the user confirmed; the main process
  // re-checks that every path really is a RimSort instance folder.
  ipcHandle('app:sorterDeleteInstances', async (_event, paths: string[]) => {
    if (!Array.isArray(paths) || paths.length === 0) {
      throw new Error('Pick at least one old instance folder to delete.');
    }
    return deleteSorterInstances(paths.map(String));
  });

  // Modpack files: an instance becomes a small JSON document and back again.
  ipcHandle('modpacks:exportInstance', async (_event, instanceId: string) =>
    exportInstanceModpack(String(instanceId))
  );
  ipcHandle('modpacks:pickFile', async () => {
    const picked = await pickModpackFile();
    if (picked?.path) rememberPick(picked.path);
    return picked;
  });
  ipcHandle('modpacks:saveMerged', async (_event, pack: unknown) => {
    const saved = await saveMergedModpack(pack);
    if (saved?.path) rememberPick(saved.path);
    return saved;
  });

  // Sharing a list is an upload of text to a paste host; importing reads it
  // back and hands the same preview a picked file would produce.
  // What the author wrote about this instance's list, asked for when sharing.
  ipcHandle('modpackExtra:read', async (_event, instanceId: string) =>
    readPackExtra(String(instanceId ?? ''))
  );
  ipcHandle(
    'modpackExtra:save',
    async (
      _event,
      instanceId: string,
      extra: { description?: string; thumbnail?: string }
    ) =>
      savePackExtra(String(instanceId ?? ''), {
        description: String(extra?.description ?? ''),
        thumbnail: String(extra?.thumbnail ?? ''),
      })
  );
  ipcHandle(
    'modpacks:shareInstance',
    async (_event, instanceId: string, force = false) =>
      shareModpackLink(String(instanceId ?? ''), { force: Boolean(force) })
  );
  // Which pack mods FCP/ESCP publish on GitHub, so the preview can stop
  // calling them impossible to download.
  ipcHandle(
    'modpacks:collabAvailability',
    async (_event, mods: { name?: string; packageId?: string }[]) => {
      const input = Array.isArray(mods)
        ? mods
            .slice(0, 600)
            .map((mod) => ({
              name: String(mod?.name ?? '').slice(0, 200),
              packageId: String(mod?.packageId ?? '').slice(0, 200),
            }))
            .filter((mod) => mod.packageId)
        : [];
      return resolveCollabMods(input);
    }
  );
  ipcHandle('modpacks:fetchLink', async (_event, url: string) => {
    const preview = await fetchModpackLink(String(url ?? ''));
    if (preview?.path) rememberPick(preview.path);
    return preview;
  });
  // Posting to the shared list uploads the pack as a gist under the user's own
  // account, then opens the submission issue filled in with its address.
  ipcHandle(
    'modpacks:submitToRegistry',
    async (_event, instanceId: string, repo: string) =>
      submitModpackToRegistry(String(instanceId ?? ''), String(repo ?? ''))
  );

  // The GitHub list is read-only: the repository is written by its own
  // workflow, and this app never has a token that could change it.
  // Description and picture for one pack on the shared list, read from the
  // pack's own document when the index has none.
  ipcHandle('registry:packInfo', async (_event, url: string) =>
    fetchPackInfo(String(url ?? ''))
  );
  ipcHandle('registry:list', async () =>
    fetchRegistry((await readConfig()).sharedPacksRepo ?? '')
  );
  // A vote is a GitHub reaction on the pack's submission issue, cast with the
  // user's own token: there is no RIMU server holding votes.
  ipcHandle(
    'registry:vote',
    async (_event, input: { issue?: number; value?: number }) => {
      const cfg = await readConfig();
      const value =
        input?.value === 1 || input?.value === -1 ? input.value : 0;
      return voteRegistryPack({
        repo: cfg.sharedPacksRepo ?? '',
        issue: Number(input?.issue ?? 0),
        value,
      });
    }
  );
  // Counts and this account's own vote, straight from the submission issues.
  // The index only carries counts written by the repository's workflow, which
  // runs twice an hour and goes stale the moment anyone votes.
  ipcHandle('registry:votes', async (_event, issues: number[]) => {
    const cfg = await readConfig();
    return issueVotes({
      repo: cfg.sharedPacksRepo ?? '',
      issues: Array.isArray(issues) ? issues.map((n) => Number(n ?? 0)) : [],
    });
  });

  // What this instance posted, and the two things it can do about it later.
  // An update re-uploads the instance into the same gist and comments on the
  // submission issue; the repository's workflow does the rest.
  ipcHandle('registry:submission', async (_event, instanceId: string) =>
    submissionOf(String(instanceId ?? ''))
  );
  ipcHandle('registry:updateSubmission', async (_event, instanceId: string) =>
    updateSubmission(String(instanceId ?? ''))
  );
  ipcHandle('registry:removeSubmission', async (_event, instanceId: string) =>
    removeSubmission(String(instanceId ?? ''))
  );

  // The installed game's Version.txt, used to warn when a modpack targets
  // another RimWorld version. Reads only.
  ipcHandle('app:gameVersion', async () => {
    const effective = await resolveEffectivePaths();
    const cfg = await readConfig();
    return readInstalledGameVersion({
      modsFolderPath: effective.modsFolderPath,
      rimWorldExePath: cfg.rimWorldExePath,
    });
  });

  const cancelledModpackImports = new Set<string>();
  ipcHandle(
    'modpacks:install',
    async (
      event,
      input: {
        importId?: string;
        filePath?: string;
        importCurrentSetup?: boolean;
        copyFromModsFolder?: string;
      }
    ) => {
      const importId = String(input?.importId ?? '');
      const filePath = String(input?.filePath ?? '');
      if (!importId || !filePath) {
        throw new Error('Pick a modpack file to import.');
      }
      const source = await confirmInstallSource(filePath, 'modpack');
      if (!source) {
        throw new Error('No modpack file was chosen.');
      }
      try {
        return await installModpack({
          importId,
          filePath: source,
          importCurrentSetup: input?.importCurrentSetup === true,
          copyFromModsFolder:
            typeof input?.copyFromModsFolder === 'string'
              ? input.copyFromModsFolder
              : undefined,
          isCancelled: () => cancelledModpackImports.has(importId),
          onProgress: (progress) => {
            if (!event.sender.isDestroyed()) {
              event.sender.send('modpacks:progress', progress);
            }
          },
        });
      } finally {
        cancelledModpackImports.delete(importId);
      }
    }
  );
  // Stops after the mod that is downloading right now, leaving what was
  // already installed in place.
  // The user chose to keep the out-of-date copies the import held back.
  ipcHandle(
    'modpacks:copyHeldBack',
    async (
      _event,
      input: { instanceId?: string; sourceFolder?: string; folders?: string[] }
    ) => {
      const instanceId = String(input?.instanceId ?? '');
      const sourceFolder = String(input?.sourceFolder ?? '');
      const folders = Array.isArray(input?.folders)
        ? input.folders.map(String)
        : [];
      if (!instanceId || !sourceFolder || folders.length === 0) {
        throw new Error('Nothing to copy.');
      }
      // The source is RIMU's own staging folder, never a path from the window.
      if (!(await isManagedPath(sourceFolder, { includeTemp: true }))) {
        throw new Error(
          'That source folder is outside the folders RIMU manages.'
        );
      }
      return copyHeldBackMods({ instanceId, sourceFolder, folders });
    }
  );

  ipcHandle('modpacks:cancel', (_event, importId: string) => {
    const id = String(importId ?? '');
    if (id) cancelledModpackImports.add(id);
    return { ok: true };
  });

  // The two-settings-folders question, answered from inside the app.
  ipcHandle('settings:conflict', async (event) => {
    if (mainWindow && event.sender !== mainWindow.webContents) {
      return { active: false as const };
    }
    if (!userDataConflictPending) return { active: false as const };
    return {
      active: true as const,
      from: LEGACY_USER_DATA_DIR,
      to: USER_DATA_DIR,
      attempts: userDataConflictAttempts,
    };
  });

  ipcHandle(
    'settings:resolveConflict',
    async (event, choice: 'source' | 'target') => {
      if (mainWindow && event.sender !== mainWindow.webContents) {
        return { ok: false as const, error: 'Untrusted sender.' };
      }
      if (!userDataConflictPending) {
        return { ok: false as const, error: 'There is nothing to resolve.' };
      }

      if (settingsConflictMock) {
        console.log(`[userData] Mock: chose ${choice === 'target' ? 'current' : 'older'} settings; nothing changed.`);
        return choice === 'target'
          ? { ok: true as const, restarting: false, kept: 'current' as const }
          : { ok: true as const, restarting: false, kept: 'older' as const };
      }

      // Keep the current folder: the older one is the one that goes.
      if (choice === 'target') {
        try {
          await fs.promises.rm(LEGACY_USER_DATA_DIR, {
            recursive: true,
            force: true,
          });
        } catch (err) {
          return {
            ok: false as const,
            error: `Could not remove ${LEGACY_USER_DATA_DIR}: ${(err as Error).message}`,
          };
        }
        clearPromptState(migrationPromptStatePath);
        console.log(
          `[userData] Kept ${USER_DATA_DIR}; removed the older folder ${LEGACY_USER_DATA_DIR}.`
        );
        return { ok: true as const, restarting: false, kept: 'current' as const };
      }

      // Keep the older folder: it replaces the current one, so the app has to
      // restart onto the settings it is now using.
      const result = await migrateUserDataDir(
        LEGACY_USER_DATA_DIR,
        USER_DATA_DIR,
        { resolveConflict: () => 'source' }
      );
      if (result.status !== 'moved' && result.status !== 'copied') {
        return {
          ok: false as const,
          error: result.error ?? 'Could not move the older settings into place.',
        };
      }

      clearPromptState(migrationPromptStatePath);
      console.log(
        `[userData] Adopted the older settings from ${LEGACY_USER_DATA_DIR}; restarting.`
      );
      setTimeout(() => {
        app.relaunch();
        app.exit(0);
      }, 400);
      return { ok: true as const, restarting: true, kept: 'older' as const };
    }
  );

  ipcHandle(
    'instances:create',
    async (
      _event,
      input: {
        name: string;
        modsFolderPath?: string;
        modsConfigPath?: string;
        description?: string;
        setActive?: boolean;
      }
    ) => {
      return createInstance(input);
    }
  );

  ipcHandle(
    'instances:update',
    async (
      _event,
      input: {
        id: string;
        name?: string;
        modsFolderPath?: string;
        modsConfigPath?: string;
        description?: string;
      }
    ) => {
      return updateInstance(input);
    }
  );

  ipcHandle(
    'instances:delete',
    async (
      _event,
      payload: { id: string; options?: { deleteFolder?: boolean } }
    ) => {
      return deleteInstance(payload.id, payload.options);
    }
  );

  ipcHandle('instances:setActive', async (_event, id: string) => {
    return setActiveInstance(id);
  });

  ipcHandle('rimsort:detect', async () => {
    return detectRimSort();
  });

  ipcHandle('rimsort:close', async () => {
    return closeRimSort();
  });

  ipcHandle(
    'rimsort:launch',
    async (_event, executablePath?: string | null) => {
      return launchRimSort(executablePath);
    }
  );

  ipcHandle(
    'instances:provision',
    async (_event, input: ProvisionInstanceInput) => {
      return provisionInstance(input);
    }
  );

  ipcHandle('instances:syncRimSort', async (_event, id: string) => {
    return syncInstanceToRimSort(id);
  });

  ipcHandle('rimpy:detect', async () => {
    return detectRimPy();
  });

  ipcHandle('instances:syncRimPy', async (_event, id: string) => {
    return syncInstanceToRimPy(id);
  });

  ipcHandle('app:getVersion', async () => app.getVersion());

  ipcHandle('app:checkUpdate', async () => {
    return checkAppUpdate();
  });

  ipcHandle('app:installUpdate', async (_event, downloadUrl: string) => {
    return downloadAndInstallAppUpdate(downloadUrl);
  });

  ipcHandle(
    'instances:migrateSingleInstall',
    async (event, input?: MigrateSingleInstallInput) => {
      return migrateSingleInstallToInstance(input, (ev) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('instances:migrate-progress', ev);
        }
      });
    }
  );
}

app.whenReady().then(async () => {
  // Group the window under RIMU in the Windows taskbar/notifications and use
  // the product name in dialogs. In development the process is still
  // electron.exe, so Task Manager shows that until the app is packaged.
  app.setName('RIMU');
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.rimworld.modupdater');
  }
  const migration = await userDataMigration;
  reportUserDataMigration(migration);
  if (migration.status === 'failed') {
    // Keep using the untouched legacy folder instead of starting from
    // defaults, so the next launch can retry the move.
    app.setPath('userData', LEGACY_USER_DATA_DIR);
    dialog.showErrorBox(
      'RIMU settings were not migrated',
      `RIMU could not move your settings from:\n${migration.from}\n\nYour old folder was left untouched, so RIMU is using it for this session. Close any other running copy of RIMU and restart to try again.`
    );
  }
  await readConfig();

  // Spell checking is unused in the Workshop browser pages and keeps a
  // dictionary + service alive for every page process.
  try {
    session
      .fromPartition('persist:steam-workshop')
      .setSpellCheckerEnabled(false);
  } catch {
    // Older Electron builds; not critical.
  }

  // Earlier builds created `Documents\RimWorld Mod Updater\Instances` and saved
  // paths that still use the old name. Move that folder to `Documents\RIMU` and
  // rewrite config/instances.json so existing users keep their instances.
  let documentsDir = '';
  try {
    documentsDir = app.getPath('documents');
  } catch {
    documentsDir = '';
  }
  const legacyFolders = documentsDir
    ? await migrateLegacyNameFolders([
        {
          legacyRoot: path.join(documentsDir, 'RimWorld Mod Updater'),
          newRoot: path.join(documentsDir, 'RIMU'),
        },
      ]).catch(() => ({ renamed: [], merged: [], skipped: [], failed: [] }))
    : { renamed: [], merged: [], skipped: [], failed: [] };
  // Settings copied from a Windows PC hold `C:\...` paths. Rewrite them to the
  // matching Linux folders before anything reads them.
  const windowsImport = await repairWindowsImportedPaths().catch(() => ({
    importedPaths: 0,
  }));
  const legacyNamePaths = await repairLegacyNamePaths().catch(() => ({
    repairedPaths: 0,
  }));
  // A folder moved by hand, or an instance edited after another, can leave the
  // enabled-mod list of one instance on another instance's mods folder. RIMU
  // then switches mods on in a list the game never reads. Put each instance
  // back on its own SaveData config.
  const instanceConfigRepair = await repairInstanceConfigPaths().catch(() => ({
    repaired: 0,
  }));
  legacyMigrationInfo = {
    migratedFolders: legacyFolders.renamed.length + legacyFolders.merged.length,
    repairedPaths: legacyNamePaths.repairedPaths,
    repairedInstanceConfigs: instanceConfigRepair.repaired,
    importedWindowsPaths: windowsImport.importedPaths,
  };

  await importAndSyncFromRimSort().catch(() => {});

  // Earlier builds created instances without the game's Prefs.xml, KeyPrefs.xml
  // or custom scenarios, so those instances started on default audio settings.
  // Fill in what is missing once; existing files are never overwritten.
  const instanceDataRestored = await backfillInstanceConfigAndScenarios().catch(
    () => ({ instances: 0, configFiles: 0, scenarios: 0 })
  );
  scenariosRestoredInfo = {
    instances: instanceDataRestored.instances,
    files: instanceDataRestored.scenarios,
  };
  if (instanceDataRestored.instances > 0) {
    console.log(
      `[instances] Added settings and scenarios to ${instanceDataRestored.instances} existing instance(s)`
    );
  }

  // A plain-text map of every folder and backup RIMU uses, always on disk.
  await writePathsReference().catch(() => {});

  registerIpcHandlers();
  mainWindow = createMainWindow();

  // Warm SteamCMD once in the background so its self-update is already done
  // when the first download starts. Best effort: no install, no prompt.
  void prewarmSteamCmd().catch(() => {});

  // Watches total system memory (never the user's files) and tells the
  // renderer when RAM is constrained so it can unload background tabs.
  const stopMemoryWatch = startMemoryWatch((event) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:memory-pressure', event);
    }
  });

  const stopWatchingRimSort = watchRimSortSettings(() => {
    void importAndSyncFromRimSort()
      .then((res) => {
        if (res.changed && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('rimsort:settings-synced', {
            instances: res.instances,
            activeInstanceId: res.activeInstanceId,
          });
        }
      })
      .catch(() => {});
  });

  app.on('will-quit', () => {
    stopWatchingRimSort();
    stopMemoryWatch();
    // A warm SteamCMD belongs to this run only; never leave it behind.
    releaseSteamCmdProcess();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
