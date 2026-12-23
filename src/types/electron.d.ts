
/** User tags and a private note for one mod. */
export interface ModMetaEntry {
  tags: string[];
  note: string;
  updatedAt: string;
}

export type ModMetaMap = Record<string, ModMetaEntry>;

/** One automatic ModsConfig.xml snapshot, kept for recovery. */
export interface LoadOrderHistoryEntry {
  id: string;
  createdAt: string;
  ids: string[];
}

/** A named snapshot of one instance's active load order. */
export interface SavedLoadOrder {
  id: string;
  name: string;
  instanceId: string;
  ids: string[];
  createdAt: string;
}

export interface InstanceTransferProgress {
  key: string;
  phase: 'preparing' | 'writing' | 'reading' | 'copying' | 'done';
  /** -1 means "working, size unknown" (show an indeterminate state). */
  percent: number;
  detail: string;
}

/** One RimSort instance that can be copied into RIMU. */
export interface SorterImportCandidate {
  id: string;
  name: string;
  modsFolder: string;
  instanceRoot: string;
  /** Where that instance keeps Saves/Config, when the other app records it. */
  saveDataFolder: string;
  /** Config folder to copy the load order from when there is no SaveData. */
  configFolder: string;
  modCount: number;
  hasSaves: boolean;
  hasScenarios: boolean;
  hasConfig: boolean;
}

/** An old sorter instance folder that can be removed after importing it. */
export interface SorterOldInstance {
  name: string;
  path: string;
  /** RIMU instance that still uses this folder, so it must not be deleted. */
  inUseBy?: string;
}

export interface SorterImportDetection {
  rimSortPresent: boolean;
  rimPyPresent: boolean;
  candidates: SorterImportCandidate[];
  /** RimSort instances RIMU already set up, so they aren't offered twice. */
  alreadyImported: number;
  /** RimSort instance folders that can be deleted once imported. */
  oldInstances: SorterOldInstance[];
  /** Why RimPy has nothing to delete, shown in the confirmation dialog. */
  rimPyNote: string;
}

export interface SorterDeleteResult {
  deleted: string[];
  failed: { path: string; error: string }[];
}

/** A mod sitting in the game's Mods folder that no instance loads. */
export interface UnusedGameMod {
  folder: string;
  path: string;
  packageId: string;
  name: string;
}

export interface UnusedModsScan {
  gameModsFolder: string;
  mods: UnusedGameMod[];
  keptCount: number;
}

export interface UnusedModsRemoval {
  gameModsFolder: string;
  trashFolder: string;
  moved: UnusedGameMod[];
  failed: { path: string; error: string }[];
}

/** A `.rimu-modpack` document: Workshop ids and a load order, never binaries. */
export interface ModpackSummary {
  schema: string;
  id: string;
  name: string;
  version: string;
  gameVersion: string;
  description: string;
  author: string;
  mods: { workshopId: string; packageId: string; name: string }[];
  loadOrder: string[];
  createdAt: string;
  updatedAt: string;
  /** Mod settings XML files carried inside the pack. */
  settings?: { name: string; content: string }[];
}

export interface ModpackExportResult {
  ok: boolean;
  path?: string;
  mods?: number;
  settings?: number;
  canceled?: boolean;
  error?: string;
}

export interface ModpackPreview {
  ok: boolean;
  path?: string;
  pack?: ModpackSummary;
  canceled?: boolean;
  error?: string;
}

export interface ModpackInstallProgress {
  importId: string;
  phase: 'preparing' | 'downloading' | 'finishing';
  index: number;
  total: number;
  percent: number;
  modName?: string;
  log?: string;
}

/** A copy the import refused to reuse because it is out of date. */
export interface ModpackOutOfDateMod {
  name: string;
  folder: string;
  packageId: string;
  /** Newest RimWorld line that copy declares, e.g. "1.5". */
  declared: string;
}

