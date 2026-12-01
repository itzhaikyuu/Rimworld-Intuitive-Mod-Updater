"use strict";

// electron/preload.ts
var import_electron = require("electron");
var electronAPI = {
  isElectron: true,
  getConfig: () => import_electron.ipcRenderer.invoke("config:get"),
  saveConfig: (patch) => import_electron.ipcRenderer.invoke("config:save", patch),
  selectDirectory: (defaultPath) => import_electron.ipcRenderer.invoke("dialog:selectDirectory", defaultPath),
  selectSteamCmdFile: () => import_electron.ipcRenderer.invoke("dialog:selectSteamCmdFile"),
  selectModsConfigFile: (defaultPath) => import_electron.ipcRenderer.invoke("dialog:selectModsConfigFile", defaultPath),
  selectRimWorldExe: () => import_electron.ipcRenderer.invoke("dialog:selectRimWorldExe"),
  launchGame: (args) => import_electron.ipcRenderer.invoke("game:launch", args),
  onGameModSync: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("game:mod-sync", listener);
    return () => import_electron.ipcRenderer.removeListener("game:mod-sync", listener);
  },
  resolveModsFolder: (selectedPath) => import_electron.ipcRenderer.invoke("mods:resolveFolder", selectedPath),
  openFolder: (target) => import_electron.ipcRenderer.invoke("mods:openFolder", target),
  openModFolder: (folderName) => import_electron.ipcRenderer.invoke("mods:openModFolder", folderName),
  browseFs: (dir) => import_electron.ipcRenderer.invoke("fs:browse", dir),
  scanMods: () => import_electron.ipcRenderer.invoke("mods:scan"),
  deleteModFolder: (folder) => import_electron.ipcRenderer.invoke("mods:delete", folder),
  setModEnabled: (packageId, enabled) => import_electron.ipcRenderer.invoke("mods:setEnabled", { packageId, enabled }),
  enableDownloadedMods: (input) => import_electron.ipcRenderer.invoke("mods:enableDownloaded", input),
  getActiveModIds: () => import_electron.ipcRenderer.invoke("mods:activeModIds"),
  sortModsLoadOrder: () => import_electron.ipcRenderer.invoke("mods:sortLoadOrder"),
  parseModAbout: (folder) => import_electron.ipcRenderer.invoke("mods:parseAbout", folder),
  checkSteamStatus: () => import_electron.ipcRenderer.invoke("steam:status"),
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
  onMemoryPressure: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("app:memory-pressure", listener);
    return () => import_electron.ipcRenderer.removeListener("app:memory-pressure", listener);
  },
  lookupGithubMod: (input) => import_electron.ipcRenderer.invoke("github:lookupRepo", input),
  installGithubMod: (input) => import_electron.ipcRenderer.invoke("github:installMod", input),
  updateGithubMod: (folder) => import_electron.ipcRenderer.invoke("github:updateMod", folder),
  listGithubMods: () => import_electron.ipcRenderer.invoke("github:listMods"),
  onGithubModEvent: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("github:mod-event", listener);
    return () => import_electron.ipcRenderer.removeListener("github:mod-event", listener);
  },
  pickModArchive: () => import_electron.ipcRenderer.invoke("localMods:pickArchive"),
  installLocalModArchive: (filePath, options) => import_electron.ipcRenderer.invoke("localMods:installArchive", filePath, options),
  installLocalModFolder: (folderPath, options) => import_electron.ipcRenderer.invoke("localMods:installFolder", folderPath, options),
  runDiagnostics: () => import_electron.ipcRenderer.invoke("diagnostics:run"),
  cleanStagingFolders: () => import_electron.ipcRenderer.invoke("diagnostics:cleanStaging"),
  openDiagnosticPath: (target) => import_electron.ipcRenderer.invoke("diagnostics:openPath", target),
  onLocalModEvent: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("localMods:mod-event", listener);
    return () => import_electron.ipcRenderer.removeListener("localMods:mod-event", listener);
  },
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
  deleteInstance: (id, options) => import_electron.ipcRenderer.invoke("instances:delete", { id, options }),
  setActiveInstance: (id) => import_electron.ipcRenderer.invoke("instances:setActive", id),
  backupInstance: (id) => import_electron.ipcRenderer.invoke("instances:backup", id),
  onInstanceTransferProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("instances:transfer-progress", listener);
    return () => import_electron.ipcRenderer.removeListener("instances:transfer-progress", listener);
  },
  listInstanceMods: (id) => import_electron.ipcRenderer.invoke("instances:listMods", id),
  copyModsToInstance: (payload) => import_electron.ipcRenderer.invoke("instances:copyMods", payload),
  cloneInstance: (id, name) => import_electron.ipcRenderer.invoke("instances:clone", { id, name }),
  listInstanceBackups: () => import_electron.ipcRenderer.invoke("instances:listBackups"),
  restoreInstanceBackup: (payload) => import_electron.ipcRenderer.invoke("instances:restoreBackup", payload),
  openInstanceBackupsFolder: () => import_electron.ipcRenderer.invoke("instances:openBackups"),
  readGameLog: () => import_electron.ipcRenderer.invoke("logs:readGameLog"),
  detectRimSort: () => import_electron.ipcRenderer.invoke("rimsort:detect"),
  closeRimSort: () => import_electron.ipcRenderer.invoke("rimsort:close"),
  launchRimSort: (executablePath) => import_electron.ipcRenderer.invoke("rimsort:launch", executablePath),
  provisionInstance: (input) => import_electron.ipcRenderer.invoke("instances:provision", input),
  getScenariosRestored: () => import_electron.ipcRenderer.invoke("instances:scenariosRestored"),
  getLegacyMigrationInfo: () => import_electron.ipcRenderer.invoke("app:legacyMigration"),
  detectSorterImport: () => import_electron.ipcRenderer.invoke("app:sorterImportDetect"),
  countModsInFolder: (dir) => import_electron.ipcRenderer.invoke("app:countModsInFolder", dir),
  checkRimWorldExePath: (target) => import_electron.ipcRenderer.invoke("app:checkRimWorldExePath", target),
  getModFolderSizes: () => import_electron.ipcRenderer.invoke("mods:folderSizes"),
  deleteSorterInstances: (paths) => import_electron.ipcRenderer.invoke("app:sorterDeleteInstances", paths),
  exportInstanceModpack: (instanceId) => import_electron.ipcRenderer.invoke("modpacks:exportInstance", instanceId),
  pickModpackFile: () => import_electron.ipcRenderer.invoke("modpacks:pickFile"),
  getInstalledGameVersion: () => import_electron.ipcRenderer.invoke("app:gameVersion"),
  planWorkshopCollection: (workshopId) => import_electron.ipcRenderer.invoke("workshop:planCollection", workshopId),
  installModpack: (input) => import_electron.ipcRenderer.invoke("modpacks:install", input),
  cancelModpackInstall: (importId) => import_electron.ipcRenderer.invoke("modpacks:cancel", importId),
  copyHeldBackMods: (input) => import_electron.ipcRenderer.invoke("modpacks:copyHeldBack", input),
  onModpackProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("modpacks:progress", listener);
    return () => import_electron.ipcRenderer.removeListener("modpacks:progress", listener);
  },
  detectGameInstall: () => import_electron.ipcRenderer.invoke("app:detectGameInstall"),
  importSorterSetup: (names) => import_electron.ipcRenderer.invoke("app:sorterImportRun", names),
  onSorterImportProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("sorter:importProgress", listener);
    return () => import_electron.ipcRenderer.removeListener("sorter:importProgress", listener);
  },
  listUnusedGameMods: () => import_electron.ipcRenderer.invoke("instances:listUnusedMods"),
  removeUnusedGameMods: (paths) => import_electron.ipcRenderer.invoke("instances:removeUnusedMods", paths),
  getSettingsConflict: () => import_electron.ipcRenderer.invoke("settings:conflict"),
  resolveSettingsConflict: (choice) => import_electron.ipcRenderer.invoke("settings:resolveConflict", choice),
  syncInstanceToRimSort: (id) => import_electron.ipcRenderer.invoke("instances:syncRimSort", id),
  onRimSortSettingsSynced: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("rimsort:settings-synced", listener);
    return () => import_electron.ipcRenderer.removeListener("rimsort:settings-synced", listener);
  },
  detectRimPy: () => import_electron.ipcRenderer.invoke("rimpy:detect"),
  syncInstanceToRimPy: (id) => import_electron.ipcRenderer.invoke("instances:syncRimPy", id),
  checkAppUpdate: () => import_electron.ipcRenderer.invoke("app:checkUpdate"),
  getAppVersion: () => import_electron.ipcRenderer.invoke("app:getVersion"),
  installAppUpdate: (downloadUrl) => import_electron.ipcRenderer.invoke("app:installUpdate", downloadUrl),
  migrateSingleInstall: (input) => import_electron.ipcRenderer.invoke("instances:migrateSingleInstall", input),
  onMigrateProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    import_electron.ipcRenderer.on("instances:migrate-progress", listener);
    return () => import_electron.ipcRenderer.removeListener("instances:migrate-progress", listener);
  }
};
import_electron.contextBridge.exposeInMainWorld("electronAPI", electronAPI);
