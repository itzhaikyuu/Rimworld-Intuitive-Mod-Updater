import { contextBridge, ipcRenderer } from 'electron';
import type {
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

  selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
  selectSteamCmdFile: () => ipcRenderer.invoke('dialog:selectSteamCmdFile'),
  selectModsConfigFile: () => ipcRenderer.invoke('dialog:selectModsConfigFile'),
  resolveModsFolder: (selectedPath: string) =>
    ipcRenderer.invoke('mods:resolveFolder', selectedPath),
  openFolder: (target?: string) => ipcRenderer.invoke('mods:openFolder', target),
  browseFs: (dir?: string) => ipcRenderer.invoke('fs:browse', dir),

  scanMods: () => ipcRenderer.invoke('mods:scan'),
  deleteModFolder: (folder: string) =>
    ipcRenderer.invoke('mods:delete', folder),
  parseModAbout: (folder: string) =>
    ipcRenderer.invoke('mods:parseAbout', folder),

  getSteamCmdStatus: () => ipcRenderer.invoke('steamcmd:status'),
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

  getFcpRepos: () => ipcRenderer.invoke('fcp:getRepos'),
  checkFcpUpdates: (repos?: string[]) =>
    ipcRenderer.invoke('fcp:checkUpdates', repos),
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
  deleteInstance: (id: string) => ipcRenderer.invoke('instances:delete', id),
  setActiveInstance: (id: string) =>
    ipcRenderer.invoke('instances:setActive', id),
  detectRimSort: () => ipcRenderer.invoke('rimsort:detect'),
  closeRimSort: () => ipcRenderer.invoke('rimsort:close'),
  launchRimSort: (executablePath?: string | null) =>
    ipcRenderer.invoke('rimsort:launch', executablePath),
  provisionInstance: (input) =>
    ipcRenderer.invoke('instances:provision', input),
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
  installAppUpdate: (downloadUrl: string) =>
    ipcRenderer.invoke('app:installUpdate', downloadUrl),
  migrateSingleInstall: (input?: {
    name?: string;
    existingInstanceId?: string;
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
