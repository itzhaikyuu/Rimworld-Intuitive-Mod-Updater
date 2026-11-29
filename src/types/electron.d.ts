import type { DetailedHTMLProps, HTMLAttributes } from 'react';
import type {
  AboutDependency,
  AppConfig,
  ConfigUpdatePatch,
  DiskScannedMod,
  FcpCheckUpdatesResult,
  FcpGitStreamEvent,
  FcpReposResult,
  GameInstance,
  ProvisionInstanceInput,
  ProvisionInstanceResult,
  RimPyDetectionStatus,
  RimPySyncStatus,
  RimSortDetectionStatus,
  RimSortRegistrationStatus,
  SteamCmdDownloadProgressEvent,
  SteamCmdDownloadResult,
  SteamCmdSetupEvent,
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

export interface ElectronAPI {
  isElectron: boolean;
  getConfig: () => Promise<AppConfig>;
  saveConfig: (patch: ConfigUpdatePatch) => Promise<AppConfig & {
    autoResolvedFromExe?: boolean;
    createdModsDir?: boolean;
  }>;
  selectDirectory: () => Promise<string | null>;
  selectSteamCmdFile: () => Promise<string | null>;
  selectModsConfigFile: () => Promise<string | null>;
  resolveModsFolder: (selectedPath: string) => Promise<ResolvedModsFolderResponse>;
  openFolder: (target?: string) => Promise<{ ok: boolean; path: string; message: string }>;
  browseFs: (dir?: string) => Promise<FsBrowseResponse>;
  scanMods: () => Promise<{ modsFolderPath: string; mods: DiskScannedMod[] }>;
  deleteModFolder: (folder: string) => Promise<{ ok: boolean; removed: string }>;
  parseModAbout: (folder: string) => Promise<{
    name: string;
    packageId: string;
    dependencies: AboutDependency[];
  }>;

  // SteamCMD
  getSteamCmdStatus: () => Promise<{
    configuredPath: string;
    found: boolean;
    foundPath: string | null;
    checkedPaths: string[];
  }>;
  startSteamCmdAutoSetup: () => Promise<void>;
  onSteamCmdSetupEvent: (cb: (event: SteamCmdSetupEvent) => void) => () => void;
  downloadWorkshopMod: (params: {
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
    }) => void
  ) => () => void;
  copyText: (text: string) => Promise<void>;

  // FCP Git
  getFcpRepos: () => Promise<FcpReposResult>;
  checkFcpUpdates: (repos?: string[]) => Promise<FcpCheckUpdatesResult>;
  runFcpGitAction: (
    action: 'install' | 'update' | 'update-all' | 'migrate',
    repo?: string
  ) => Promise<void>;
  onFcpGitEvent: (cb: (event: FcpGitStreamEvent) => void) => () => void;

  // ESCP Git
  getEscpRepos: () => Promise<FcpReposResult>;
  checkEscpUpdates: (repos?: string[]) => Promise<FcpCheckUpdatesResult>;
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
    id: string
  ) => Promise<{ instances: GameInstance[]; activeInstanceId: string }>;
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
  }>;
  installAppUpdate: (
    downloadUrl: string
  ) => Promise<{ ok: boolean; error?: string }>;
  migrateSingleInstall: (input?: {
    name?: string;
    existingInstanceId?: string;
    backend?: 'auto' | 'rimsort' | 'rimpy' | 'standalone';
  }) => Promise<
    ProvisionInstanceResult & {
      migratedModsCount: number;
      migratedConfigCount: number;
      migratedSavesCount: number;
    }
  >;
  onMigrateProgress: (
    cb: (ev: { percent: number; label: string }) => void
  ) => () => void;
}

export interface WebViewElement extends HTMLElement {
  src: string;
  partition: string;
  allowpopups: boolean;
  loadURL: (url: string) => Promise<void>;
  getURL: () => string;
  getTitle: () => string;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stop: () => void;
  openDevTools: () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      webview: DetailedHTMLProps<
        HTMLAttributes<WebViewElement> & {
          src?: string;
          partition?: string;
          allowpopups?: string | boolean;
          useragent?: string;
        },
        WebViewElement
      >;
    }
  }
}
