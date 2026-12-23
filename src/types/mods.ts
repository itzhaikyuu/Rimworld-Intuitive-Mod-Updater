export type MainTab =
  | 'updater'
  | 'downloader'
  | 'downloaded'
  | 'textures'
  | 'troubleshooting'
  | 'fcp'
  | 'escp'
  | 'instances'
  | 'shared'
  | 'git';

/**
 * The only list of theme ids. The ThemeId type is derived from it, so adding a
 * theme means adding one entry here and nothing else: config validation, the
 * settings grid and the startup theme cache all read from this array.
 */
export const THEME_IDS = [
  'dark',
  'light',
  'custom',
  'fallout-pipboy',
  'fallout-vaulttec',
  'fallout-mojave',
  'skyrim-nord',
  'skyrim-daedric',
  'rimworld-rim',
  'rimworld-archotech',
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

/** Narrows unknown input (config file, request body, localStorage) to a theme. */
export function isThemeId(value: unknown): value is ThemeId {
  return (
    typeof value === 'string' &&
    (THEME_IDS as readonly string[]).includes(value)
  );
}

/** User tags and a private note for one mod, keyed by packageId. */
export interface ModMetaEntry {
  tags: string[];
  note: string;
  updatedAt: string;
}

export type ModMetaMap = Record<string, ModMetaEntry>;

/** A named snapshot of one instance's active load order. */
export interface SavedLoadOrder {
  id: string;
  name: string;
  instanceId: string;
  ids: string[];
  createdAt: string;
}

export interface GameInstance {
  id: string;
  name: string;
  modsFolderPath: string;
  modsConfigPath: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  /**
   * True when the instance uses the game's own Mods folder instead of keeping
   * a copy. Missing means the instance owns its folder, which is what every
   * instance created before this option existed did.
   */
  sharedMods?: boolean;
}

export type InstanceBackendMode = 'auto' | 'rimsort' | 'rimpy' | 'standalone';

export interface RimPyDetectionStatus {
  present: boolean;
  /** The program itself is installed; false when only its settings remain. */
  installed: boolean;
  initialized: boolean;
  dataDir: string;
  configIniPath: string;
  executablePath: string | null;
  isRunning: boolean;
}

export interface RimPySyncStatus {
  updated: boolean;
  configIniPath: string;
  skippedReason?: 'rimpy_running' | 'write_error';
  warning?: string;
}

export interface RimSortDetectionStatus {
  present: boolean;
  initialized: boolean;
  dataDir: string;
  settingsJsonPath: string;
  instancesDir: string;
  executablePath: string | null;
  isRunning: boolean;
}

export interface RimSortRegistrationStatus {
  updated: boolean;
  settingsJsonPath: string;
  skippedReason?: 'rimsort_running' | 'malformed_settings' | 'write_error';
  warning?: string;
}

export interface ProvisionInstanceInput {
  name: string;
  description?: string;
  /**
   * Mods folder a shared instance should use. Blank means the Mods folder from
   * Settings, so several instances can share one installed library.
   */
  sharedModsFolder?: string;
  packageIds?: string[];
  sourceModsFolder?: string;
  copySourceMods?: boolean;
  /**
   * 'isolated' (the default) copies mods into the instance's own folder;
   * 'shared' points the instance at the game's Mods folder and copies nothing,
   * so several instances can differ in load order and saves while sharing one
   * installed library.
   */
  modsMode?: 'isolated' | 'shared';
  backend?: InstanceBackendMode;
  setActive?: boolean;
  activateInstanceMode?: boolean;
}

/** Result of an explicit "find my RimWorld install" detection. */
export interface GameInstallDetection {
  gameFolder: string;
  modsFolderPath: string;
  exePath: string;
}

export interface ProvisionInstanceResult {
  instance: GameInstance;
  instances: GameInstance[];
  activeInstanceId: string;
  backend: 'rimsort' | 'rimpy' | 'standalone';
  instanceRoot: string;
  modsDir: string;
  configDir: string;
  savesDir: string;
  modsConfigPath: string;
  rimWorldVersion: string;
  activeModCount: number;
  rimsortDetection: RimSortDetectionStatus;
  rimsortRegistration?: RimSortRegistrationStatus;
  warning?: string;
}

export interface AppConfig {
  modsFolderPath: string;
  modsConfigPath: string;
  rimWorldExePath: string;
  steamCmdPath: string;
  theme: ThemeId;
  backupUpdatedMods: boolean;
  autoDownloadDependencies: boolean;
  /** Check for mod updates at startup and queue them without asking. */
  autoUpdateMods: boolean;
  /** Minutes between automatic Workshop update checks; 0 turns them off. */
  modUpdateCheckMinutes: number;
  hasGithubToken: boolean;
  githubTokenMasked: string;
  instanceMode: boolean;
  activeInstanceId: string;
  instancesFolder: string;
  instanceBackend: InstanceBackendMode;
  /** Write the active instance's paths into RimPy's config.ini. */
  syncRimPyConfig: boolean;
  autoProvisionInstances: boolean;
  hasCompletedSetup?: boolean;
  showCollabProjects?: boolean;
  /** True once the one-time "import your RimSort setup?" question is answered. */
  sorterImportPromptSeen?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
  /** packageId (lowercase) -> pinned version; pinned mods are never updated. */
  modVersionLocks?: Record<string, string>;
  hideOlderVersionWarnings?: boolean;
  /** Hide the Installed Mods bar that reports errors from the last log. */
  hideLogErrorBanner?: boolean;
  /** GitHub `owner/repo` of the shared modpack list, empty when unset. */
  sharedPacksRepo: string;
  /** Backups to keep per mod when old ones are cleaned; 0 keeps every one. */
  backupRetention?: number;
  /** Linux only: 'native' runs the Linux game, 'proton'/'wine' the Windows game. */
  linuxRuntime?: 'native' | 'proton' | 'wine';
  /** Proton prefix folder; blank = auto-detect from the Steam libraries. */
  linuxProtonPrefix?: string;
  /** Wine prefix folder; blank = ~/.wine. */
  linuxWinePrefix?: string;
  /** Proton/Wine program; blank = find Proton in Steam, or use wine. */
  linuxRuntimeCommand?: string;
}

export interface ConfigUpdatePatch {
  modsFolderPath?: string;
  modsConfigPath?: string;
  rimWorldExePath?: string;
  steamCmdPath?: string;
  theme?: ThemeId;
  githubToken?: string;
  clearGithubToken?: boolean;
  backupUpdatedMods?: boolean;
  /** Backups kept per mod when old ones are cleaned; 0 keeps every one. */
  backupRetention?: number;
  autoDownloadDependencies?: boolean;
  autoUpdateMods?: boolean;
  modUpdateCheckMinutes?: number;
  instanceMode?: boolean;
  activeInstanceId?: string;
  instancesFolder?: string;
  instanceBackend?: InstanceBackendMode;
  syncRimPyConfig?: boolean;
  autoProvisionInstances?: boolean;
  hasCompletedSetup?: boolean;
  showCollabProjects?: boolean;
  /** True once the one-time "import your RimSort setup?" question is answered. */
  sorterImportPromptSeen?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
  modVersionLocks?: Record<string, string>;
  hideOlderVersionWarnings?: boolean;
  hideLogErrorBanner?: boolean;
  /** GitHub `owner/repo` of the shared modpack list; empty clears it. */
  sharedPacksRepo?: string;
  /** Linux only: how the game runs (native game, or Windows game via Proton/Wine). */
  linuxRuntime?: 'native' | 'proton' | 'wine';
  linuxProtonPrefix?: string;
  linuxWinePrefix?: string;
  linuxRuntimeCommand?: string;
}

export interface QueueLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn';
  message: string;
}

