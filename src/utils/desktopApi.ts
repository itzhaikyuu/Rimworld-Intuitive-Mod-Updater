import type {
  AppConfig,
  BrowserTabBounds,
  BrowserTabEventPayload,
  CollabHistoryResult,
  ConfigUpdatePatch,
  DiskScannedMod,
  ModMetaMap,
  FcpCheckUpdatesResult,
  FcpReposResult,
  GameInstallDetection,
  ProvisionInstanceInput,
  RimPyDetectionStatus,
  RimSortDetectionStatus,
  SavedLoadOrder,
  LoadOrderHistoryEntry,
  SteamServiceStatus,
  StorageClearResult,
  StoragePruneResult,
  StorageUsageReport,
  WorkshopDependencyResolution,
  WorkshopItemDetails,
} from '../types/mods';
import type {
  ElectronAPI,
  FsBrowseResponse,
  InstanceTransferProgress,
  ResolvedModsFolderResponse,
  SettingsConflictInfo,
  SettingsConflictResult,
  SorterImportDetection,
  ModpackExportResult,
  ModpackInstallProgress,
  ModpackInstallResult,
  ModpackPreview,
  SorterDeleteResult,
  SorterImportResult,
  ReplacementSuggestionRow,
  TranslationCoverage,
  UnusedModsRemoval,
  UnusedModsScan,
} from '../types/electron';

