import { contextBridge, ipcRenderer } from 'electron';
import type {
  BrowserTabEventPayload,
  ConfigUpdatePatch,
  FcpGitStreamEvent,
  SteamCmdDownloadProgressEvent,
  SteamCmdSetupEvent,
} from '../src/types/mods';
import type { ContextDownloadPayload, ElectronAPI } from '../src/types/electron';

const electronAPI: ElectronAPI = {
  isElectron: true,

  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (patch: ConfigUpdatePatch) =>
    ipcRenderer.invoke('config:save', patch),

  selectDirectory: (defaultPath?: string) =>
    ipcRenderer.invoke('dialog:selectDirectory', defaultPath),
  selectSteamCmdFile: () => ipcRenderer.invoke('dialog:selectSteamCmdFile'),
  selectModsConfigFile: (defaultPath?: string) =>
    ipcRenderer.invoke('dialog:selectModsConfigFile', defaultPath),
  selectRimWorldExe: () => ipcRenderer.invoke('dialog:selectRimWorldExe'),
  launchGame: (args: string[]) => ipcRenderer.invoke('game:launch', args),
  onGameModSync: (
    cb: (event: {
      phase: 'scanning' | 'copying' | 'done';
      copied: number;
      total: number;
      current: string;
    }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: {
        phase: 'scanning' | 'copying' | 'done';
        copied: number;
        total: number;
        current: string;
      }
    ) => cb(payload);
    ipcRenderer.on('game:mod-sync', listener);
    return () => ipcRenderer.removeListener('game:mod-sync', listener);
  },
  resolveModsFolder: (selectedPath: string) =>
    ipcRenderer.invoke('mods:resolveFolder', selectedPath),
  openFolder: (target?: string) => ipcRenderer.invoke('mods:openFolder', target),
  openModFolder: (folderName: string) =>
    ipcRenderer.invoke('mods:openModFolder', folderName),
  browseFs: (dir?: string) => ipcRenderer.invoke('fs:browse', dir),

  scanMods: () => ipcRenderer.invoke('mods:scan'),
  deleteModFolder: (folder: string) =>
    ipcRenderer.invoke('mods:delete', folder),
  cancelWorkshopDownload: (queueItemId: string) =>
    ipcRenderer.invoke('steamcmd:cancelDownload', queueItemId),
  onAppUpdateProgress: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('app:updateProgress', listener);
    return () => ipcRenderer.removeListener('app:updateProgress', listener);
  },
  setModEnabled: (packageId: string, enabled: boolean) =>
    ipcRenderer.invoke('mods:setEnabled', { packageId, enabled }),
  enableDownloadedMods: (input: {
    workshopIds: string[];
    modsFolderPath?: string;
    modsConfigPath?: string;
  }) => ipcRenderer.invoke('mods:enableDownloaded', input),
  getActiveModIds: () => ipcRenderer.invoke('mods:activeModIds'),
  sortModsLoadOrder: () => ipcRenderer.invoke('mods:sortLoadOrder'),
  parseModAbout: (folder: string) =>
    ipcRenderer.invoke('mods:parseAbout', folder),

  checkSteamStatus: () => ipcRenderer.invoke('steam:status'),

  getSteamCmdStatus: () => ipcRenderer.invoke('steamcmd:status'),
  onBrowserOpenTab: (cb: (url: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, url: string) =>
      cb(url);
    ipcRenderer.on('browser:open-tab', listener);
    return () => ipcRenderer.removeListener('browser:open-tab', listener);
  },

  // Steam pages are Chromium views owned by the main process.
  createBrowserTab: (params: { tabId: string; url: string }) =>
    ipcRenderer.invoke('browser:create', params),
  closeBrowserTab: (tabId: string) =>
    ipcRenderer.invoke('browser:close', tabId),
  setActiveBrowserTab: (tabId: string) =>
    ipcRenderer.invoke('browser:activate', tabId),
  setBrowserBounds: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => ipcRenderer.invoke('browser:bounds', bounds),
  navigateBrowserTab: (params: { tabId: string; url: string }) =>
    ipcRenderer.invoke('browser:navigate', params),
  browserGoBack: (tabId: string) =>
    ipcRenderer.invoke('browser:back', tabId),
  browserGoForward: (tabId: string) =>
    ipcRenderer.invoke('browser:forward', tabId),
  browserReload: (tabId: string) =>
    ipcRenderer.invoke('browser:reload', tabId),
  browserStop: (tabId: string) =>
    ipcRenderer.invoke('browser:stop', tabId),
  onBrowserTabEvent: (cb: (event: BrowserTabEventPayload) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: BrowserTabEventPayload
    ) => cb(payload);
    ipcRenderer.on('browser:event', listener);
    return () => ipcRenderer.removeListener('browser:event', listener);
  },
  onBrowserRelayout: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('browser:relayout', listener);
    return () => ipcRenderer.removeListener('browser:relayout', listener);
  },
  setBrowserPageScale: (scale: number) =>
    ipcRenderer.invoke('browser:pageScale', scale),
  onBrowserPageScale: (cb: (scale: number) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, scale: number) =>
      cb(scale);
    ipcRenderer.on('browser:page-scale', listener);
    return () => ipcRenderer.removeListener('browser:page-scale', listener);
  },

  startSteamCmdAutoSetup: () => ipcRenderer.invoke('steamcmd:autoSetup'),
  onSteamCmdSetupEvent: (cb: (event: SteamCmdSetupEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: SteamCmdSetupEvent
    ) => cb(payload);
    ipcRenderer.on('steamcmd:setup-event', listener);
    return () => ipcRenderer.removeListener('steamcmd:setup-event', listener);
  },

  downloadWorkshopMod: (params) =>
    ipcRenderer.invoke('steamcmd:downloadMod', params),
  downloadWorkshopBatch: (params) =>
    ipcRenderer.invoke('steamcmd:downloadBatch', params),
  onSteamCmdDownloadProgress: (
    cb: (event: SteamCmdDownloadProgressEvent) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: SteamCmdDownloadProgressEvent
    ) => cb(payload);
    ipcRenderer.on('steamcmd:download-progress', listener);
    return () =>
      ipcRenderer.removeListener('steamcmd:download-progress', listener);
  },

  fetchWorkshopDetails: (workshopId: string) =>
    ipcRenderer.invoke('workshop:fetchDetails', workshopId),
  resolveWorkshopDependencies: (workshopId: string) =>
    ipcRenderer.invoke('workshop:resolveDependencies', workshopId),
  checkWorkshopUpdates: (workshopIds: string[]) =>
    ipcRenderer.invoke('workshop:checkUpdates', workshopIds),
  onWorkshopContextAction: (cb: (payload: ContextDownloadPayload) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: ContextDownloadPayload
    ) => cb(payload);
    ipcRenderer.on('workshop:context-action', listener);
    return () =>
      ipcRenderer.removeListener('workshop:context-action', listener);
  },
  onWorkshopContextMenu: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('workshop:context-menu', listener);
    return () =>
      ipcRenderer.removeListener('workshop:context-menu', listener);
  },
  copyText: (text: string) => ipcRenderer.invoke('clipboard:writeText', text),

  onMemoryPressure: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('app:memory-pressure', listener);
    return () => ipcRenderer.removeListener('app:memory-pressure', listener);
  },

  lookupGithubMod: (input: string) =>
    ipcRenderer.invoke('github:lookupRepo', input),
  installGithubMod: (input: string) =>
    ipcRenderer.invoke('github:installMod', input),
  updateGithubMod: (folder: string) =>
    ipcRenderer.invoke('github:updateMod', folder),
  listGithubMods: () => ipcRenderer.invoke('github:listMods'),
  onGithubModEvent: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('github:mod-event', listener);
    return () => ipcRenderer.removeListener('github:mod-event', listener);
  },

  pickModArchive: () => ipcRenderer.invoke('localMods:pickArchive'),
  installLocalModArchive: (filePath: string, options?: { replaceExisting?: boolean }) =>
    ipcRenderer.invoke('localMods:installArchive', filePath, options),
  installLocalModFolder: (folderPath: string, options?: { replaceExisting?: boolean }) =>
    ipcRenderer.invoke('localMods:installFolder', folderPath, options),
  runDiagnostics: () => ipcRenderer.invoke('diagnostics:run'),
  cleanStagingFolders: () => ipcRenderer.invoke('diagnostics:cleanStaging'),
  openDiagnosticPath: (target: string) =>
    ipcRenderer.invoke('diagnostics:openPath', target),

  onLocalModEvent: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('localMods:mod-event', listener);
    return () => ipcRenderer.removeListener('localMods:mod-event', listener);
  },

  getFcpRepos: () => ipcRenderer.invoke('fcp:getRepos'),
  checkFcpUpdates: (repos?: string[]) =>
    ipcRenderer.invoke('fcp:checkUpdates', repos),
  getFcpHistory: (repo: string) =>
    ipcRenderer.invoke('fcp:getHistory', repo),
  runFcpGitAction: (action, repo) =>
    ipcRenderer.invoke('fcp:runGitAction', { action, repo }),
  onFcpGitEvent: (cb: (event: FcpGitStreamEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: FcpGitStreamEvent
    ) => cb(payload);
    ipcRenderer.on('fcp:git-event', listener);
    return () => ipcRenderer.removeListener('fcp:git-event', listener);
  },

  getEscpRepos: () => ipcRenderer.invoke('escp:getRepos'),
  checkEscpUpdates: (repos?: string[]) =>
    ipcRenderer.invoke('escp:checkUpdates', repos),
  getEscpHistory: (repo: string) =>
    ipcRenderer.invoke('escp:getHistory', repo),
  runEscpGitAction: (action, repo) =>
    ipcRenderer.invoke('escp:runGitAction', { action, repo }),
  onEscpGitEvent: (cb: (event: FcpGitStreamEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: FcpGitStreamEvent
    ) => cb(payload);
    ipcRenderer.on('escp:git-event', listener);
    return () => ipcRenderer.removeListener('escp:git-event', listener);
  },

  listInstances: () => ipcRenderer.invoke('instances:list'),
  createInstance: (input) => ipcRenderer.invoke('instances:create', input),
  updateInstance: (input) => ipcRenderer.invoke('instances:update', input),
  deleteInstance: (id: string, options?: { deleteFolder?: boolean }) =>
    ipcRenderer.invoke('instances:delete', { id, options }),
  setActiveInstance: (id: string) =>
    ipcRenderer.invoke('instances:setActive', id),
  backupInstance: (id: string) =>
    ipcRenderer.invoke('instances:backup', id),
  onInstanceTransferProgress: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('instances:transfer-progress', listener);
    return () =>
      ipcRenderer.removeListener('instances:transfer-progress', listener);
  },
  listInstanceMods: (id?: string) =>
    ipcRenderer.invoke('instances:listMods', id),
  copyModsToInstance: (payload) =>
    ipcRenderer.invoke('instances:copyMods', payload),
  cloneInstance: (id: string, name?: string) =>
    ipcRenderer.invoke('instances:clone', { id, name }),
  listInstanceBackups: () => ipcRenderer.invoke('instances:listBackups'),
  restoreInstanceBackup: (payload?: {
    archivePath?: string;
    instanceId?: string;
  }) => ipcRenderer.invoke('instances:restoreBackup', payload),
  openInstanceBackupsFolder: () =>
    ipcRenderer.invoke('instances:openBackups'),
  readGameLog: () => ipcRenderer.invoke('logs:readGameLog'),

  // Undo for a mod update, plus the mod list a colony save was played with.
  listModBackups: () => ipcRenderer.invoke('modBackups:list'),
  restoreModBackup: (backupName: string) =>
    ipcRenderer.invoke('modBackups:restore', backupName),
  listSaves: () => ipcRenderer.invoke('saves:list'),
  compareSave: (saveName: string) =>
    ipcRenderer.invoke('saves:compare', saveName),
  applySaveModList: (packageIds: string[]) =>
    ipcRenderer.invoke('saves:applyList', packageIds),
  checkLoadOrder: () => ipcRenderer.invoke('mods:checkLoadOrder'),
  quarantineOrphanConfigs: (input: { configDir: string; files: string[] }) =>
    ipcRenderer.invoke('configs:quarantineOrphans', input),
  detectRimSort: () => ipcRenderer.invoke('rimsort:detect'),
  closeRimSort: () => ipcRenderer.invoke('rimsort:close'),
  launchRimSort: (executablePath?: string | null) =>
    ipcRenderer.invoke('rimsort:launch', executablePath),
  provisionInstance: (input) =>
    ipcRenderer.invoke('instances:provision', input),
  getScenariosRestored: () =>
    ipcRenderer.invoke('instances:scenariosRestored'),
  getLegacyMigrationInfo: () => ipcRenderer.invoke('app:legacyMigration'),
  detectSorterImport: () => ipcRenderer.invoke('app:sorterImportDetect'),
  countModsInFolder: (dir: string) =>
    ipcRenderer.invoke('app:countModsInFolder', dir),
  checkRimWorldExePath: (target: string) =>
    ipcRenderer.invoke('app:checkRimWorldExePath', target),
  getModFolderSizes: () => ipcRenderer.invoke('mods:folderSizes'),
  deleteSorterInstances: (paths: string[]) =>
    ipcRenderer.invoke('app:sorterDeleteInstances', paths),
  exportInstanceModpack: (instanceId: string) =>
    ipcRenderer.invoke('modpacks:exportInstance', instanceId),
  pickModpackFile: () => ipcRenderer.invoke('modpacks:pickFile'),
  getInstalledGameVersion: () => ipcRenderer.invoke('app:gameVersion'),
  planWorkshopCollection: (workshopId: string) =>
    ipcRenderer.invoke('workshop:planCollection', workshopId),
  installModpack: (input: {
    importId: string;
    filePath: string;
    importCurrentSetup?: boolean;
  }) => ipcRenderer.invoke('modpacks:install', input),
  cancelModpackInstall: (importId: string) =>
    ipcRenderer.invoke('modpacks:cancel', importId),
  copyHeldBackMods: (input: {
    instanceId: string;
    sourceFolder: string;
    folders: string[];
  }) => ipcRenderer.invoke('modpacks:copyHeldBack', input),
  onModpackProgress: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('modpacks:progress', listener);
    return () => ipcRenderer.removeListener('modpacks:progress', listener);
  },
  detectGameInstall: () => ipcRenderer.invoke('app:detectGameInstall'),
  importSorterSetup: (names: string[]) =>
    ipcRenderer.invoke('app:sorterImportRun', names),
  onSorterImportProgress: (cb: (event: { percent: number; label: string }) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { percent: number; label: string }
    ) => cb(payload);
    ipcRenderer.on('sorter:importProgress', listener);
    return () => ipcRenderer.removeListener('sorter:importProgress', listener);
  },
  listUnusedGameMods: () => ipcRenderer.invoke('instances:listUnusedMods'),
  removeUnusedGameMods: (paths: string[]) =>
    ipcRenderer.invoke('instances:removeUnusedMods', paths),
  getSettingsConflict: () => ipcRenderer.invoke('settings:conflict'),
  resolveSettingsConflict: (choice: 'source' | 'target') =>
    ipcRenderer.invoke('settings:resolveConflict', choice),
  syncInstanceToRimSort: (id: string) =>
    ipcRenderer.invoke('instances:syncRimSort', id),
  onRimSortSettingsSynced: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('rimsort:settings-synced', listener);
    return () =>
      ipcRenderer.removeListener('rimsort:settings-synced', listener);
  },
  detectRimPy: () => ipcRenderer.invoke('rimpy:detect'),
  syncInstanceToRimPy: (id: string) =>
    ipcRenderer.invoke('instances:syncRimPy', id),
  checkAppUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  installAppUpdate: (downloadUrl: string) =>
    ipcRenderer.invoke('app:installUpdate', downloadUrl),
  migrateSingleInstall: (input?: {
    name?: string;
    backend?: 'auto' | 'rimsort' | 'rimpy' | 'standalone';
  }) => ipcRenderer.invoke('instances:migrateSingleInstall', input),
  onMigrateProgress: (cb) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof cb>[0]
    ) => cb(payload);
    ipcRenderer.on('instances:migrate-progress', listener);
    return () =>
      ipcRenderer.removeListener('instances:migrate-progress', listener);
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