export type QueueStatus = 'Queued' | 'Downloading' | 'Extracted' | 'Error';

export interface UpdaterMod {
  id: string;
  folder: string;
  workshopId?: string;
  /** About.xml mtime, which tracks Steam content better than folder mtime. */
  aboutUpdatedMs?: number;
  modName: string;
  author: string;
  localVersion: string;
  steamVersion: string;
  downloadSize: string;
  sizeMb: number;
  updated: string;
  needsUpdate: boolean;
  packageId: string;
  supportedVersions: string[];
  /** Set when the folder cannot load as a mod (e.g. no About/About.xml). */
  brokenReason?: string;
}

export interface WorkshopMod {
  id: string;
  workshopId: string;
  title: string;
  author: string;
  category: 'Frameworks' | 'QoL' | 'Factions & Gear' | 'Biomes & Farming' | 'UI';
  version: string;
  gameVersions: string[];
  fileSize: string;
  sizeMb: number;
  updatedAt: string;
  subscribers: string;
  rating: number;
  summary: string;
  description: string;
  dependencies: string[];
  thumbnail?: string;
  accentHex: string;
  url: string;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  detectedWorkshopId: string | null;
  /** The page failed to load; the pane offers a retry instead of a blank page. */
  failed?: boolean;
}

/** Where the renderer's browser pane sits, in window DIPs. */
export interface BrowserTabBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * What the main process reports about one browser page. The pages are Chromium
 * views owned there, so this is the only way the tabs see their state.
 */