export function extractWorkshopId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^\d{5,12}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(
    /steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/?\?(?:[^#]*&)?id=(\d{5,12})\b/i
  );
  if (match) {
    return match[1];
  }
  const generic = trimmed.match(/[?&]id=(\d{5,12})\b/);
  return generic ? generic[1] : null;
}

export const desktopApi = {
  isElectron(): boolean {
    return Boolean(window.electronAPI?.isElectron);
  },

  async getConfig(): Promise<AppConfig> {
    if (window.electronAPI) {
      return window.electronAPI.getConfig();
    }
    const res = await fetch('/api/config');
    if (!res.ok) throw new Error('Failed to load config');
    return res.json();
  },

  async saveConfig(patch: ConfigUpdatePatch) {
    if (window.electronAPI) {
      return window.electronAPI.saveConfig(patch);
    }
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save configuration.');
    return data;
  },

  /**
   * Steam's community site health. Only the desktop build can probe it, so the
   * browser preview reports nothing instead of inventing a status.
   */
  async checkSteamStatus(): Promise<SteamServiceStatus | null> {
    if (window.electronAPI?.checkSteamStatus) {
      return window.electronAPI.checkSteamStatus();
    }
    return null;
  },

  // Steam pages are Chromium views owned by the main process; the renderer
  // only places them on its browser pane.
  /** Opens a page, creating its view the first time. */
  async createBrowserTab(params: {
    tabId: string;
    url: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (!window.electronAPI?.createBrowserTab) {
      return { ok: false, error: 'Only the desktop app can show Steam pages.' };
    }
    return window.electronAPI.createBrowserTab(params);
  },
  /** Closes a page, which is what frees its Chromium renderer. */
  async closeBrowserTab(tabId: string): Promise<void> {
    if (!window.electronAPI?.closeBrowserTab) return;
    await window.electronAPI.closeBrowserTab(tabId);
  },
  async setActiveBrowserTab(tabId: string): Promise<void> {
    if (!window.electronAPI?.setActiveBrowserTab) return;
    await window.electronAPI.setActiveBrowserTab(tabId);
  },
  /** The pane's rectangle in window DIPs; 0x0 hides the page. */
  async setBrowserBounds(bounds: BrowserTabBounds): Promise<void> {
    if (!window.electronAPI?.setBrowserBounds) return;
    await window.electronAPI.setBrowserBounds(bounds);
  },
  async navigateBrowserTab(params: {
    tabId: string;
    url: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (!window.electronAPI?.navigateBrowserTab) {
      return { ok: false, error: 'Only the desktop app can show Steam pages.' };
    }
    return window.electronAPI.navigateBrowserTab(params);
  },
  async browserGoBack(tabId: string): Promise<boolean> {
    if (!window.electronAPI?.browserGoBack) return false;
    return window.electronAPI.browserGoBack(tabId);
  },
  async browserGoForward(tabId: string): Promise<boolean> {
    if (!window.electronAPI?.browserGoForward) return false;
    return window.electronAPI.browserGoForward(tabId);
  },
  async browserReload(tabId: string): Promise<void> {
    if (!window.electronAPI?.browserReload) return;
    await window.electronAPI.browserReload(tabId);
  },
  async browserStop(tabId: string): Promise<void> {
    if (!window.electronAPI?.browserStop) return;
    await window.electronAPI.browserStop(tabId);
  },
  onBrowserTabEvent(cb: (event: BrowserTabEventPayload) => void): () => void {
    return window.electronAPI?.onBrowserTabEvent?.(cb) ?? (() => {});
  },
  /** The window moved the pane; measure it again and send fresh bounds. */
  onBrowserRelayout(cb: () => void): () => void {
    return window.electronAPI?.onBrowserRelayout?.(cb) ?? (() => {});
  },
  /** Sets the Steam page size; the answer is the clamped value applied. */
  async setBrowserPageScale(scale: number): Promise<number> {
    if (!window.electronAPI?.setBrowserPageScale) return scale;
    return window.electronAPI.setBrowserPageScale(scale);
  },
  onBrowserPageScale(cb: (scale: number) => void): () => void {
    return window.electronAPI?.onBrowserPageScale?.(cb) ?? (() => {});
  },

  async selectDirectory(defaultPath?: string): Promise<string | null> {
    if (window.electronAPI) {
      return window.electronAPI.selectDirectory(defaultPath);
    }
    return null;
  },

  async selectSteamCmdFile(): Promise<string | null> {
    if (window.electronAPI) {
      return window.electronAPI.selectSteamCmdFile();
    }
    return null;
  },

  async selectRimWorldExe(): Promise<string | null> {
    if (window.electronAPI?.selectRimWorldExe) {
      return window.electronAPI.selectRimWorldExe();
    }
    return null;
  },

  async launchGame(args: string[]): Promise<{
    ok: boolean;
    exePath: string;
    args: string[];
    modsCopied?: number;
    modsFailed?: number;
    modsRemoved?: number;
  }> {
    if (!window.electronAPI?.launchGame) {
      throw new Error('Launching RimWorld requires Electron desktop mode.');
    }
    return window.electronAPI.launchGame(args);
  },

  /** Progress while mods are copied into the game's Mods folder pre-launch. */
  onGameModSync(
    cb: (event: {
      phase: 'scanning' | 'copying' | 'done';
      copied: number;
      total: number;
      current: string;
    }) => void
  ): () => void {
    if (!window.electronAPI?.onGameModSync) return () => {};
    return window.electronAPI.onGameModSync(cb);
  },

  async resolveModsFolder(
    selectedPath: string,
    options?: { persist?: boolean }
  ): Promise<ResolvedModsFolderResponse> {
    if (window.electronAPI) {
      return window.electronAPI.resolveModsFolder(selectedPath, options);
    }
    const res = await fetch('/api/mods-folder/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedPath, persist: options?.persist !== false }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Invalid directory selected.');
    return data;
  },

  async openFolder(target?: string) {
    if (window.electronAPI) {
      return window.electronAPI.openFolder(target);
    }
    const res = await fetch('/api/mods-folder/open', { method: 'POST' });
    return res.json();
  },

  /** Opens one mod's folder inside the active Mods folder. */
  async openModFolder(folderName: string) {
    if (window.electronAPI?.openModFolder) {
      return window.electronAPI.openModFolder(folderName);
    }
    return {
      ok: false,
      path: '',
      message: 'Only the desktop app can open mod folders.',
    };
  },

  async browseFs(dir?: string): Promise<FsBrowseResponse> {
    if (window.electronAPI) {
      return window.electronAPI.browseFs(dir);
    }
    const res = await fetch(
      `/api/fs/browse?dir=${encodeURIComponent(dir ?? '')}`
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to inspect directory.');
    return data;
  },

  async scanMods(): Promise<{
    modsFolderPath: string;
    gameVersion?: string;
    mods: DiskScannedMod[];
  }> {
    if (window.electronAPI) {
      return window.electronAPI.scanMods();
    }
    const res = await fetch('/api/mods/scan');
    if (!res.ok) throw new Error('Failed to scan mods folder');
    return res.json();
  },

  async enableDownloadedMods(input: {
    workshopIds: string[];
    modsFolderPath?: string;
    modsConfigPath?: string;
  }): Promise<{
    enabled: string[];
    failed: { workshopId: string; reason: string }[];
    configMissing: boolean;
  }> {
    if (!window.electronAPI?.enableDownloadedMods) {
      return {
        enabled: [],
        failed: (input.workshopIds ?? []).map((workshopId) => ({
          workshopId,
          reason: 'Desktop mode required',
        })),
        configMissing: false,
      };
    }
    return window.electronAPI.enableDownloadedMods(input);
  },

  async setModEnabled(
    packageId: string,
    enabled: boolean
  ): Promise<{ path: string; changed: boolean }> {
    if (window.electronAPI?.setModEnabled) {
      return window.electronAPI.setModEnabled(packageId, enabled);
    }
    throw new Error('Toggling mods requires Electron desktop mode.');
  },

  async getActiveModIds(): Promise<{
    path: string;
    found: boolean;
    ids: string[];
    signature: string;
  }> {
    if (window.electronAPI?.getActiveModIds) {
      return window.electronAPI.getActiveModIds();
    }
    return { path: '', found: false, ids: [], signature: '' };
  },

  /** Dry run: whether the list on disk matches what the sorter would write. */
  async checkLoadOrderSorted(): Promise<{ sorted: boolean; unplaced: number }> {
    if (!window.electronAPI?.checkLoadOrderSorted) {
      return { sorted: true, unplaced: 0 };
    }
    return window.electronAPI.checkLoadOrderSorted();
  },

  async sortModsLoadOrder(): Promise<{
    path: string;
    order: string[];
    unplaced: string[];
    warnings: string[];
  }> {
    if (!window.electronAPI?.sortModsLoadOrder) {
      throw new Error('Sorting requires Electron desktop mode.');
    }
    return window.electronAPI.sortModsLoadOrder();
  },

  /**
   * Moves one active mod by hand. The main process recomputes the order from
   * the file on disk, so a drag can never write a stale list.
   */
  async moveModInLoadOrder(input: {
    packageId: string;
    move: { direction: 'up' | 'down' } | { before: string } | { after: string };
  }): Promise<{ path: string; order: string[]; changed: boolean }> {
    if (!window.electronAPI?.moveModInLoadOrder) {
      throw new Error('Changing the load order requires Electron desktop mode.');
    }
    return window.electronAPI.moveModInLoadOrder(input);
  },

  /** Subscribes to outside changes in the Mods folder; returns the unsubscribe. */
  onModsFolderChanged(cb: () => void): () => void {
    if (!window.electronAPI?.onModsFolderChanged) return () => {};
    return window.electronAPI.onModsFolderChanged(cb);
  },

  /** User tags and notes, keyed by packageId. */
  async getModMeta(): Promise<ModMetaMap> {
    if (!window.electronAPI?.getModMeta) return {};
    return window.electronAPI.getModMeta();
  },

  async setModMeta(input: {
    packageId: string;
    tags?: string[];
    note?: string;
  }): Promise<ModMetaMap> {
    if (!window.electronAPI?.setModMeta) return {};
    return window.electronAPI.setModMeta(input);
  },

  /** Saved load orders for the active instance. */
  async listLoadOrders(): Promise<SavedLoadOrder[]> {
    if (!window.electronAPI?.listLoadOrders) return [];
    return window.electronAPI.listLoadOrders();
  },

  async saveLoadOrder(input: { name: string; ids: string[] }): Promise<SavedLoadOrder[]> {
    if (!window.electronAPI?.saveLoadOrder) {
      throw new Error('Saving a load order requires Electron desktop mode.');
    }
    return window.electronAPI.saveLoadOrder(input);
  },

  /** Automatic ModsConfig.xml snapshots for the active instance. */
  async listLoadOrderHistory(): Promise<LoadOrderHistoryEntry[]> {
    if (!window.electronAPI?.listLoadOrderHistory) {
      throw new Error('Load-order history requires Electron desktop mode.');
    }
    return window.electronAPI.listLoadOrderHistory();
  },

  async deleteLoadOrder(id: string): Promise<SavedLoadOrder[]> {
    if (!window.electronAPI?.deleteLoadOrder) {
      throw new Error('Deleting a load order requires Electron desktop mode.');
    }
    return window.electronAPI.deleteLoadOrder(id);
  },

  /** Read-only scan for textures shipped by more than one mod. */
  async scanTextureConflicts(): Promise<{
    conflicts: { path: string; mods: string[] }[];
    modsScanned: number;
    texturesScanned: number;
    truncated: boolean;
  }> {
    if (!window.electronAPI?.scanTextureConflicts) {
      throw new Error('Scanning textures requires Electron desktop mode.');
    }
    return window.electronAPI.scanTextureConflicts();
  },

  /** Read-only: one conflicting texture as a data URL for a preview. */
  async readTexturePreview(input: {
    folder: string;
    path: string;
  }): Promise<{
    dataUrl: string | null;
    ext: string;
    tooLarge: boolean;
    missing: boolean;
  }> {
    if (!window.electronAPI?.readTexturePreview) {
      throw new Error('Texture previews require Electron desktop mode.');
    }
    return window.electronAPI.readTexturePreview(input);
  },

  /** Counts what a batch texture conversion would touch, writing nothing. */
  async scanTexturesForOptimizer(input: {
    folders: string[];
    forceReencode?: boolean;
    maxSize?: number;
    scope?: 'all' | 'active';
  }): Promise<{
    files: number;
    pngBytes: number;
    existingDds: number;
    tooSmall: number;
    convertible: number;
  }> {
    if (!window.electronAPI?.scanTexturesForOptimizer) {
      throw new Error('Texture optimization requires Electron desktop mode.');
    }
    return window.electronAPI.scanTexturesForOptimizer(input);
  },

  /** Numbers from the last scan, kept until the next one or an optimize run. */
  async lastTextureOptimizerScan(): Promise<{
    scan: {
      files: number;
      pngBytes: number;
      existingDds: number;
      tooSmall: number;
      convertible: number;
    };
    scope: 'all' | 'active';
    maxSize: number;
    forceReencode: boolean;
    scannedAt: string;
  } | null> {
    if (!window.electronAPI?.lastTextureOptimizerScan) return null;
    return window.electronAPI.lastTextureOptimizerScan();
  },

  /** Converts PNG textures to DDS and records what it wrote. */
  async optimizeTextures(input: {
    folders: string[];
    forceReencode?: boolean;
    maxSize?: number;
    backupOriginals?: boolean;
  }): Promise<{
    converted: number;
    skipped: number;
    bytesBefore: number;
    bytesAfter: number;
    errors: string[];
  }> {
    if (!window.electronAPI?.optimizeTextures) {
      throw new Error('Texture optimization requires Electron desktop mode.');
    }
    return window.electronAPI.optimizeTextures(input);
  },

  /** Undoes the last run: deletes its DDS files, restores backups. */
  async rollbackTextureOptimization(): Promise<{
    removed: number;
    restored: number;
    errors: string[];
  }> {
    if (!window.electronAPI?.rollbackTextureOptimization) {
      throw new Error('Texture optimization requires Electron desktop mode.');
    }
    return window.electronAPI.rollbackTextureOptimization();
  },

  /** Moves RimWorld's TextureCache and ShaderCache to the Recycle Bin. */
  async resetGameTextureCache(): Promise<{
    moved: string[];
    errors: string[];
  }> {
    if (!window.electronAPI?.resetGameTextureCache) {
      throw new Error('Cache reset requires Electron desktop mode.');
    }
    return window.electronAPI.resetGameTextureCache();
  },

  /** Read-only text search across the installed mods. */
  async searchModsText(query: string): Promise<{
    query: string;
    matches: { folder: string; file: string; line: number; text: string }[];
    scannedFiles: number;
    truncated: boolean;
  }> {
    if (!window.electronAPI?.searchModsText) {
      throw new Error('Searching inside mods requires Electron desktop mode.');
    }
    return window.electronAPI.searchModsText(query);
  },

  /**
   * Writes a whole active list, used by undo/redo. Mods that are no longer
   * installed are dropped instead of being written back into the config.
   */
  async setLoadOrder(ids: string[]): Promise<{ path: string; order: string[] }> {
    if (!window.electronAPI?.setLoadOrder) {
      throw new Error('Changing the load order requires Electron desktop mode.');
    }
    return window.electronAPI.setLoadOrder(ids);
  },

  async deleteModFolder(folder: string): Promise<{ ok: boolean; removed: string }> {
    if (window.electronAPI) {
      return window.electronAPI.deleteModFolder(folder);
    }
    const res = await fetch(`/api/mods/${encodeURIComponent(folder)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to remove mod');
    return res.json();
  },

  /** Stops the SteamCMD run behind a queue item; the browser build has none. */
  async cancelWorkshopDownload(queueItemId: string): Promise<{ ok: boolean }> {
    if (window.electronAPI) {
      return window.electronAPI.cancelWorkshopDownload(queueItemId);
    }
    return { ok: false };
  },

  async fetchWorkshopDetails(workshopId: string): Promise<WorkshopItemDetails> {
    if (window.electronAPI) {
      return window.electronAPI.fetchWorkshopDetails(workshopId);
    }
    return {
      workshopId,
      title: `Workshop Mod ${workshopId}`,
      author: 'Steam Workshop',
      fileSizeLabel: 'SteamCMD',
      sizeMb: 1.0,
      requiredWorkshopIds: [],
      url: `https://steamcommunity.com/sharedfiles/filedetails/?id=${workshopId}`,
    };
  },

  async resolveWorkshopDependencies(
    workshopId: string
  ): Promise<WorkshopDependencyResolution> {
    if (window.electronAPI) {
      return window.electronAPI.resolveWorkshopDependencies(workshopId);
    }
    const details = await desktopApi.fetchWorkshopDetails(workshopId);
    return {
      rootItem: details,
      orderedDependencyIds: [],
      detailsById: { [workshopId]: details },
    };
  },

  async getFcpRepos(): Promise<FcpReposResult> {
    if (window.electronAPI) {
      return window.electronAPI.getFcpRepos();
    }
    const res = await fetch('/api/fcp/repos');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load FCP repositories.');
    return data;
  },

  async checkFcpUpdates(repos?: string[]): Promise<FcpCheckUpdatesResult> {
    if (window.electronAPI) {
      return window.electronAPI.checkFcpUpdates(repos);
    }
    const res = await fetch('/api/fcp/check-updates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repos }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Update check failed');
    return data;
  },

  async getEscpRepos(): Promise<FcpReposResult> {
    if (window.electronAPI) {
      return window.electronAPI.getEscpRepos();
    }
    throw new Error('ESCP requires Electron desktop mode.');
  },

  async getFcpHistory(repo: string): Promise<CollabHistoryResult> {
    if (window.electronAPI) {
      return window.electronAPI.getFcpHistory(repo);
    }
    throw new Error('FCP history requires Electron desktop mode.');
  },

  async getEscpHistory(repo: string): Promise<CollabHistoryResult> {
    if (window.electronAPI) {
      return window.electronAPI.getEscpHistory(repo);
    }
    throw new Error('ESCP history requires Electron desktop mode.');
  },

  async checkEscpUpdates(repos?: string[]): Promise<FcpCheckUpdatesResult> {
    if (window.electronAPI) {
      return window.electronAPI.checkEscpUpdates(repos);
    }
    throw new Error('ESCP requires Electron desktop mode.');
  },

  async listInstances() {
    if (window.electronAPI) {
      return window.electronAPI.listInstances();
    }
    return {
      instancesFolder: '',
      instanceMode: false,
      activeInstanceId: '',
      instances: [],
      activeInstance: null,
    };
  },

  async createInstance(input: {
    name: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
    setActive?: boolean;
  }) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.createInstance(input);
  },

  async updateInstance(input: {
    id: string;
    name?: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
  }) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.updateInstance(input);
  },

  async deleteInstance(id: string, options?: { deleteFolder?: boolean }) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.deleteInstance(id, options);
  },

  async backupInstance(id: string) {
    if (!window.electronAPI) {
      throw new Error('Instance backups require Electron desktop mode.');
    }
    return window.electronAPI.backupInstance(id);
  },

  async onInstanceTransferProgress(
    cb: (progress: InstanceTransferProgress) => void
  ): Promise<() => void> {
    const api: ElectronAPI | undefined = window.electronAPI;
    return api?.onInstanceTransferProgress(cb) ?? (() => {});
  },

  async listInstanceMods(id?: string) {
    if (!window.electronAPI) {
      return {
        ok: false,
        mods: [],
        error: 'Copying mods between instances requires Electron desktop mode.',
      };
    }
    return window.electronAPI.listInstanceMods(id);
  },

  async copyModsToInstance(payload: {
    targetInstanceId: string;
    sourceInstanceId?: string;
    folders: string[];
    enableInConfig?: boolean;
  }) {
    if (!window.electronAPI) {
      return {
        ok: false,
        copied: [],
        skipped: [],
        failed: [],
        activated: [],
        error: 'Copying mods between instances requires Electron desktop mode.',
      };
    }
    return window.electronAPI.copyModsToInstance(payload);
  },

  async cloneInstance(id: string, name?: string) {
    if (!window.electronAPI) {
      throw new Error('Instance cloning requires Electron desktop mode.');
    }
    return window.electronAPI.cloneInstance(id, name);
  },

  async listInstanceBackups() {
    if (!window.electronAPI) return [];
    return window.electronAPI.listInstanceBackups();
  },

  async restoreInstanceBackup(payload?: {
    archivePath?: string;
    instanceId?: string;
  }) {
    if (!window.electronAPI) {
      throw new Error('Restoring instances requires Electron desktop mode.');
    }
    return window.electronAPI.restoreInstanceBackup(payload);
  },

  async openInstanceBackupsFolder() {
    if (!window.electronAPI) {
      throw new Error('Instance backups require Electron desktop mode.');
    }
    return window.electronAPI.openInstanceBackupsFolder();
  },

  async readGameLog() {
    if (!window.electronAPI) {
      return {
        path: '',
        exists: false,
        sizeBytes: 0,
        modifiedAt: '',
        lines: [] as string[],
        truncated: false,
      };
    }
    return window.electronAPI.readGameLog();
  },

  async listModBackups() {
    if (!window.electronAPI) return [];
    return window.electronAPI.listModBackups();
  },

  /** Disk held by the app's own folders: backups, staging, textures. */
  async readStorageUsage(): Promise<StorageUsageReport> {
    if (!window.electronAPI?.readStorageUsage) {
      return { areas: [], totalBytes: 0 };
    }
    return window.electronAPI.readStorageUsage();
  },

  async clearStorageArea(key: string): Promise<StorageClearResult> {
    if (!window.electronAPI?.clearStorageArea) {
      return { ok: false, freedBytes: 0, error: 'Desktop mode only.' };
    }
    return window.electronAPI.clearStorageArea(key);
  },

  async pruneModBackups(keep: number): Promise<StoragePruneResult> {
    if (!window.electronAPI?.pruneModBackups) {
      return { removed: 0, freedBytes: 0 };
    }
    return window.electronAPI.pruneModBackups(keep);
  },

  async restoreModBackup(backupName: string) {
    if (!window.electronAPI) {
      throw new Error('Restoring a mod backup requires desktop mode.');
    }
    return window.electronAPI.restoreModBackup(backupName);
  },

  async listSaves() {
    if (!window.electronAPI) return { savesDir: '', saves: [] };
    return window.electronAPI.listSaves();
  },

  async compareSave(saveName: string) {
    if (!window.electronAPI) {
      throw new Error('Comparing a save requires desktop mode.');
    }
    return window.electronAPI.compareSave(saveName);
  },

  async applySaveModList(packageIds: string[]) {
    if (!window.electronAPI) {
      throw new Error('Changing the load order requires desktop mode.');
    }
    return window.electronAPI.applySaveModList(packageIds);
  },

  async checkLoadOrder() {
    if (!window.electronAPI) return [];
    return window.electronAPI.checkLoadOrder();
  },

  async findReplacements(): Promise<ReplacementSuggestionRow[]> {
    if (!window.electronAPI?.findReplacements) return [];
    return window.electronAPI.findReplacements();
  },

  /** True while RimWorld is open; false when the check is unavailable. */
  async isGameRunning(): Promise<boolean> {
    try {
      const result = await window.electronAPI?.isGameRunning?.();
      return Boolean(result?.running);
    } catch {
      return false;
    }
  },

  async getTranslationCoverage(language: string): Promise<TranslationCoverage> {
    const empty: TranslationCoverage = {
      language,
      total: 0,
      translated: 0,
      rows: [],
    };
    if (!window.electronAPI?.getTranslationCoverage) return empty;
    return window.electronAPI.getTranslationCoverage(language);
  },

  async quarantineOrphanConfigs(input: { configDir: string; files: string[] }) {
    if (!window.electronAPI) {
      return { moved: [], error: 'Moving settings files requires desktop mode.' };
    }
    return window.electronAPI.quarantineOrphanConfigs(input);
  },

  async setActiveInstance(id: string) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.setActiveInstance(id);
  },

  async detectRimSort(): Promise<RimSortDetectionStatus> {
    if (!window.electronAPI) {
      return {
        present: false,
        initialized: false,
        dataDir: '',
        settingsJsonPath: '',
        instancesDir: '',
        executablePath: null,
        isRunning: false,
      };
    }
    return window.electronAPI.detectRimSort();
  },

  async closeRimSort(): Promise<{ closed: boolean; error?: string }> {
    if (!window.electronAPI?.closeRimSort) {
      return { closed: false, error: 'Desktop mode required.' };
    }
    return window.electronAPI.closeRimSort();
  },

  async launchRimSort(
    executablePath?: string | null
  ): Promise<{ launched: boolean; error?: string }> {
    if (!window.electronAPI?.launchRimSort) {
      return { launched: false, error: 'Desktop mode required.' };
    }
    return window.electronAPI.launchRimSort(executablePath);
  },

  async provisionInstance(input: ProvisionInstanceInput) {
    if (!window.electronAPI) {
      throw new Error('Instance provisioning requires Electron desktop mode.');
    }
    return window.electronAPI.provisionInstance(input);
  },

  async syncInstanceToRimSort(id: string) {
    if (!window.electronAPI) {
      throw new Error('RimSort sync requires Electron desktop mode.');
    }
    return window.electronAPI.syncInstanceToRimSort(id);
  },

  async checkWorkshopUpdates(workshopIds: string[]) {
    if (!window.electronAPI) {
      return {};
    }
    return window.electronAPI.checkWorkshopUpdates(workshopIds);
  },

  async detectRimPy(): Promise<RimPyDetectionStatus> {
    if (!window.electronAPI) {
      return {
        present: false,
        installed: false,
        initialized: false,
        dataDir: '',
        configIniPath: '',
        executablePath: null,
        isRunning: false,
      };
    }
    return window.electronAPI.detectRimPy();
  },

  async syncInstanceToRimPy(id: string) {
    if (!window.electronAPI) {
      throw new Error('RimPy sync requires Electron desktop mode.');
    }
    return window.electronAPI.syncInstanceToRimPy(id);
  },

  async checkAppUpdate() {
    if (!window.electronAPI) {
      return {
        updateAvailable: false,
        currentVersion: '1.0.0',
        latestVersion: '1.0.0',
        releaseName: '',
        downloadUrl: null,
        releaseUrl: '',
        releaseNotes: '',
        releasePublishedAt: '',
      };
    }
    return window.electronAPI.checkAppUpdate();
  },

  async getAppVersion(): Promise<string | null> {
    if (window.electronAPI?.getAppVersion) {
      return window.electronAPI.getAppVersion();
    }
    return null;
  },

  async getScenariosRestored(): Promise<{ instances: number; files: number }> {
    if (window.electronAPI?.getScenariosRestored) {
      return window.electronAPI.getScenariosRestored();
    }
    return { instances: 0, files: 0 };
  },

  async getLegacyMigrationInfo(): Promise<{
    migratedFolders: number;
    repairedPaths: number;
    importedWindowsPaths?: number;
  }> {
    if (window.electronAPI?.getLegacyMigrationInfo) {
      return window.electronAPI.getLegacyMigrationInfo();
    }
    return { migratedFolders: 0, repairedPaths: 0, importedWindowsPaths: 0 };
  },

  /** RimSort/RimPy setups that could be copied into a RIMU instance. */
  async detectSorterImport(): Promise<SorterImportDetection> {
    if (window.electronAPI?.detectSorterImport) {
      return window.electronAPI.detectSorterImport();
    }
          return {
        rimSortPresent: false,
        rimPyPresent: false,
        candidates: [],
        alreadyImported: 0,
        oldInstances: [],
        rimPyNote: '',
      };
  },

  /** On-disk size of each mod folder, for rows Steam has no size for. */
  async getModFolderSizes(): Promise<
    Record<string, { label: string; mb: number }>
  > {
    if (window.electronAPI?.getModFolderSizes) {
      return window.electronAPI.getModFolderSizes();
    }
    return {};
  },

  /** Finds a RimWorld install, including non-Steam (registry/GOG) ones. */
  async detectGameInstall(): Promise<GameInstallDetection | null> {
    if (window.electronAPI?.detectGameInstall) {
      return window.electronAPI.detectGameInstall();
    }
    return null;
  },

  /** How many mod folders sit at the top of a path, for the setup warning. */
  async countModsInFolder(
    dir: string
  ): Promise<{ ok: boolean; count: number; error?: string }> {
    if (window.electronAPI?.countModsInFolder) {
      return window.electronAPI.countModsInFolder(dir);
    }
    return { ok: false, count: 0, error: 'Only the desktop app can read folders.' };
  },

  /** Whether a path points at a file, used to catch a typo before setup ends. */
  async checkRimWorldExePath(
    target: string
  ): Promise<{ ok: boolean; exists?: boolean; isFile?: boolean; message?: string }> {
    if (window.electronAPI?.checkRimWorldExePath) {
      return window.electronAPI.checkRimWorldExePath(target);
    }
    return { ok: false, message: 'Only the desktop app can read files.' };
  },

  async importSorterSetup(names: string[]): Promise<SorterImportResult> {
    if (window.electronAPI?.importSorterSetup) {
      return window.electronAPI.importSorterSetup(names);
    }
    return {
      imported: [],
      failed: names.map((name) => ({
        name,
        mods: 0,
        error: 'Only the desktop app can import another sorter\u2019s setup.',
      })),
    };
  },

  /** Mods in the game Mods folder that no instance loads. */
  async listUnusedGameMods(): Promise<UnusedModsScan> {
    if (window.electronAPI?.listUnusedGameMods) {
      return window.electronAPI.listUnusedGameMods();
    }
    throw new Error('Only the desktop app can scan the game Mods folder.');
  },

  /** Moves the given unused mod folders aside; nothing is deleted. */
  async removeUnusedGameMods(paths: string[]): Promise<UnusedModsRemoval> {
    if (window.electronAPI?.removeUnusedGameMods) {
      return window.electronAPI.removeUnusedGameMods(paths);
    }
    throw new Error('Only the desktop app can move mod folders.');
  },

  /** Per-mod progress while copying another sorter's setup into RIMU. */
  onSorterImportProgress(
    cb: (event: { percent: number; label: string }) => void
  ): () => void {
    return window.electronAPI?.onSorterImportProgress?.(cb) ?? (() => {});
  },

  /** Writes an instance as a `.rimu-modpack` file (Workshop ids + load order). */
  async exportInstanceModpack(
    instanceId: string
  ): Promise<ModpackExportResult> {
    if (!window.electronAPI?.exportInstanceModpack) {
      return { ok: false, error: 'Only the desktop app can export modpacks.' };
    }
    return window.electronAPI.exportInstanceModpack(instanceId);
  },

  /** Asks for a modpack file and reads it without installing anything. */
  async pickModpackFile(): Promise<ModpackPreview> {
    if (!window.electronAPI?.pickModpackFile) {
      return { ok: false, error: 'Only the desktop app can import modpacks.' };
    }
    return window.electronAPI.pickModpackFile();
  },

  /** Saves a merged modpack built in the compare dialog. */
  async saveMergedModpack(pack: unknown): Promise<{
    ok: boolean;
    path?: string;
    canceled?: boolean;
    error?: string;
  }> {
    if (!window.electronAPI?.saveMergedModpack) {
      return { ok: false, error: 'Only the desktop app can save modpacks.' };
    }
    return window.electronAPI.saveMergedModpack(pack);
  },

  /** The shared list published by the configured registry repository. */
  async listSharedModpacks(): Promise<{
    ok: boolean;
    repo?: string;
    /** When the index was built; a later vote is not counted in it yet. */
    updatedAt?: string;
    entries: {
      name: string;
      author: string;
      version: string;
      gameVersion: string;
      description: string;
      mods: number;
      file: string;
      url: string;
      updatedAt: string;
      issue: number;
      up: number;
      down: number;
      /** Inline picture, when the index or the pack carries one. */
      thumbnail?: string;
    }[];
    error?: string;
  }> {
    if (!window.electronAPI?.listSharedModpacks) {
      return {
        ok: false,
        entries: [],
        error: 'The shared list needs the desktop app.',
      };
    }
    return window.electronAPI.listSharedModpacks();
  },

  /** What this instance posted to the shared list, if anything. */
  async sharedSubmission(instanceId: string): Promise<{
    repo: string;
    gistId: string;
    file: string;
    gistUrl: string;
    at: string;
  } | null> {
    if (!window.electronAPI?.sharedSubmission) return null;
    return window.electronAPI.sharedSubmission(instanceId);
  },

  /** Re-uploads the instance into its gist and asks the list to rebuild it. */
  async updateSharedSubmission(instanceId: string): Promise<{
    ok: boolean;
    issueUrl?: string;
    code?: string;
    error?: string;
  }> {
    if (!window.electronAPI?.updateSharedSubmission) {
      return { ok: false, error: 'Only the desktop app can update a shared pack.' };
    }
    return window.electronAPI.updateSharedSubmission(instanceId);
  },

  /** Asks the shared list to take this instance's pack down. */
  async removeSharedSubmission(instanceId: string): Promise<{
    ok: boolean;
    issueUrl?: string;
    code?: string;
    error?: string;
  }> {
    if (!window.electronAPI?.removeSharedSubmission) {
      return { ok: false, error: 'Only the desktop app can remove a shared pack.' };
    }
    return window.electronAPI.removeSharedSubmission(instanceId);
  },

  /**
   * Counts and this account's own vote for the given issues. One request per
   * issue, so a long list is trimmed by the caller.
   */
  async sharedVotes(issues: number[]): Promise<{
    ok: boolean;
    votes?: Record<number, { up: number; down: number; myVote: 1 | -1 | 0 }>;
    note?: string;
    error?: string;
  }> {
    if (!window.electronAPI?.sharedVotes) {
      return { ok: false, error: 'Only the desktop app can read votes.' };
    }
    return window.electronAPI.sharedVotes(issues);
  },

  /** Casts this account's vote on a shared pack, through its issue reaction. */
  async voteSharedModpack(input: {
    issue: number;
    value: 1 | -1 | 0;
  }): Promise<{
    ok: boolean;
    up?: number;
    down?: number;
    myVote?: 1 | -1 | 0;
    error?: string;
  }> {
    if (!window.electronAPI?.voteSharedModpack) {
      return { ok: false, error: 'Voting needs the desktop app.' };
    }
    return window.electronAPI.voteSharedModpack(input);
  },

  /**
   * Uploads an instance's mod list to a paste host and returns the link.
   * An unchanged list keeps the link it was already given; `force` makes a new
   * paste.
   */
  async shareModpack(
    instanceId: string,
    force = false
  ): Promise<{
    ok: boolean;
    url?: string;
    reused?: boolean;
    changed?: boolean;
    error?: string;
  }> {
    if (!window.electronAPI?.shareModpack) {
      return { ok: false, error: 'Only the desktop app can share a mod list.' };
    }
    return window.electronAPI.shareModpack(instanceId, force);
  },

  /** Description and picture read from one pack's own document. */
  async fetchPackInfo(url: string): Promise<{
    ok: boolean;
    description?: string;
    thumbnail?: string;
  }> {
    if (!window.electronAPI?.packInfo) return { ok: false };
    return window.electronAPI.packInfo(url);
  },

  /** Description and picture the author gave this instance's shared list. */
  async readModpackExtra(
    instanceId: string
  ): Promise<{ description: string; thumbnail: string }> {
    if (!window.electronAPI?.readModpackExtra) {
      return { description: '', thumbnail: '' };
    }
    return window.electronAPI.readModpackExtra(instanceId);
  },

  async saveModpackExtra(
    instanceId: string,
    extra: { description?: string; thumbnail?: string }
  ): Promise<{ description: string; thumbnail: string }> {
    if (!window.electronAPI?.saveModpackExtra) {
      return { description: extra.description ?? '', thumbnail: extra.thumbnail ?? '' };
    }
    return window.electronAPI.saveModpackExtra(instanceId, extra);
  },

  /**
   * Posts a list to the shared list: a secret gist under the user's account,
   * then the submission issue filled in with the gist's address.
   */
  async submitModpackToRegistry(
    instanceId: string,
    repo: string
  ): Promise<{
    ok: boolean;
    issueUrl?: string;
    gistUrl?: string;
    error?: string;
    code?: string;
  }> {
    if (!window.electronAPI?.submitModpackToRegistry) {
      return {
        ok: false,
        error: 'Only the desktop app can post to the shared list.',
      };
    }
    return window.electronAPI.submitModpackToRegistry(instanceId, repo);
  },

  /** Reads a mod list someone shared as a link. */
  async fetchModpackLink(url: string): Promise<ModpackPreview> {
    if (!window.electronAPI?.fetchModpackLink) {
      return { ok: false, error: 'Only the desktop app can open a shared list.' };
    }
    return window.electronAPI.fetchModpackLink(url);
  },

  /** Pack mods that FCP/ESCP publish on GitHub, keyed by package id. */
  async collabAvailability(
    mods: { name: string; packageId: string }[]
  ): Promise<{
    ok: boolean;
    matches: Record<string, { project: string; repo: string }>;
    error?: string;
  }> {
    if (!window.electronAPI?.collabAvailability) {
      return { ok: false, matches: {} };
    }
    return window.electronAPI.collabAvailability(mods);
  },

  /** "1.6.4109 rev435" for the installed game, or '' when unknown. */
  async getInstalledGameVersion(): Promise<string> {
    if (!window.electronAPI?.getInstalledGameVersion) return '';
    try {
      return await window.electronAPI.getInstalledGameVersion();
    } catch {
      return '';
    }
  },

  /** Collection members plus missing dependencies, dependencies first. */
  async planWorkshopCollection(workshopId: string): Promise<{
    collectionId: string;
    title: string;
    memberIds: string[];
    orderedIds: string[];
    names: Record<string, string>;
  }> {
    const empty = {
      collectionId: workshopId,
      title: '',
      memberIds: [] as string[],
      orderedIds: [] as string[],
      names: {} as Record<string, string>,
    };
    if (!window.electronAPI?.planWorkshopCollection) return empty;
    return window.electronAPI.planWorkshopCollection(workshopId);
  },

  async installModpack(input: {
    importId: string;
    filePath: string;
    importCurrentSetup?: boolean;
    copyFromModsFolder?: string;
  }): Promise<ModpackInstallResult> {
    if (!window.electronAPI?.installModpack) {
      return { ok: false, error: 'Only the desktop app can install modpacks.' };
    }
    return window.electronAPI.installModpack(input);
  },

  /** Copies the out-of-date mods a modpack import held back. */
  async copyHeldBackMods(input: {
    instanceId: string;
    sourceFolder: string;
    folders: string[];
  }): Promise<{ copied: number; failed: { folder: string; error: string }[] }> {
    if (!window.electronAPI?.copyHeldBackMods) {
      return {
        copied: 0,
        failed: input.folders.map((folder) => ({
          folder,
          error: 'Only the desktop app can copy mod folders.',
        })),
      };
    }
    return window.electronAPI.copyHeldBackMods(input);
  },

  async cancelModpackInstall(importId: string): Promise<{ ok: boolean }> {
    if (!window.electronAPI?.cancelModpackInstall) return { ok: false };
    return window.electronAPI.cancelModpackInstall(importId);
  },

  onModpackProgress(
    cb: (event: ModpackInstallProgress) => void
  ): () => void {
    return window.electronAPI?.onModpackProgress?.(cb) ?? (() => {});
  },

  /** Deletes old RimSort instance folders after the user confirms it. */
  async deleteSorterInstances(paths: string[]): Promise<SorterDeleteResult> {
    if (window.electronAPI?.deleteSorterInstances) {
      return window.electronAPI.deleteSorterInstances(paths);
    }
    return {
      deleted: [],
      failed: paths.map((p) => ({
        path: p,
        error: 'Only the desktop app can delete folders.',
      })),
    };
  },

  /** Both settings folders hold their own config; the app asks which to keep. */
  async getSettingsConflict(): Promise<SettingsConflictInfo> {
    if (window.electronAPI?.getSettingsConflict) {
      return window.electronAPI.getSettingsConflict();
    }
    return { active: false };
  },

  async resolveSettingsConflict(
    choice: 'source' | 'target'
  ): Promise<SettingsConflictResult> {
    if (window.electronAPI?.resolveSettingsConflict) {
      return window.electronAPI.resolveSettingsConflict(choice);
    }
    return { ok: false, error: 'Only the desktop app can change settings folders.' };
  },

  async installAppUpdate(downloadUrl: string) {
    if (!window.electronAPI) {
      throw new Error('Auto-update requires Electron desktop mode.');
    }
    return window.electronAPI.installAppUpdate(downloadUrl);
  },

  async migrateSingleInstall(input?: {
    name?: string;
    backend?: 'auto' | 'rimsort' | 'rimpy' | 'standalone';
  }) {
    if (!window.electronAPI) {
      throw new Error('Migration requires Electron desktop mode.');
    }
    return window.electronAPI.migrateSingleInstall(input);
  },

  onMigrateProgress(cb: (ev: { percent: number; label: string }) => void) {
    if (!window.electronAPI?.onMigrateProgress) {
      return () => {};
    }
    return window.electronAPI.onMigrateProgress(cb);
  },
};