export interface ModpackInstallResult {
  /** Mods the pack lists without a Workshop id that had no copy to reuse. */
  notOnWorkshop?: { name: string; packageId: string }[];
  ok: boolean;
  instanceId?: string;
  instanceName?: string;
  installed?: number;
  skipped?: number;
  /** Mods copied from an existing instance instead of downloaded. */
  copied?: number;
  /** Copies held back because they are too old for the pack's game line. */
  outOfDate?: ModpackOutOfDateMod[];
  /** Mod settings XML files written into the new instance. */
  settings?: number;
  failed?: { name: string; error: string }[];
  cancelled?: boolean;
  warning?: string;
  importedSetupName?: string;
  error?: string;
}

export interface SorterImportOutcome {
  name: string;
  mods: number;
  instanceId?: string;
  error?: string;
}

export interface SorterImportResult {
  imported: SorterImportOutcome[];
  failed: SorterImportOutcome[];
}

/**
 * Two settings folders exist and each holds its own config. Answered in the app
 * instead of a separate window, and only one folder survives the answer.
 */
export type SettingsConflictInfo =
  | { active: false }
  | { active: true; from: string; to: string; attempts: number };

export type SettingsConflictResult =
  | { ok: true; restarting: boolean; kept: 'older' | 'current' }
  | { ok: false; error: string };

export interface CopyableInstanceMod {
  folder: string;
  name: string;
  packageId: string;
}

export interface CopyableInstanceModsResult {
  ok: boolean;
  mods: CopyableInstanceMod[];
  error?: string;
}

export interface CopyInstanceModsResult {
  ok: boolean;
  copied: string[];
  skipped: string[];
  failed: { folder: string; error: string }[];
  activated: string[];
  activationError?: string;
  error?: string;
}

export interface InstanceBackupEntry {
  path: string;
  fileName: string;
  backupName: string;
  createdAt: string;
  sizeMb: number;
  instanceId: string | null;
  instanceName: string | null;
}

export interface InstanceTransferResult {
  ok: boolean;
  canceled?: boolean;
  instanceName?: string;
  instance?: GameInstance;
  instances?: GameInstance[];
  activeInstanceId?: string;
  error?: string;
}

import type {
  AboutDependency,
  AppConfig,
  BrowserTabBounds,
  BrowserTabEventPayload,
  CollabHistoryResult,
  ConfigUpdatePatch,
  DiagnosticsReport,
  DiskScannedMod,
  FcpCheckUpdatesResult,
  FcpGitStreamEvent,
  FcpReposResult,
  GameInstance,
  GameInstallDetection,
  GithubModEntry,
  GithubRepoLookupResult,
  MemoryPressureEvent,
  ModInstallResult,
  ProvisionInstanceInput,
  ProvisionInstanceResult,
  RimPyDetectionStatus,
  RimPySyncStatus,
  RimSortDetectionStatus,
  RimSortRegistrationStatus,
  SteamCmdDownloadProgressEvent,
  SteamCmdDownloadResult,
  SteamCmdSetupEvent,
  SteamServiceStatus,
  StorageClearResult,
  StoragePruneResult,
  StorageUsageReport,
  WorkshopDependencyResolution,
  WorkshopItemDetails,
} from './mods';

export interface ResolvedModsFolderResponse {
  resolvedPath: string;
  autoResolvedFromExe: boolean;
  createdModsDir: boolean;
  config: AppConfig;
}

export interface FsBrowseResponse {
  currentDir: string;
  parentDir: string | null;
  hasRimWorldExe: boolean;
  directories: { name: string; path: string }[];
  quickPaths: { label: string; path: string }[];
}

export interface ContextDownloadPayload {
  workshopId: string;
  url?: string;
  action: 'download' | 'open-tab';
}

export interface ModBackupRow {
  name: string;
  modId: string;
  takenAt: string;
}

export interface SaveFileRow {
  name: string;
  modifiedAt: string;
  sizeBytes: number;
}

export interface SaveFileMods {
  colonyName: string;
  gameVersion: string;
  packageIds: string[];
  workshopIds: string[];
}

export interface SaveComparisonResult {
  save: SaveFileMods;
  comparison: {
    missing: string[];
    inactive: string[];
    extraActive: string[];
    orderChanged: string[];
  };
}

export interface LoadOrderViolationRow {
  kind: string;
  severity: 'error' | 'warning';
  packageId: string;
  name: string;
  detail: string;
  /** For dependency findings: the dependency's package id. */
  relatedPackageId?: string;
}