export interface BrowserTabEventPayload {
  tabId: string;
  kind: 'nav' | 'title' | 'loading' | 'ready' | 'failed' | 'subscribe';
  url?: string;
  title?: string;
  canGoBack?: boolean;
  canGoForward?: boolean;
  isLoading?: boolean;
  workshopId?: string;
  errorDescription?: string;
}

export interface QueueItem {
  id: string;
  workshopId: string;
  name: string;
  source: 'Workshop' | 'Updater' | 'FCP Release';
  sizeLabel: string;
  sizeMb: number;
  progress: number;
  status: QueueStatus;
  speedMbps?: string;
  errorMessage?: string;
  targetFolder: string;
  /** Auto-queued missing dependency; may be skipped when already installed. */
  isDependency?: boolean;
  addedAt: string;
  author?: string;
  version?: string;
  description?: string;
  gameVersions?: string[];
  /** Bytes SteamCMD reports as done for this item so far. */
  downloadedBytes?: number;
  /** Bytes SteamCMD reports as the item's download size. */
  totalBytes?: number;
  /** When this item started downloading, for the remaining-time estimate. */
  startedAtMs?: number;
}

export interface AboutDependency {
  packageId: string;
  displayName: string;
  steamWorkshopUrl?: string;
  workshopId?: string;
}

/** One automatic snapshot of ModsConfig.xml, kept for recovery. */
export interface LoadOrderHistoryEntry {
  id: string;
  createdAt: string;
  ids: string[];
}

export interface DownloadedMod {
  id: string;
  folder: string;
  workshopId?: string;
  packageId: string;
  name: string;
  author: string;
  version: string;
  supportedVersions: string[];
  sizeLabel: string;
  installedAt: string;
  enabled: boolean;
  source:
    | 'Workshop'
    | 'Local Archive'
    | 'FCP Release'
    | 'Disk Scan'
    | 'DLC'
    | 'Base Game';
  dependencies: string[];
  description: string;
  isDlc?: boolean;
  isCore?: boolean;
  /** Set when the folder cannot load as a mod (e.g. no About/About.xml). */
  brokenReason?: string;
}

export interface DiskScannedMod {
  folder: string;
  workshopId?: string;
  name: string;
  author: string;
  packageId: string;
  version: string;
  supportedVersions: string[];
  description: string;
  sizeLabel: string;
  sizeMb: number;
  updated: string;
  isFcp: boolean;
  hasGit: boolean;
  enabled: boolean;
  dependencies: string[];
  isDlc?: boolean;
  isCore?: boolean;
  aboutUpdatedMs?: number;
  brokenReason?: string;
}

export interface FcpInstalledMod {
  name: string;
  description: string;
  htmlUrl: string;
  defaultBranch: string;
  updatedAt: string;
  stars: number;
  sizeKb: number;
  isGit: boolean;
  branch: string;
  shortHash: string | null;
  localPath: string;
  inGithubOrg: boolean;
  behind?: number;
  ahead?: number;
  checkError?: string;
}

export interface FcpAvailableMod {
  name: string;
  description: string;
  htmlUrl: string;
  defaultBranch: string;
  updatedAt: string;
  stars: number;
  sizeKb: number;
  notRecommended?: boolean;
}

export interface WorkshopItemDetails {
  workshopId: string;
  title: string;
  author: string;
  fileSizeLabel: string;
  sizeMb: number;
  requiredWorkshopIds: string[];
  url: string;
}

export interface WorkshopDependencyResolution {
  rootItem: WorkshopItemDetails;
  orderedDependencyIds: string[];
  detailsById: Record<string, WorkshopItemDetails>;
}

/** Health of Steam's community site, as seen from this PC. */
export interface SteamServiceStatus {
  level: 'ok' | 'issues' | 'down' | 'unknown';
  httpStatus: number | null;
  checkedAt: string;
  /** One short line for the banner. */
  message: string;
  /** Technical detail, e.g. the HTTP status or the network error. */
  detail: string;
}

export interface SteamCmdSetupEvent {
  type: 'status' | 'log' | 'done';
  phase?: 'checking' | 'downloading' | 'extracting' | 'ready' | 'error';
  label?: string;
  steamCmdPath?: string;
  line?: string;
  ok?: boolean;
  status?: string;
  installed?: boolean;
  error?: string;
}

