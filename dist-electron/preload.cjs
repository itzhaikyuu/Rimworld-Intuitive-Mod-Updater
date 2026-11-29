// electron/preload.ts
var import_electron = require("electron");
var electronAPI = {
  isElectron: true,
  getConfig: () => import_electron.ipcRenderer.invoke("config:get"),
  saveConfig: (patch) => import_electron.ipcRenderer.invoke("config:save", patch),
  selectDirectory: () => import_electron.ipcRenderer.invoke("dialog:selectDirectory"),
  selectSteamCmdFile: () => import_electron.ipcRenderer.invoke("dialog:selectSteamCmdFile"),
  selectModsConfigFile: () => import_electron.ipcRenderer.invoke("dialog:selectModsConfigFile"),
  resolveModsFolder: (selectedPath) => import_electron.ipcRenderer.invoke("mods:resolveFolder", selectedPath),
  openFolder: (target) => import_electron.ipcRenderer.invoke("mods:openFolder", target),
  browseFs: (dir) => import_electron.ipcRenderer.invoke("fs:browse", dir),
  scanMods: () => import_electron.ipcRenderer.invoke("mods:scan"),
  deleteModFolder: (folder) => import_electron.ipcRenderer.invoke("mods:delete", folder),
  parseModAbout: (folder) => import_electron.ipcRenderer.invoke("mods:parseAbout", folder),
  getSteamCmdStatus: () => import_electron.ipcRenderer.invoke("steamcmd:status"),
  startSteamCmdAutoSetup: () => import_electron.ipcRenderer.invoke("steamcmd:autoSetup"),
  onSteamCmdSetupEvent: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("steamcmd:setup-event", listener);
    return () => import_electron.ipcRenderer.removeListener("steamcmd:setup-event", listener);
  },
  downloadWorkshopMod: (params) => import_electron.ipcRenderer.invoke("steamcmd:downloadMod", params),
  onSteamCmdDownloadProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("steamcmd:download-progress", listener);
    return () => import_electron.ipcRenderer.removeListener("steamcmd:download-progress", listener);
  },
  fetchWorkshopDetails: (workshopId) => import_electron.ipcRenderer.invoke("workshop:fetchDetails", workshopId),
  resolveWorkshopDependencies: (workshopId) => import_electron.ipcRenderer.invoke("workshop:resolveDependencies", workshopId),
  checkWorkshopUpdates: (workshopIds) => import_electron.ipcRenderer.invoke("workshop:checkUpdates", workshopIds),
  onWorkshopContextAction: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("workshop:context-action", listener);
    return () => import_electron.ipcRenderer.removeListener("workshop:context-action", listener);
  },
  onWorkshopContextMenu: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("workshop:context-menu", listener);
    return () => import_electron.ipcRenderer.removeListener("workshop:context-menu", listener);
  },
  copyText: (text) => import_electron.ipcRenderer.invoke("clipboard:writeText", text),
  getFcpRepos: () => import_electron.ipcRenderer.invoke("fcp:getRepos"),
  checkFcpUpdates: (repos) => import_electron.ipcRenderer.invoke("fcp:checkUpdates", repos),
  runFcpGitAction: (action, repo) => import_electron.ipcRenderer.invoke("fcp:runGitAction", { action, repo }),
  onFcpGitEvent: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("fcp:git-event", listener);
    return () => import_electron.ipcRenderer.removeListener("fcp:git-event", listener);
  },
  getEscpRepos: () => import_electron.ipcRenderer.invoke("escp:getRepos"),
  checkEscpUpdates: (repos) => import_electron.ipcRenderer.invoke("escp:checkUpdates", repos),
  runEscpGitAction: (action, repo) => import_electron.ipcRenderer.invoke("escp:runGitAction", { action, repo }),
  onEscpGitEvent: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("escp:git-event", listener);
    return () => import_electron.ipcRenderer.removeListener("escp:git-event", listener);
  },
  listInstances: () => import_electron.ipcRenderer.invoke("instances:list"),
  createInstance: (input) => import_electron.ipcRenderer.invoke("instances:create", input),
  updateInstance: (input) => import_electron.ipcRenderer.invoke("instances:update", input),
  deleteInstance: (id) => import_electron.ipcRenderer.invoke("instances:delete", id),
  setActiveInstance: (id) => import_electron.ipcRenderer.invoke("instances:setActive", id),
  detectRimSort: () => import_electron.ipcRenderer.invoke("rimsort:detect"),
  closeRimSort: () => import_electron.ipcRenderer.invoke("rimsort:close"),
  launchRimSort: (executablePath) => import_electron.ipcRenderer.invoke("rimsort:launch", executablePath),
  provisionInstance: (input) => import_electron.ipcRenderer.invoke("instances:provision", input),
  syncInstanceToRimSort: (id) => import_electron.ipcRenderer.invoke("instances:syncRimSort", id),
  onRimSortSettingsSynced: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("rimsort:settings-synced", listener);
    return () => import_electron.ipcRenderer.removeListener("rimsort:settings-synced", listener);
  },
  detectRimPy: () => import_electron.ipcRenderer.invoke("rimpy:detect"),
  syncInstanceToRimPy: (id) => import_electron.ipcRenderer.invoke("instances:syncRimPy", id),
  checkAppUpdate: () => import_electron.ipcRenderer.invoke("app:checkUpdate"),
  installAppUpdate: (downloadUrl) => import_electron.ipcRenderer.invoke("app:installUpdate", downloadUrl),
  migrateSingleInstall: (input) => import_electron.ipcRenderer.invoke("instances:migrateSingleInstall", input),
  onMigrateProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("instances:migrate-progress", listener);
    return () => import_electron.ipcRenderer.removeListener("instances:migrate-progress", listener);
  }
};
import_electron.contextBridge.exposeInMainWorld("electronAPI", electronAPI);
