import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  shell,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { ConfigUpdatePatch } from '../src/types/mods';
import {
  checkAppUpdate,
  downloadAndInstallAppUpdate,
} from './appUpdater';
import {
  ensureDir,
  readConfig,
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
  resolveEffectivePaths,
  saveInstancesToFolder,
  setActiveInstance,
  updateInstance,
} from './instances';
import {
  importAndSyncFromRimSort,
  migrateSingleInstallToInstance,
  provisionInstance,
  syncInstanceToRimPy,
  syncInstanceToRimSort,
  type MigrateSingleInstallInput,
  type ProvisionInstanceInput,
} from './instanceProvisioner';
import { detectRimPy } from './rimpy';
import { closeRimSort, detectRimSort, launchRimSort, watchRimSortSettings } from './rimsort';
import {
  browseDirectory,
  deleteModFolder,
  getDefaultRimWorldModsConfigPath,
  isConfinedChild,
  readModAboutXml,
  resolveModsConfigPath,
  scanModsFolder,
} from './mods';
import {
  detectExistingSteamCmd,
  downloadWorkshopModWithSteamCmd,
  runSteamCmdAutoSetup,
} from './steamcmd';
import {
  checkWorkshopModUpdates,
  extractWorkshopIdFromUrl,
  fetchWorkshopItemDetails,
  resolveWorkshopDependencyTree,
} from './workshop';

let mainWindow: BrowserWindow | null = null;

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../build/icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0b0f14',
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

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    win.loadURL(devServerUrl);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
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
      language:
        typeof patch.language === 'string' &&
        ['en', 'zh', 'ru', 'es', 'de', 'ja'].includes(patch.language)
          ? patch.language
          : current.language,
    };

    await writeConfig(updated);
    return {
      ...sanitizePublicConfig(updated),
      autoResolvedFromExe,
      createdModsDir,
    };
  });

  ipcMain.handle('dialog:selectDirectory', async () => {
    const cfg = await readConfig();
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select RimWorld or Mods Folder',
      defaultPath: fs.existsSync(cfg.modsFolderPath)
        ? cfg.modsFolderPath
        : undefined,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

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

  ipcMain.handle('dialog:selectModsConfigFile', async () => {
    const cfg = await readConfig();
    const resolved = resolveModsConfigPath(cfg.modsConfigPath);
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
  });

  ipcMain.handle('mods:resolveFolder', async (_event, selectedPath: string) => {
    const resolved = await resolveRimWorldModsFolder(selectedPath);
    const current = await readConfig();
    const updated = { ...current, modsFolderPath: resolved.resolvedPath };
    await writeConfig(updated);
    return {
      ...resolved,
      config: sanitizePublicConfig(updated),
    };
  });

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

  ipcMain.handle('fs:browse', async (_event, dir?: string) => {
    const effective = await resolveEffectivePaths();
    return browseDirectory(effective.modsFolderPath, dir);
  });

  ipcMain.handle('mods:scan', async () => {
    const effective = await resolveEffectivePaths();
    const mods = await scanModsFolder(
      effective.modsFolderPath,
      effective.modsConfigPath
    );
    return { modsFolderPath: effective.modsFolderPath, mods };
  });

  ipcMain.handle('mods:delete', async (_event, folder: string) => {
    const effective = await resolveEffectivePaths();
    const removed = await deleteModFolder(effective.modsFolderPath, folder);
    return { ok: true, removed };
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

  ipcMain.handle('instances:delete', async (_event, id: string) => {
    return deleteInstance(id);
  });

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
  await readConfig();
  await importAndSyncFromRimSort().catch(() => {});
  registerWebviewHooks();
  registerIpcHandlers();
  mainWindow = createMainWindow();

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
