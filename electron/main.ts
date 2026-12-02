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
import path from 'node:path';
import type { ConfigUpdatePatch } from '../src/types/mods';
import {
  checkAppUpdate,
  downloadAndInstallAppUpdate,
} from './appUpdater';
import {
  detectGameInstall,
  ensureDir,
  getConfigFilePath,
  readConfig,
  resolveRimWorldExePath,
  resolveRimWorldModsFolder,
  sanitizePublicConfig,
  writeConfig,
} from './config';
import {
  checkEscpUpdates,
  checkFcpUpdates,
  getEscpRepos,
  getFcpRepos,
  runEscpGitAction,
  runFcpGitAction,
} from './fcp';
import {
  createInstance,
  deleteInstance,
  listInstances,
  loadInstancesFromFolder,
  repairLegacyNamePaths,
  resolveEffectivePaths,
  saveInstancesToFolder,
  setActiveInstance,
  updateInstance,
} from './instances';
import {
  backfillMigratedInstanceScenarios,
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
import { cancelWorkshopDownload } from './steamcmd';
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
import { detectGamePackages } from './dlc';
import { mirrorModsConfig, pruneModsConfigToAvailable } from './modsConfigXml';
import { writePathsReference } from './pathsDoc';
import { detectRimPy } from './rimpy';
import { isAppUrl } from './appUrl';
import { enableDownloadedWorkshopMods } from './downloadedMods';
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
  browseDirectory,
  deleteModFolder,
  getDefaultRimWorldModsConfigPath,
  isConfinedChild,
  readActiveModPackageIds,
  readModAboutXml,
  resolveModsConfigPath,
  scanModsFolder,
  setModActive,
  sortModsLoadOrder,
} from './mods';
import {
  detectExistingSteamCmd,
  downloadWorkshopModWithSteamCmd,
  runSteamCmdAutoSetup,
} from './steamcmd';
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
} from './modpackFiles';
import { isReadOnlyChannel, isSandboxMode, sandboxRefusal } from './sandbox';
import { loadRimSortSortConfig } from './rimsortSortConfig';
import { isAllowedLaunchArg } from '../src/utils/launchOptions';
import { syncModsToGameFolder } from './modsSync';
import {
  checkWorkshopModUpdates,
  extractWorkshopIdFromUrl,
  fetchWorkshopItemDetails,
  planWorkshopCollection,
  resolveWorkshopDependencyTree,
} from './workshop';

let mainWindow: BrowserWindow | null = null;

/** Result of the one-time scenario backfill, read by the renderer on startup. */
let scenariosRestoredInfo: { instances: number; files: number } = {
  instances: 0,
  files: 0,
};

/** Result of the old-name folder migration, read by the renderer on startup. */
let legacyMigrationInfo: {
  migratedFolders: number;
  repairedPaths: number;
} = { migratedFolders: 0, repairedPaths: 0 };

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

const USER_DATA_DIR = sandboxMode
  ? SANDBOX_USER_DATA_DIR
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
const userDataMigration = (sandboxMode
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
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false,
    },
  });

  win.setMenuBarVisibility(false);

  // Steam pages run inside a <webview>. A guest must never receive the preload
  // bridge or Node access, whatever the page asks for.
  win.webContents.on(
    'will-attach-webview',
    (_event, webPreferences) => {
      delete (webPreferences as { preload?: string }).preload;
      webPreferences.nodeIntegration = false;
      webPreferences.contextIsolation = true;
      webPreferences.webSecurity = true;
      webPreferences.allowRunningInsecureContent = false;
    }
  );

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

  // The Steam <webview> is a browsable guest. It has no preload and no Node, and
  // it has no reason to ask for the camera, microphone, location or
  // notifications, so every permission request is refused.
  session
    .fromPartition('persist:steam-workshop')
    .setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  return win;
}