/** One installed mod that the community replacement list marks as replaced. */
export interface ReplacementSuggestionRow {
  installedFolder: string;
  installedName: string;
  installedPackageId: string;
  installedWorkshopId: string;
  enabled: boolean;
  replacementName: string;
  replacementAuthor: string;
  replacementPackageId: string;
  replacementWorkshopId: string;
  replacementVersions: string[];
  /** The replacement's folder is already in the Mods folder. */
  alreadyInstalled: boolean;
}

/** One installed mod's translation folders for the chosen language. */
export interface TranslationCoverageRow {
  folder: string;
  name: string;
  packageId: string;
  enabled: boolean;
  /** Language folders the mod ships, e.g. `English`, `Russian`. */
  languages: string[];
  hasLanguage: boolean;
}

export interface TranslationCoverage {
  language: string;
  total: number;
  translated: number;
  rows: TranslationCoverageRow[];
}

export interface ElectronAPI {
  isElectron: boolean;
  /** `process.platform` of the desktop app, used for OS-specific path text. */
  platform?: 'win32' | 'darwin' | 'linux' | string;
  getConfig: () => Promise<AppConfig>;
  saveConfig: (patch: ConfigUpdatePatch) => Promise<AppConfig & {
    autoResolvedFromExe?: boolean;
    createdModsDir?: boolean;
  }>;
  selectDirectory: (defaultPath?: string) => Promise<string | null>;
  selectSteamCmdFile: () => Promise<string | null>;
  selectModsConfigFile: (defaultPath?: string) => Promise<string | null>;
  selectRimWorldExe: () => Promise<string | null>;
  launchGame: (args: string[]) => Promise<{
    ok: boolean;
    exePath: string;
    args: string[];
    modsCopied?: number;
    modsFailed?: number;
    modsRemoved?: number;
  }>;
  onGameModSync: (
    cb: (event: {
      phase: 'scanning' | 'copying' | 'done';
      copied: number;
      total: number;
      current: string;
    }) => void
  ) => () => void;
  resolveModsFolder: (
    selectedPath: string,
    options?: { persist?: boolean }
  ) => Promise<ResolvedModsFolderResponse>;
  openFolder: (target?: string) => Promise<{ ok: boolean; path: string; message: string }>;
  /** Opens one mod's folder inside the active Mods folder, by folder name. */
  openModFolder: (
    folderName: string
  ) => Promise<{ ok: boolean; path: string; message: string }>;
  browseFs: (dir?: string) => Promise<FsBrowseResponse>;
  scanMods: () => Promise<{
    modsFolderPath: string;
    /** First line of RimWorld's Version.txt, e.g. "1.7.2610 rev1". */
    gameVersion?: string;
    mods: DiskScannedMod[];
  }>;
  deleteModFolder: (folder: string) => Promise<{ ok: boolean; removed: string }>;
  cancelWorkshopDownload: (queueItemId: string) => Promise<{ ok: boolean }>;
  enableDownloadedMods: (input: {
    workshopIds: string[];
    modsFolderPath?: string;
    modsConfigPath?: string;
  }) => Promise<{
    enabled: string[];
    failed: { workshopId: string; reason: string }[];
    configMissing: boolean;
  }>;
  setModEnabled: (
    packageId: string,
    enabled: boolean
  ) => Promise<{ path: string; changed: boolean }>;
  getActiveModIds: () => Promise<{
    path: string;
    found: boolean;
    ids: string[];
    signature: string;
  }>;
  /** Recolors the window buttons drawn over the app's top bar. */
  setTitleBarOverlay: (colors: {
    color?: string;
    symbolColor?: string;
  }) => Promise<{ ok: boolean }>;
  /** Dry run: whether the list on disk matches what the sorter would write. */
  checkLoadOrderSorted: () => Promise<{ sorted: boolean; unplaced: number }>;
  sortModsLoadOrder: () => Promise<{
    path: string;
    order: string[];
    unplaced: string[];
    warnings: string[];
  }>;
  /** Fires when the Mods folder changes outside RIMU. */
  onModsFolderChanged: (cb: () => void) => () => void;
  /** User tags and notes, keyed by packageId. */
  getModMeta: () => Promise<ModMetaMap>;
  setModMeta: (input: {
    packageId: string;
    tags?: string[];
    note?: string;
  }) => Promise<ModMetaMap>;
  /** Saved load orders for the active instance. */
  listLoadOrders: () => Promise<SavedLoadOrder[]>;
  /** Automatic ModsConfig.xml snapshots, newest first. */
  listLoadOrderHistory: () => Promise<LoadOrderHistoryEntry[]>;
  saveLoadOrder: (input: { name: string; ids: string[] }) => Promise<SavedLoadOrder[]>;
  deleteLoadOrder: (id: string) => Promise<SavedLoadOrder[]>;
  /** Read-only scan for textures shipped by more than one mod. */
  scanTextureConflicts: () => Promise<{
    conflicts: { path: string; mods: string[] }[];
    modsScanned: number;
    texturesScanned: number;
    truncated: boolean;
  }>;
  /** One conflicting texture as a data URL, for the preview thumbnails. */
  readTexturePreview: (input: {
    folder: string;
    path: string;
  }) => Promise<{
    dataUrl: string | null;
    ext: string;
    tooLarge: boolean;
    missing: boolean;
  }>;
  /** Counts what a batch texture conversion would touch. */
  scanTexturesForOptimizer: (input: {
    folders: string[];
    forceReencode?: boolean;
    maxSize?: number;
    scope?: 'all' | 'active';
  }) => Promise<{
    files: number;
    pngBytes: number;
    existingDds: number;
    tooSmall: number;
    convertible: number;
  }>;
  /** Numbers from the last scan, kept until the next one or an optimize run. */
  lastTextureOptimizerScan: () => Promise<{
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
  } | null>;
  optimizeTextures: (input: {
    folders: string[];
    forceReencode?: boolean;
    maxSize?: number;
    backupOriginals?: boolean;
  }) => Promise<{
    converted: number;
    skipped: number;
    bytesBefore: number;
    bytesAfter: number;
    errors: string[];
  }>;
  rollbackTextureOptimization: () => Promise<{
    removed: number;
    restored: number;
    errors: string[];
  }>;
  resetGameTextureCache: () => Promise<{ moved: string[]; errors: string[] }>;
  onOptimizeProgress: (
    cb: (event: { done: number; total: number }) => void
  ) => () => void;
  /** Read-only text search across the installed mods. */
  searchModsText: (query: string) => Promise<{
    query: string;
    matches: { folder: string; file: string; line: number; text: string }[];
    scannedFiles: number;
    truncated: boolean;
  }>;
  /** Replaces the whole active list (undo/redo of hand edits). */
  setLoadOrder: (
    ids: string[]
  ) => Promise<{ path: string; order: string[] }>;
  /** Moves one active mod by hand, written straight into ModsConfig.xml. */
  moveModInLoadOrder: (input: {
    packageId: string;
    move: { direction: 'up' | 'down' } | { before: string } | { after: string };
  }) => Promise<{ path: string; order: string[]; changed: boolean }>;
  parseModAbout: (folder: string) => Promise<{
    name: string;
    packageId: string;
    dependencies: AboutDependency[];
  }>;

