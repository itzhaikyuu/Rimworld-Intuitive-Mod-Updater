export type MainTab =
  | 'updater'
  | 'downloader'
  | 'downloaded'
  | 'fcp'
  | 'escp'
  | 'instances';

export type ThemeId =
  | 'dark'
  | 'light'
  | 'fallout-pipboy'
  | 'fallout-vaulttec'
  | 'fallout-mojave'
  | 'skyrim-nord'
  | 'skyrim-daedric'
  | 'rimworld-rim'
  | 'rimworld-archotech';

export interface GameInstance {
  id: string;
  name: string;
  modsFolderPath: string;
  modsConfigPath: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type InstanceBackendMode = 'auto' | 'rimsort' | 'rimpy' | 'standalone';

export interface RimPyDetectionStatus {
  present: boolean;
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
  packageIds?: string[];
  sourceModsFolder?: string;
  copySourceMods?: boolean;
  backend?: InstanceBackendMode;
  setActive?: boolean;
  activateInstanceMode?: boolean;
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
  steamCmdPath: string;
  theme: ThemeId;
  backupUpdatedMods: boolean;
  autoDownloadDependencies: boolean;
  hasGithubToken: boolean;
  githubTokenMasked: string;
  instanceMode: boolean;
  activeInstanceId: string;
  instancesFolder: string;
  instanceBackend: InstanceBackendMode;
  autoProvisionInstances: boolean;
  hasCompletedSetup?: boolean;
  showCollabProjects?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
}

export interface ConfigUpdatePatch {
  modsFolderPath?: string;
  modsConfigPath?: string;
  steamCmdPath?: string;
  theme?: ThemeId;
  githubToken?: string;
  clearGithubToken?: boolean;
  backupUpdatedMods?: boolean;
  autoDownloadDependencies?: boolean;
  instanceMode?: boolean;
  activeInstanceId?: string;
  instancesFolder?: string;
  instanceBackend?: InstanceBackendMode;
  autoProvisionInstances?: boolean;
  hasCompletedSetup?: boolean;
  showCollabProjects?: boolean;
  language?: 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';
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
  addedAt: string;
  author?: string;
  version?: string;
  description?: string;
  gameVersions?: string[];
}

export interface AboutDependency {
  packageId: string;
  displayName: string;
  steamWorkshopUrl?: string;
  workshopId?: string;
}

export interface DownloadedMod {
  id: string;
  folder: string;
  packageId: string;
  name: string;
  author: string;
  version: string;
  supportedVersions: string[];
  sizeLabel: string;
  installedAt: string;
  enabled: boolean;
  source: 'Workshop' | 'Local Archive' | 'FCP Release' | 'Disk Scan';
  dependencies: string[];
  description: string;
}

export interface DiskScannedMod {
  folder: string;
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
}

export interface SteamCmdDownloadResult {
  ok: boolean;
  workshopId: string;
  installedPath?: string;
  modName?: string;
  aboutDependencies?: AboutDependency[];
  error?: string;
}

export interface FcpGitStreamEvent {
  type: 'log' | 'done';
  line?: string;
  ok?: boolean;
  message?: string;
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