export interface SteamCmdDownloadProgressEvent {
  queueItemId: string;
  workshopId: string;
  progress: number;
  statusText?: string;
  logLine?: string;
  level?: 'info' | 'warn';
  /** From SteamCMD's "progress: 34.5 (12MB / 35MB)" line, when present. */
  downloadedBytes?: number;
  totalBytes?: number;
}

/** One folder RIMU writes to outside Mods, and the space it takes. */
export interface StorageAreaReport {
  key: string;
  path: string;
  bytes: number;
  /** Human size, e.g. "1.2 GB"; empty when the folder is missing or empty. */
  label: string;
}

export interface StorageUsageReport {
  areas: StorageAreaReport[];
  totalBytes: number;
}

export interface StorageClearResult {
  ok: boolean;
  freedBytes: number;
  error?: string;
}

export interface StoragePruneResult {
  removed: number;
  freedBytes: number;
}

export interface SteamCmdDownloadResult {
  ok: boolean;
  workshopId: string;
  installedPath?: string;
  modName?: string;
  aboutDependencies?: AboutDependency[];
  /** True when the mod was already installed and no download was needed. */
  skipped?: boolean;
  /** The user cancelled this download, so nothing was installed. */
  cancelled?: boolean;
  error?: string;
}

export interface FcpGitStreamEvent {
  type: 'log' | 'done';
  line?: string;
  ok?: boolean;
  message?: string;
}

/** Local-only system memory reading used to shed browser tabs. */
export interface MemoryPressureEvent {
  level: 'high' | 'cleared';
  totalMb: number;
  availableMb: number;
  appMb: number;
}

export interface GithubRepoInfo {
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  defaultBranch: string;
  htmlUrl: string;
  sizeKb: number;
  updatedAt: string;
  archived: boolean;
}

export interface GithubRepoLookupResult {
  ok: boolean;
  repo?: GithubRepoInfo;
  error?: string;
}

export interface GithubModEntry {
  folder: string;
  owner: string;
  repo: string;
  branch: string;
  url: string;
  installedAt: string;
  exists: boolean;
  hasGit: boolean;
}

export interface ModInstallResult {
  ok: boolean;
  folder?: string;
  packageId?: string;
  name?: string;
  replaced?: boolean;
  /** An existing folder would be overwritten; ask before continuing. */
  needsReplace?: boolean;
  error?: string;
}

export type DiagnosticStatus = 'ok' | 'warn' | 'fail';

export interface DiagnosticCheck {
  id: string;
  label: string;
  status: DiagnosticStatus;
  detail: string;
  hint?: string;
}

export interface DiagnosticsReport {
  generatedAt: string;
  summary: { ok: number; warn: number; fail: number };
  checks: DiagnosticCheck[];
  paths: {
    modsFolder: string;
    modsConfig: string;
    gameExe: string;
    userData: string;
    backups: string;
    instancesFolder: string;
    playerLog: string;
    pathsFile: string;
  };
  counts: {
    mods: number;
    active: number;
    activeMissingOnDisk: number;
    duplicatePackageIds: number;
    withoutAbout: number;
  };
  env: {
    appVersion: string;
    platform: string;
    arch: string;
    installKind: 'portable' | 'setup';
    electron: string;
    node: string;
  };
  stagingFolders: string[];
  /** packageIds installed in more than one folder, with what each copy is. */
  duplicatePackageIdGroups: {
    packageId: string;
    names: string[];
    folders: string[];
  }[];
  /** Settings files in Config/ that match no installed mod. */
  orphanConfigs: {
    configDir: string;
    files: string[];
  };
}

export interface FcpCheckUpdatesResult {
  results: Record<
    string,
    {
      isGit: boolean;
      branch?: string;
      shortHash?: string;
      behind: number;
      ahead: number;
      error?: string;
    }
  >;
}

export interface FcpReposResult {
  modsFolderPath: string;
  installedMods: FcpInstalledMod[];
  availableMods: FcpAvailableMod[];
  rateLimit: {
    limit: string;
    remaining: string;
    authenticated: boolean;
  };
  githubError: string | null;
}

/** One line of a collaboration repo's changelog. */
export interface CollabCommitEntry {
  hash: string;
  /** YYYY-MM-DD. */
  date: string;
  subject: string;
  /** Already on origin but not in the local branch: what Update would pull. */
  incoming?: boolean;
}

export interface CollabHistoryResult {
  /** Local clone history, or the GitHub API when the repo is not installed. */
  source: 'git' | 'github';
  branch?: string;
  behind?: number;
  commits: CollabCommitEntry[];
  error?: string;
}