  /** Probes Steam's community site from the main process. */
  checkSteamStatus: () => Promise<SteamServiceStatus>;

  // SteamCMD
  getSteamCmdStatus: () => Promise<{
    configuredPath: string;
    found: boolean;
    foundPath: string | null;
    checkedPaths: string[];
  }>;
  // Steam pages: Chromium views owned by the main process, sized to the
  // renderer's browser pane so a resize, maximize or unmaximize moves them.
  /** Opens a page, creating its view the first time. */
  createBrowserTab: (params: {
    tabId: string;
    url: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  /** Closes a page, which frees its Chromium renderer. */
  closeBrowserTab: (tabId: string) => Promise<void>;
  setActiveBrowserTab: (tabId: string) => Promise<void>;
  /** The pane's rectangle in window DIPs; 0x0 hides the page. */
  setBrowserBounds: (bounds: BrowserTabBounds) => Promise<void>;
  navigateBrowserTab: (params: {
    tabId: string;
    url: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  browserGoBack: (tabId: string) => Promise<boolean>;
  browserGoForward: (tabId: string) => Promise<boolean>;
  browserReload: (tabId: string) => Promise<void>;
  browserStop: (tabId: string) => Promise<void>;
  onBrowserTabEvent: (
    cb: (event: BrowserTabEventPayload) => void
  ) => () => void;
  /** The window moved the pane; re-measure it and send fresh bounds. */
  onBrowserRelayout: (cb: () => void) => () => void;
  /** How large Steam pages are drawn; the answer is the clamped value used. */
  setBrowserPageScale: (scale: number) => Promise<number>;
  /** Ctrl + / Ctrl - while a page has focus changed the page size. */
  onBrowserPageScale: (cb: (scale: number) => void) => () => void;
  /** A Steam link that asked for a new window, to open as a browser tab. */
  onBrowserOpenTab: (cb: (url: string) => void) => () => void;

  startSteamCmdAutoSetup: () => Promise<void>;
  onSteamCmdSetupEvent: (cb: (event: SteamCmdSetupEvent) => void) => () => void;
  downloadWorkshopMod: (params: {
    /** Skip the download when this mod is already installed on disk. */
    skipIfInstalled?: boolean;
    queueItemId: string;
    workshopId: string;
    targetFolder?: string;
    backupUpdatedMods?: boolean;
  }) => Promise<SteamCmdDownloadResult>;
  onSteamCmdDownloadProgress: (
    cb: (event: SteamCmdDownloadProgressEvent) => void
  ) => () => void;

  // Workshop lookup & browser context actions
  fetchWorkshopDetails: (workshopId: string) => Promise<WorkshopItemDetails>;
  resolveWorkshopDependencies: (
    workshopId: string
  ) => Promise<WorkshopDependencyResolution>;
  checkWorkshopUpdates: (
    workshopIds: string[]
  ) => Promise<
    Record<string, { timeUpdated: number; fileSizeBytes: number; title: string }>
  >;
  onWorkshopContextAction: (
    cb: (payload: ContextDownloadPayload) => void
  ) => () => void;
  onWorkshopContextMenu: (
    cb: (payload: {
      x: number;
      y: number;
      linkUrl: string;
      pageUrl: string;
      linkWorkshopId: string | null;
      pageWorkshopId: string | null;
      canGoBack: boolean;
      canGoForward: boolean;
      /** JPEG picture of the page, drawn under the menu while it is open. */
      snapshot: string;
      /** The page's rectangle in the window, in DIPs. */
      pane: { x: number; y: number; width: number; height: number };
    }) => void
  ) => () => void;
  copyText: (text: string) => Promise<void>;

  // Local memory watch (never persisted or uploaded)
  onMemoryPressure: (cb: (event: MemoryPressureEvent) => void) => () => void;

  // GitHub mod downloader
  lookupGithubMod: (input: string) => Promise<GithubRepoLookupResult>;
  installGithubMod: (input: string) => Promise<ModInstallResult>;
  updateGithubMod: (folder: string) => Promise<ModInstallResult>;
  listGithubMods: () => Promise<{
    modsFolderPath: string;
    mods: GithubModEntry[];
  }>;
  onGithubModEvent: (cb: (event: FcpGitStreamEvent) => void) => () => void;

  // Local mod installer
  pickModArchive: () => Promise<string | null>;
  installLocalModArchive: (
    filePath: string,
    options?: { replaceExisting?: boolean }
  ) => Promise<ModInstallResult>;
  installLocalModFolder: (
    folderPath: string,
    options?: { replaceExisting?: boolean }
  ) => Promise<ModInstallResult>;
  onLocalModEvent: (cb: (event: FcpGitStreamEvent) => void) => () => void;

  // Troubleshooting
  runDiagnostics: () => Promise<DiagnosticsReport>;
  cleanStagingFolders: () => Promise<{
    ok: boolean;
    removed: string[];
    error?: string;
  }>;
  openDiagnosticPath: (target: string) => Promise<{ ok: boolean; error?: string }>;

  // FCP Git
  getFcpRepos: () => Promise<FcpReposResult>;
  checkFcpUpdates: (repos?: string[]) => Promise<FcpCheckUpdatesResult>;
  getFcpHistory: (repo: string) => Promise<CollabHistoryResult>;
  runFcpGitAction: (
    action: 'install' | 'update' | 'update-all' | 'migrate',
    repo?: string
  ) => Promise<void>;
  onFcpGitEvent: (cb: (event: FcpGitStreamEvent) => void) => () => void;

  // ESCP Git
  getEscpRepos: () => Promise<FcpReposResult>;
  checkEscpUpdates: (repos?: string[]) => Promise<FcpCheckUpdatesResult>;
  getEscpHistory: (repo: string) => Promise<CollabHistoryResult>;
  runEscpGitAction: (
    action: 'install' | 'update' | 'update-all' | 'migrate',
    repo?: string
  ) => Promise<void>;
  onEscpGitEvent: (cb: (event: FcpGitStreamEvent) => void) => () => void;

  // Instances
  listInstances: () => Promise<{
    instancesFolder: string;
    instanceMode: boolean;
    activeInstanceId: string;
    instances: GameInstance[];
    activeInstance: GameInstance | null;
  }>;
  createInstance: (input: {
    name: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
    setActive?: boolean;
  }) => Promise<{
    instance: GameInstance;
    instances: GameInstance[];
    activeInstanceId: string;
  }>;
  updateInstance: (input: {
    id: string;
    name?: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
  }) => Promise<{ instance: GameInstance; instances: GameInstance[] }>;
  deleteInstance: (
    id: string,
    options?: { deleteFolder?: boolean }
  ) => Promise<{
    instances: GameInstance[];
    activeInstanceId: string;
    folderPath?: string;
    removedFolder: boolean;
  }>;
  backupInstance: (id: string) => Promise<{
    ok: boolean;
    backupPath?: string;
    sizeMb?: number;
    error?: string;
  }>;
  onInstanceTransferProgress: (
    cb: (progress: InstanceTransferProgress) => void
  ) => () => void;
  listInstanceMods: (id?: string) => Promise<CopyableInstanceModsResult>;
  copyModsToInstance: (payload: {
    targetInstanceId: string;
    sourceInstanceId?: string;
    folders: string[];
    enableInConfig?: boolean;
  }) => Promise<CopyInstanceModsResult>;
  cloneInstance: (
    id: string,
    name?: string
  ) => Promise<InstanceTransferResult>;
  listInstanceBackups: () => Promise<InstanceBackupEntry[]>;
  restoreInstanceBackup: (payload?: {
    archivePath?: string;
    instanceId?: string;
  }) => Promise<InstanceTransferResult>;
  openInstanceBackupsFolder: () => Promise<{
    ok: boolean;
    path?: string;
    error?: string;
  }>;
  readGameLog: () => Promise<{
    path: string;
    exists: boolean;
    sizeBytes: number;
    modifiedAt: string;
    lines: string[];
    truncated: boolean;
    error?: string;
  }>;
  /** Copies RIMU kept before replacing a mod, newest first. */
  listModBackups: () => Promise<ModBackupRow[]>;
  /** Disk held by the app's own folders, per folder and in total. */
  readStorageUsage: () => Promise<StorageUsageReport>;
  clearStorageArea: (key: string) => Promise<StorageClearResult>;
  pruneModBackups: (keep: number) => Promise<StoragePruneResult>;
  restoreModBackup: (
    backupName: string
  ) => Promise<{ destDir: string; previousVersionBackup?: string }>;
  listSaves: () => Promise<{
    savesDir: string;
    saves: SaveFileRow[];
  }>;
  compareSave: (saveName: string) => Promise<SaveComparisonResult>;
  applySaveModList: (
    packageIds: string[]
  ) => Promise<{ applied: string[]; skipped: string[] }>;
  checkLoadOrder: () => Promise<LoadOrderViolationRow[]>;
  isGameRunning: () => Promise<{ running: boolean }>;
  findReplacements: () => Promise<ReplacementSuggestionRow[]>;
  getTranslationCoverage: (language: string) => Promise<TranslationCoverage>;
  quarantineOrphanConfigs: (input: {
    configDir: string;
    files: string[];
  }) => Promise<{ moved: string[]; error?: string }>;
  setActiveInstance: (
    id: string
  ) => Promise<{ activeInstance: GameInstance | null; activeInstanceId: string }>;
  detectRimSort: () => Promise<RimSortDetectionStatus>;
  closeRimSort: () => Promise<{ closed: boolean; error?: string }>;
  launchRimSort: (
    executablePath?: string | null
  ) => Promise<{ launched: boolean; error?: string }>;
  provisionInstance: (
    input: ProvisionInstanceInput
  ) => Promise<ProvisionInstanceResult>;
  getScenariosRestored: () => Promise<{
    instances: number;
    files: number;
  }>;
  getLegacyMigrationInfo: () => Promise<{
    migratedFolders: number;
    repairedPaths: number;
    importedWindowsPaths?: number;
  }>;
  detectSorterImport: () => Promise<SorterImportDetection>;
  countModsInFolder: (
    dir: string
  ) => Promise<{ ok: boolean; count: number; error?: string }>;
  /** Whether a path is a real file, so setup can catch a mistyped exe path. */
  checkRimWorldExePath: (
    target: string
  ) => Promise<{
    ok: boolean;
    exists?: boolean;
    isFile?: boolean;
    message?: string;
  }>;
  /** On-disk size per mod folder name; empty until the walk has finished. */
  getModFolderSizes: () => Promise<
    Record<string, { label: string; mb: number }>
  >;
  /** Steam libraries plus registry/GOG installs, for an explicit auto-detect. */
  detectGameInstall: () => Promise<GameInstallDetection | null>;
  importSorterSetup: (names: string[]) => Promise<SorterImportResult>;
  onSorterImportProgress?: (
    cb: (event: { percent: number; label: string }) => void
  ) => () => void;
  /** Deletes old RimSort/RimPy instance folders after an import. */
  deleteSorterInstances: (paths: string[]) => Promise<SorterDeleteResult>;
  /** Mods in the game folder that no instance uses, plus how many are kept. */
  listUnusedGameMods: () => Promise<UnusedModsScan>;
  /** Moves the given unused mod folders into RIMU's removed-mods folder. */
  removeUnusedGameMods: (paths: string[]) => Promise<UnusedModsRemoval>;
  /** Writes an instance as a `.rimu-modpack` file. */
  exportInstanceModpack: (instanceId: string) => Promise<ModpackExportResult>;
  /** Opens a modpack file and reads it without installing anything yet. */
  pickModpackFile: () => Promise<ModpackPreview>;
  /** Saves a merged modpack built from two files in the compare dialog. */
  saveMergedModpack: (pack: unknown) => Promise<{
    ok: boolean;
    path?: string;
    canceled?: boolean;
    error?: string;
  }>;
  /** The published shared list; reads the configured registry repository. */
  listSharedModpacks: () => Promise<{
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
  }>;
  /** Casts this account's vote on a shared pack, through its issue reaction. */
  voteSharedModpack: (input: { issue: number; value: 1 | -1 | 0 }) => Promise<{
    ok: boolean;
    up?: number;
    down?: number;
    myVote?: 1 | -1 | 0;
    error?: string;
  }>;
  /** What this instance posted to the shared list, if anything. */
  sharedSubmission: (instanceId: string) => Promise<{
    repo: string;
    gistId: string;
    file: string;
    gistUrl: string;
    at: string;
  } | null>;
  /** Re-uploads the instance and asks the list to rebuild it. */
  updateSharedSubmission: (instanceId: string) => Promise<{
    ok: boolean;
    issueUrl?: string;
    code?: string;
    error?: string;
  }>;
  /** Asks the list to take this instance's pack down. */
  removeSharedSubmission: (instanceId: string) => Promise<{
    ok: boolean;
    issueUrl?: string;
    code?: string;
    error?: string;
  }>;
  /** Counts and this account's own vote, per issue. */
  sharedVotes: (issues: number[]) => Promise<{
    ok: boolean;
    votes?: Record<number, { up: number; down: number; myVote: 1 | -1 | 0 }>;
    /** Counts are right but the account's own vote could not be read. */
    note?: string;
    error?: string;
  }>;
  /**
   * Uploads an instance's mod list to a paste host and returns the link.
   * An unchanged list keeps the link it was already given; `force` makes a new
   * paste.
   */
  shareModpack: (instanceId: string, force?: boolean) => Promise<{
    ok: boolean;
    url?: string;
    reused?: boolean;
    changed?: boolean;
    error?: string;
  }>;
  /** Description and picture the author gave this instance's shared list. */
  readModpackExtra: (
    instanceId: string
  ) => Promise<{ description: string; thumbnail: string }>;
  saveModpackExtra: (
    instanceId: string,
    extra: { description?: string; thumbnail?: string }
  ) => Promise<{ description: string; thumbnail: string }>;
  /** Description and picture read from one pack's own document. */
  packInfo: (url: string) => Promise<{
    ok: boolean;
    description?: string;
    thumbnail?: string;
  }>;
  /** Reads a shared mod list from a link, ready to install. */
  fetchModpackLink: (url: string) => Promise<ModpackPreview>;
  /** Uploads a list as a gist and opens the submission issue for it. */
  submitModpackToRegistry: (
    instanceId: string,
    repo: string
  ) => Promise<{
    ok: boolean;
    issueUrl?: string;
    gistUrl?: string;
    error?: string;
    code?: string;
  }>;
  /** Pack mods that FCP/ESCP publish on GitHub, keyed by package id. */
  collabAvailability: (mods: { name: string; packageId: string }[]) => Promise<{
    ok: boolean;
    matches: Record<string, { project: string; repo: string }>;
    error?: string;
  }>;
  /** Raw first line of the installed game's Version.txt, or ''. */
  getInstalledGameVersion: () => Promise<string>;
  /**
   * Expands a Workshop collection into its members and their missing
   * dependencies, dependencies first. Empty members for a normal mod.
   */
  planWorkshopCollection: (workshopId: string) => Promise<{
    collectionId: string;
    title: string;
    memberIds: string[];
    orderedIds: string[];
    names: Record<string, string>;
  }>;
  /** Creates an instance and downloads everything the modpack lists. */
  installModpack: (input: {
    importId: string;
    filePath: string;
    importCurrentSetup?: boolean;
    copyFromModsFolder?: string;
  }) => Promise<ModpackInstallResult>;
  cancelModpackInstall: (importId: string) => Promise<{ ok: boolean }>;
  /** Copies the mods a modpack import held back as out of date. */
  copyHeldBackMods: (input: {
    instanceId: string;
    sourceFolder: string;
    folders: string[];
  }) => Promise<{
    copied: number;
    failed: { folder: string; error: string }[];
  }>;
  onModpackProgress: (cb: (event: ModpackInstallProgress) => void) => () => void;
  getSettingsConflict: () => Promise<SettingsConflictInfo>;
  resolveSettingsConflict: (
    choice: 'source' | 'target'
  ) => Promise<SettingsConflictResult>;
  syncInstanceToRimSort: (id: string) => Promise<RimSortRegistrationStatus>;
  onRimSortSettingsSynced: (
    cb: (payload: {
      instances: GameInstance[];
      activeInstanceId: string;
    }) => void
  ) => () => void;
  detectRimPy: () => Promise<RimPyDetectionStatus>;
  syncInstanceToRimPy: (id: string) => Promise<RimPySyncStatus>;
  checkAppUpdate: () => Promise<{
    updateAvailable: boolean;
    currentVersion: string;
    latestVersion: string;
    releaseName: string;
    downloadUrl: string | null;
    releaseUrl: string;
    releaseNotes: string;
    releasePublishedAt: string;
  }>;
  getAppVersion: () => Promise<string>;
  installAppUpdate: (
    downloadUrl: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onAppUpdateProgress: (
    cb: (progress: {
      phase: 'download' | 'verify' | 'launch';
      percent: number;
      receivedBytes?: number;
      totalBytes?: number;
    }) => void
  ) => () => void;
  migrateSingleInstall: (input?: {
    name?: string;
    backend?: 'auto' | 'rimsort' | 'rimpy' | 'standalone';
  }) => Promise<
    ProvisionInstanceResult & {
      migratedModsCount: number;
      migratedConfigCount: number;
      migratedSavesCount: number;
      migratedScenariosCount: number;
    }
  >;
  onMigrateProgress: (
    cb: (ev: { percent: number; label: string }) => void
  ) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