function registerWebviewHooks(): void {
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') {
      return;
    }

    // Open target="_blank" Workshop links in a new in-app browser tab instead of external popups
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        const workshopId = extractWorkshopIdFromUrl(url) ?? '';
        mainWindow?.webContents.send('workshop:context-action', {
          workshopId,
          url,
          action: 'open-tab',
        });
      }
      return { action: 'deny' };
    });

    contents.on('context-menu', (_ctxEvent, params) => {
      const linkWorkshopId = params.linkURL
        ? extractWorkshopIdFromUrl(params.linkURL)
        : null;
      const pageWorkshopId = params.pageURL
        ? extractWorkshopIdFromUrl(params.pageURL)
        : null;

      mainWindow?.webContents.send('workshop:context-menu', {
        x: params.x,
        y: params.y,
        linkUrl: params.linkURL || '',
        pageUrl: params.pageURL || '',
        linkWorkshopId,
        pageWorkshopId,
        canGoBack: contents.canGoBack(),
        canGoForward: contents.canGoForward(),
      });
    });
  });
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
  ipcMain.handle('config:get', async () => {
    const cfg = await readConfig();
    return sanitizePublicConfig(cfg);
  });

  ipcMain.handle('config:save', async (_event, patch: ConfigUpdatePatch) => {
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
    };

    await writeConfig(updated);
    return {
      ...sanitizePublicConfig(updated),
      autoResolvedFromExe,
      createdModsDir,
    };
  });

  ipcMain.handle(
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
      return result.filePaths[0];
    }
  );

  ipcMain.handle('dialog:selectSteamCmdFile', async () => {
    const cfg = await readConfig();
    const defaultDir =
      cfg.steamCmdPath && fs.existsSync(path.dirname(cfg.steamCmdPath))
        ? path.dirname(cfg.steamCmdPath)
        : undefined;
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select steamcmd.exe',
      defaultPath: defaultDir,
      filters: [
        { name: 'SteamCMD Executable', extensions: ['exe'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcMain.handle(
    'dialog:selectModsConfigFile',
    async (_event, requestedPath?: string) => {
    const cfg = await readConfig();
    const requested =
      typeof requestedPath === 'string' ? requestedPath.trim() : '';
    const resolved = requested
      ? requested
      : resolveModsConfigPath(cfg.modsConfigPath);
    const defaultCandidate = fs.existsSync(resolved)
      ? resolved
      : getDefaultRimWorldModsConfigPath();
    const defaultDir = fs.existsSync(path.dirname(defaultCandidate))
      ? path.dirname(defaultCandidate)
      : undefined;
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select RimWorld ModsConfig.xml',
      defaultPath: fs.existsSync(defaultCandidate) ? defaultCandidate : defaultDir,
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

  ipcMain.handle('dialog:selectRimWorldExe', async () => {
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

  ipcMain.handle('game:launch', async (_event, requestedArgs: unknown) => {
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

    const child = spawn(exePath, launchArgs, {
      cwd: path.dirname(exePath),
      detached: true,
      stdio: 'ignore',
    });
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

  ipcMain.handle(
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

  ipcMain.handle('mods:openFolder', async (_event, target?: string) => {
    const effective = await resolveEffectivePaths();
    const folderPath = target?.trim() || effective.modsFolderPath;
    await ensureDir(folderPath);
    const errText = await shell.openPath(folderPath);
    if (errText) {
      return { ok: false, path: folderPath, message: errText };
    }
    return { ok: true, path: folderPath, message: `Opened ${folderPath}` };
  });

  // Opens one mod's folder inside whichever Mods folder is active, so the
  // name the row shows is all the renderer has to send.
  ipcMain.handle('mods:openModFolder', async (_event, folderName: unknown) => {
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
  ipcMain.handle('app:checkRimWorldExePath', async (_event, target: string) => {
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
  ipcMain.handle('app:countModsInFolder', async (_event, dir: string) => {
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
  ipcMain.handle('mods:folderSizes', async () => {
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
  ipcMain.handle('app:detectGameInstall', () => detectGameInstall());


  ipcMain.handle('fs:browse', async (_event, dir?: string) => {
    const effective = await resolveEffectivePaths();
    return browseDirectory(effective.modsFolderPath, dir);
  });

  ipcMain.handle('mods:scan', async () => {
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
    return {
      modsFolderPath: effective.modsFolderPath,
      gameVersion: readInstalledGameVersion({
        modsFolderPath: effective.modsFolderPath,
        rimWorldExePath: resolveRimWorldExePath(cfg.rimWorldExePath),
      }),
      mods,
    };
  });

  ipcMain.handle('mods:delete', async (_event, folder: string) => {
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
  ipcMain.handle(
    'mods:enableDownloaded',
    async (
      _event,
      input: {
        workshopIds?: string[];
        modsFolderPath?: string;
        /** Instance mode passes the instance's own ModsConfig.xml. */
        modsConfigPath?: string;
      }
    ) => {
      const effective = await resolveEffectivePaths();
      const requestedFolder =
        typeof input?.modsFolderPath === 'string'
          ? input.modsFolderPath.trim()
          : '';
      const requestedConfig =
        typeof input?.modsConfigPath === 'string'
          ? input.modsConfigPath.trim()
          : '';
      return enableDownloadedWorkshopMods({
        modsFolderPath: requestedFolder || effective.modsFolderPath,
        modsConfigPath: requestedConfig || effective.modsConfigPath,
        workshopIds: Array.isArray(input?.workshopIds) ? input.workshopIds : [],
      });
    }
  );

  ipcMain.handle(
    'mods:setEnabled',
    async (_event, input: { packageId: string; enabled: boolean }) => {
      const effective = await resolveEffectivePaths();
      return setModActive(
        effective.modsConfigPath,
        input.packageId,
        input.enabled
      );
    }
  );

  ipcMain.handle('mods:sortLoadOrder', async () => {
    const effective = await resolveEffectivePaths();
    const sortConfig = await loadRimSortSortConfig(effective.modsConfigPath);
    return sortModsLoadOrder({
      modsFolderPath: effective.modsFolderPath,
      configuredModsConfigPath: effective.modsConfigPath,
      options: { ...sortConfig.settings, externalRules: sortConfig.rules },
    });
  });

  // Cheap check the renderer polls so changes made in RimSort or RimWorld show
  // up without reloading the whole mods folder.
  ipcMain.handle('mods:activeModIds', async () => {
    const effective = await resolveEffectivePaths();
    const active = await readActiveModPackageIds(effective.modsConfigPath);
    let signature = '';
    try {
      const st = fs.statSync(active.path);
      signature = `${st.mtimeMs}:${st.size}:${st.ctimeMs}`;
    } catch {
      signature = '';
    }
    return {
      path: active.path,
      found: active.found,
      ids: [...active.activePackageIds],
      signature,
    };
  });

  ipcMain.handle('mods:parseAbout', async (_event, folder: string) => {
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

  ipcMain.handle('steam:status', async () => checkSteamStatus());

  ipcMain.handle('steamcmd:status', async () => {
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
  ipcMain.handle('steamcmd:cancelDownload', (_event, queueItemId: string) => {
    return { ok: cancelWorkshopDownload(String(queueItemId ?? '')) };
  });

  ipcMain.handle('steamcmd:autoSetup', async (event) => {
    await runSteamCmdAutoSetup((payload) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('steamcmd:setup-event', payload);
      }
    });
  });

  ipcMain.handle(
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

  ipcMain.handle('workshop:fetchDetails', async (_event, workshopId: string) => {
    return fetchWorkshopItemDetails(workshopId);
  });

  // A collection is expanded into its members plus their missing dependencies;
  // SteamCMD cannot download a collection itself. Read-only.
  ipcMain.handle('workshop:planCollection', async (_event, workshopId: string) =>
    planWorkshopCollection(workshopId)
  );

  ipcMain.handle(
    'workshop:resolveDependencies',
    async (_event, workshopId: string) => {
      return resolveWorkshopDependencyTree(workshopId);
    }
  );

  ipcMain.handle(
    'workshop:checkUpdates',
    async (_event, workshopIds: string[]) => {
      return checkWorkshopModUpdates(workshopIds);
    }
  );

  ipcMain.handle('clipboard:writeText', async (_event, text: string) => {
    clipboard.writeText(text);
  });

  ipcMain.handle('github:lookupRepo', async (_event, input: string) => {
    return lookupGithubRepo(input);
  });

  ipcMain.handle('github:installMod', async (event, input: string) => {
    return installGithubMod(input, (gitEvent) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('github:mod-event', gitEvent);
      }
    });
  });

  ipcMain.handle('github:updateMod', async (event, folder: string) => {
    return updateGithubMod(folder, (gitEvent) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('github:mod-event', gitEvent);
      }
    });
  });

  ipcMain.handle('github:listMods', async () => {
    return listGithubMods();
  });

  ipcMain.handle('localMods:pickArchive', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a mod archive',
      properties: ['openFile'],
      filters: [{ name: 'Mod archives', extensions: ['zip'] }],
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    'localMods:installArchive',
    async (
      event,
      filePath: string,
      options?: { replaceExisting?: boolean }
    ) => {
      return installLocalModArchive(
        filePath,
        (modEvent) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('localMods:mod-event', modEvent);
          }
        },
        options
      );
    }
  );

  ipcMain.handle(
    'localMods:installFolder',
    async (
      event,
      folderPath: string,
      options?: { replaceExisting?: boolean }
    ) => {
      return installLocalModFolder(
        folderPath,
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
  ipcMain.handle('diagnostics:run', async () => {
    return runDiagnostics();
  });

  ipcMain.handle('diagnostics:cleanStaging', async () => {
    return cleanStagingFolders();
  });

  ipcMain.handle('diagnostics:openPath', async (_event, target: string) => {
    return openDiagnosticPath(target);
  });

  ipcMain.handle('fcp:getRepos', async () => {
    return getFcpRepos();
  });

  ipcMain.handle('fcp:checkUpdates', async (_event, repos?: string[]) => {
    return checkFcpUpdates(repos);
  });

  ipcMain.handle(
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

  ipcMain.handle('escp:getRepos', async () => {
    return getEscpRepos();
  });

  ipcMain.handle('escp:checkUpdates', async (_event, repos?: string[]) => {
    return checkEscpUpdates(repos);
  });

  ipcMain.handle(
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

  ipcMain.handle('instances:list', async () => {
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

  ipcMain.handle('instances:backup', async (event, id: string) => {
    return backupInstance(id, reportTransfer(event));
  });

  ipcMain.handle(
    'instances:clone',
    async (event, payload: { id: string; name?: string }) => {
      return cloneInstance(payload.id, payload.name, reportTransfer(event));
    }
  );

  ipcMain.handle('instances:listMods', async (_event, id?: string) => {
    return listInstanceMods(id);
  });

  ipcMain.handle(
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

  ipcMain.handle('instances:listBackups', async () => {
    return listInstanceBackups();
  });

  ipcMain.handle(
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
        archivePath = pick.filePaths[0];
      }
      return restoreInstanceBackup(archivePath, reportTransfer(event), {
        instanceId: payload?.instanceId,
      });
    }
  );

  ipcMain.handle('instances:openBackups', async () => {
    const backupsDir = getInstanceBackupsDir();
    await ensureDir(backupsDir);
    const error = await shell.openPath(backupsDir);
    return {
      ok: !error,
      path: backupsDir,
      error: error || undefined,
    };
  });

  ipcMain.handle('logs:readGameLog', async () => {
    return readGameLog();
  });

  ipcMain.handle('instances:scenariosRestored', async () => {
    return scenariosRestoredInfo;
  });

  ipcMain.handle('app:legacyMigration', async () => {
    return legacyMigrationInfo;
  });

  ipcMain.handle('app:sorterImportDetect', async () => detectSorterImport());

  // Space left behind by instance switching: additive copies are never
  // removed automatically, so the user picks what to move aside.
  ipcMain.handle('instances:listUnusedMods', async () => listUnusedGameMods());
  ipcMain.handle(
    'instances:removeUnusedMods',
    async (_event, paths: string[]) => {
      if (!Array.isArray(paths) || paths.length === 0) {
        throw new Error('Pick at least one mod folder to move out.');
      }
      return removeUnusedGameMods(paths.map(String));
    }
  );

  ipcMain.handle('app:sorterImportRun', async (_event, names: string[]) => {
    if (!Array.isArray(names) || names.length === 0) {
      throw new Error('Pick at least one setup to import.');
    }
    return importSorterSetup(names.map(String), (event) => {
      mainWindow?.webContents.send('sorter:importProgress', event);
    });
  });

  // Deletes old RimSort instance folders the user confirmed; the main process
  // re-checks that every path really is a RimSort instance folder.
  ipcMain.handle('app:sorterDeleteInstances', async (_event, paths: string[]) => {
    if (!Array.isArray(paths) || paths.length === 0) {
      throw new Error('Pick at least one old instance folder to delete.');
    }
    return deleteSorterInstances(paths.map(String));
  });

  // Modpack files: an instance becomes a small JSON document and back again.
  ipcMain.handle('modpacks:exportInstance', async (_event, instanceId: string) =>
    exportInstanceModpack(String(instanceId))
  );
  ipcMain.handle('modpacks:pickFile', () => pickModpackFile());

  // The installed game's Version.txt, used to warn when a modpack targets
  // another RimWorld version. Reads only.
  ipcMain.handle('app:gameVersion', async () => {
    const effective = await resolveEffectivePaths();
    const cfg = await readConfig();
    return readInstalledGameVersion({
      modsFolderPath: effective.modsFolderPath,
      rimWorldExePath: cfg.rimWorldExePath,
    });
  });

  const cancelledModpackImports = new Set<string>();
  ipcMain.handle(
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
      try {
        return await installModpack({
          importId,
          filePath,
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
  ipcMain.handle(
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
      return copyHeldBackMods({ instanceId, sourceFolder, folders });
    }
  );

  ipcMain.handle('modpacks:cancel', (_event, importId: string) => {
    const id = String(importId ?? '');
    if (id) cancelledModpackImports.add(id);
    return { ok: true };
  });

  // The two-settings-folders question, answered from inside the app.
  ipcMain.handle('settings:conflict', async (event) => {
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

  ipcMain.handle(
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

  ipcMain.handle(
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

  ipcMain.handle(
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

  ipcMain.handle(
    'instances:delete',
    async (
      _event,
      payload: { id: string; options?: { deleteFolder?: boolean } }
    ) => {
      return deleteInstance(payload.id, payload.options);
    }
  );

  ipcMain.handle('instances:setActive', async (_event, id: string) => {
    return setActiveInstance(id);
  });

  ipcMain.handle('rimsort:detect', async () => {
    return detectRimSort();
  });

  ipcMain.handle('rimsort:close', async () => {
    return closeRimSort();
  });

  ipcMain.handle(
    'rimsort:launch',
    async (_event, executablePath?: string | null) => {
      return launchRimSort(executablePath);
    }
  );

  ipcMain.handle(
    'instances:provision',
    async (_event, input: ProvisionInstanceInput) => {
      return provisionInstance(input);
    }
  );

  ipcMain.handle('instances:syncRimSort', async (_event, id: string) => {
    return syncInstanceToRimSort(id);
  });

  ipcMain.handle('rimpy:detect', async () => {
    return detectRimPy();
  });

  ipcMain.handle('instances:syncRimPy', async (_event, id: string) => {
    return syncInstanceToRimPy(id);
  });

  ipcMain.handle('app:getVersion', async () => app.getVersion());

  ipcMain.handle('app:checkUpdate', async () => {
    return checkAppUpdate();
  });

  ipcMain.handle('app:installUpdate', async (_event, downloadUrl: string) => {
    return downloadAndInstallAppUpdate(downloadUrl);
  });

  ipcMain.handle(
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

  // Spell checking is unused in the embedded Workshop browser and keeps a
  // dictionary + service alive for every webview process.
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
  const legacyNamePaths = await repairLegacyNamePaths().catch(() => ({
    repairedPaths: 0,
  }));
  legacyMigrationInfo = {
    migratedFolders: legacyFolders.renamed.length + legacyFolders.merged.length,
    repairedPaths: legacyNamePaths.repairedPaths,
  };

  await importAndSyncFromRimSort().catch(() => {});
  registerWebviewHooks();

  // Repair users who migrated before custom scenarios were copied. Runs before
  // the window opens so the renderer sees the restored counts immediately.
  const scenariosRestored = await backfillMigratedInstanceScenarios().catch(
    () => ({ instances: 0, files: 0 })
  );
  scenariosRestoredInfo = scenariosRestored;

  // A plain-text map of every folder and backup RIMU uses, always on disk.
  await writePathsReference().catch(() => {});

  registerIpcHandlers();
  mainWindow = createMainWindow();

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
