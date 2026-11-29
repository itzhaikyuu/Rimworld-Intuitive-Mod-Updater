/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { DirectoryPickerModal } from './components/DirectoryPickerModal';
import { DownloadQueueDrawer } from './components/DownloadQueueDrawer';
import { DownloadedModsView } from './components/DownloadedModsView';
import { DownloaderView } from './components/DownloaderView';
import { FcpGitView } from './components/FcpGitView';
import { FirstRunSetupModal } from './components/FirstRunSetupModal';
import { InstancesView } from './components/InstancesView';
import { ModsFolderBar } from './components/ModsFolderBar';
import { SettingsModal, SteamCmdPhase } from './components/SettingsModal';
import { TopNav } from './components/TopNav';
import { I18nProvider } from './i18n';
import { UpdaterView } from './components/UpdaterView';
import {
  DEFAULT_RIMWORLD_PATH,
  DEFAULT_WORKSHOP_HOME,
  INITIAL_UPDATER_MODS,
  WORKSHOP_CATALOG,
} from './data/mockData';
import { type CollabProjectApi, useCollabProject } from './hooks/useCollabProject';
import type {
  AppConfig,
  BrowserTab,
  ConfigUpdatePatch,
  DownloadedMod,
  GameInstance,
  MainTab,
  ProvisionInstanceInput,
  QueueItem,
  QueueLogEntry,
  RimPyDetectionStatus,
  RimSortDetectionStatus,
  UpdaterMod,
} from './types/mods';
import { desktopApi, extractWorkshopId } from './utils/desktopApi';
import { tryNativeDirectoryPicker } from './utils/folderPicker';

function createHomeTab(index: number, initialUrl?: string): BrowserTab {
  const url = initialUrl?.trim() || DEFAULT_WORKSHOP_HOME;
  return {
    id: `tab-${Date.now()}-${index}`,
    title: 'RimWorld Workshop',
    url,
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
    detectedWorkshopId: extractWorkshopId(url),
  };
}

function nowTimeString(): string {
  return new Date().toTimeString().slice(0, 8);
}

interface QueueState {
  items: QueueItem[];
  activeDownloadId: string | null;
}

type QueueAction =
  | { type: 'ENQUEUE'; items: QueueItem[]; paused: boolean }
  | { type: 'START_NEXT'; paused: boolean }
  | { type: 'START_ITEM'; id: string }
  | {
      type: 'UPDATE_PROGRESS';
      id: string;
      progress: number;
      statusText?: string;
    }
  | {
      type: 'COMPLETE_ITEM';
      id: string;
      modName?: string;
      paused: boolean;
    }
  | {
      type: 'FAIL_ITEM';
      id: string;
      errorMessage: string;
      paused: boolean;
    }
  | { type: 'RETRY_ITEM'; id: string; paused: boolean }
  | { type: 'RETRY_ALL_ERRORS'; paused: boolean }
  | { type: 'REMOVE_ITEM'; id: string }
  | { type: 'CLEAR_COMPLETED' }
  | { type: 'SET_TARGET_FOLDER'; path: string };

function promoteNextQueued(
  items: QueueItem[],
  currentActiveId: string | null,
  paused: boolean
): QueueState {
  if (paused || currentActiveId !== null) {
    return { items, activeDownloadId: currentActiveId };
  }
  const nextQueued = items.find((item) => item.status === 'Queued');
  if (!nextQueued) {
    return { items, activeDownloadId: null };
  }
  return {
    activeDownloadId: nextQueued.id,
    items: items.map((item) =>
      item.id === nextQueued.id
        ? {
            ...item,
            status: 'Downloading',
            progress: 5,
            speedMbps: 'Starting SteamCMD...',
            errorMessage: undefined,
          }
        : item
    ),
  };
}

function queueReducer(state: QueueState, action: QueueAction): QueueState {
  switch (action.type) {
    case 'ENQUEUE': {
      if (action.items.length === 0) return state;
      const appended = action.items.map((raw) => ({
        ...raw,
        status: 'Queued' as const,
        progress: 0,
        speedMbps: undefined,
      }));
      return promoteNextQueued(
        [...state.items, ...appended],
        state.activeDownloadId,
        action.paused
      );
    }

    case 'START_NEXT': {
      return promoteNextQueued(state.items, state.activeDownloadId, action.paused);
    }

    case 'START_ITEM': {
      if (state.activeDownloadId !== null) return state;
      const target = state.items.find(
        (i) => i.id === action.id && i.status === 'Queued'
      );
      if (!target) return state;
      return {
        activeDownloadId: target.id,
        items: state.items.map((item) =>
          item.id === target.id
            ? {
                ...item,
                status: 'Downloading',
                progress: 5,
                speedMbps: 'Starting SteamCMD...',
                errorMessage: undefined,
              }
            : item
        ),
      };
    }

    case 'UPDATE_PROGRESS': {
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id && item.status === 'Downloading'
            ? {
                ...item,
                progress: Math.max(item.progress, action.progress),
                speedMbps: action.statusText ?? item.speedMbps,
              }
            : item
        ),
      };
    }

    case 'COMPLETE_ITEM': {
      const completed = state.items.map((item) =>
        item.id === action.id
          ? {
              ...item,
              name: action.modName || item.name,
              progress: 100,
              status: 'Extracted' as const,
              speedMbps: undefined,
              errorMessage: undefined,
            }
          : item
      );
      const nextActive =
        state.activeDownloadId === action.id ? null : state.activeDownloadId;
      return promoteNextQueued(completed, nextActive, action.paused);
    }

    case 'FAIL_ITEM': {
      const failed = state.items.map((item) =>
        item.id === action.id
          ? {
              ...item,
              status: 'Error' as const,
              speedMbps: undefined,
              errorMessage: action.errorMessage,
            }
          : item
      );
      const nextActive =
        state.activeDownloadId === action.id ? null : state.activeDownloadId;
      return promoteNextQueued(failed, nextActive, action.paused);
    }

    case 'RETRY_ITEM': {
      const updated = state.items.map((item) =>
        item.id === action.id
          ? {
              ...item,
              status: 'Queued' as const,
              progress: 0,
              speedMbps: undefined,
              errorMessage: undefined,
            }
          : item
      );
      return promoteNextQueued(updated, state.activeDownloadId, action.paused);
    }

    case 'RETRY_ALL_ERRORS': {
      const updated = state.items.map((item) =>
        item.status === 'Error'
          ? {
              ...item,
              status: 'Queued' as const,
              progress: 0,
              speedMbps: undefined,
              errorMessage: undefined,
            }
          : item
      );
      return promoteNextQueued(updated, state.activeDownloadId, action.paused);
    }

    case 'REMOVE_ITEM': {
      const remaining = state.items.filter((item) => item.id !== action.id);
      const nextActive =
        state.activeDownloadId === action.id ? null : state.activeDownloadId;
      return promoteNextQueued(remaining, nextActive, false);
    }

    case 'CLEAR_COMPLETED': {
      return {
        ...state,
        items: state.items.filter((item) => item.status !== 'Extracted'),
      };
    }

    case 'SET_TARGET_FOLDER': {
      return {
        ...state,
        items: state.items.map((item) =>
          item.status === 'Queued'
            ? { ...item, targetFolder: action.path }
            : item
        ),
      };
    }
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('updater');
  const [queueOpen, setQueueOpen] = useState(false);
  const [queuePaused, setQueuePaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [resolutionNote, setResolutionNote] = useState<string | null>(null);

  const [config, setConfig] = useState<AppConfig>({
    modsFolderPath: DEFAULT_RIMWORLD_PATH,
    modsConfigPath: '',
    steamCmdPath: 'C:\\steamcmd\\steamcmd.exe',
    theme: 'dark',
    backupUpdatedMods: true,
    autoDownloadDependencies: true,
    hasGithubToken: false,
    githubTokenMasked: '',
    instanceMode: false,
    activeInstanceId: '',
    instancesFolder: '',
    instanceBackend: 'auto',
    autoProvisionInstances: true,
  });
  const [instances, setInstances] = useState<GameInstance[]>([]);
  const [activeInstanceId, setActiveInstanceId] = useState<string>('');
  const [rimSortStatus, setRimSortStatus] =
    useState<RimSortDetectionStatus | null>(null);
  const [rimPyStatus, setRimPyStatus] =
    useState<RimPyDetectionStatus | null>(null);
  const [modManagerChoiceOpen, setModManagerChoiceOpen] = useState(false);
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  const [appUpdateInfo, setAppUpdateInfo] = useState<{
    latestVersion: string;
    downloadUrl: string | null;
    releaseUrl: string;
  } | null>(null);
  const [installingAppUpdate, setInstallingAppUpdate] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    linkUrl: string;
    pageUrl: string;
    linkWorkshopId: string | null;
    pageWorkshopId: string | null;
  } | null>(null);

  const activeInstance = config.instanceMode
    ? instances.find((i) => i.id === activeInstanceId) ?? instances[0] ?? null
    : null;
  const effectiveModsFolderPath =
    config.instanceMode && activeInstance
      ? activeInstance.modsFolderPath
      : config.modsFolderPath;

  const [queueState, dispatchQueue] = useReducer(queueReducer, {
    items: [],
    activeDownloadId: null,
  });
  const queue = queueState.items;
  const activeDownloadId = queueState.activeDownloadId;
  const queueRef = useRef<QueueItem[]>(queue);
  queueRef.current = queue;

  const runningDownloadIdRef = useRef<string | null>(null);
  const workshopBatchIdsRef = useRef<Set<string>>(new Set());
  const lastWorkshopRootTitleRef = useRef<string>('');
  const queuePausedRef = useRef<boolean>(queuePaused);
  queuePausedRef.current = queuePaused;

  const [queueLogs, setQueueLogs] = useState<QueueLogEntry[]>([]);

  const appendQueueLog = useCallback(
    (level: 'info' | 'warn', message: string) => {
      setQueueLogs((prev) => [
        {
          id: `qlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTimeString(),
          level,
          message,
        },
        ...prev.slice(0, 149),
      ]);
    },
    []
  );

  // Updater & Downloaded Mods state driven by modsFolderPath scan
  const [updaterMods, setUpdaterMods] = useState<UpdaterMod[]>([]);
  const [downloadedMods, setDownloadedMods] = useState<DownloadedMod[]>([]);
  const [selectedUpdaterIds, setSelectedUpdaterIds] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState('Waiting...');
  const [isUpdating, setIsUpdating] = useState(false);

  // Downloader multi-tab browser state
  const tabCounterRef = useRef(1);
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>(() => [
    createHomeTab(1),
  ]);
  const [activeBrowserTabId, setActiveBrowserTabId] = useState<string>(
    () => browserTabs[0]?.id ?? ''
  );

  // SteamCMD auto-detect & install state
  const [steamCmdPhase, setSteamCmdPhase] = useState<SteamCmdPhase>('idle');
  const [steamCmdLabel, setSteamCmdLabel] = useState('Checking...');
  const [steamCmdLogs, setSteamCmdLogs] = useState<string[]>([]);
  const steamCmdEsRef = useRef<EventSource | null>(null);
  const steamCmdUnsubRef = useRef<(() => void) | null>(null);

  // Transient confirmation banner
  const [toastText, setToastText] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
  }, []);

  useEffect(() => {
    if (!toastText) return;
    const t = setTimeout(() => setToastText(null), 3200);
    return () => clearTimeout(t);
  }, [toastText]);

  // Apply theme CSS variable attribute to root element
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', config.theme);
    if (config.theme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [config.theme]);

  // Scan modsFolderPath on disk and sync Updater + Downloaded Mods
  const scanModsFolder = useCallback(async () => {
    try {
      const data = await desktopApi.scanMods();
      const diskMods = data.mods ?? [];

      setDownloadedMods(
        diskMods.map((dm) => ({
          id: `disk-${dm.folder}`,
          folder: dm.folder,
          packageId: dm.packageId,
          name: dm.name,
          author: dm.author,
          version: dm.version,
          supportedVersions: dm.supportedVersions,
          sizeLabel: dm.sizeLabel,
          installedAt: dm.updated.slice(0, 10),
          enabled: Boolean(dm.enabled),
          source: dm.isFcp ? 'FCP Release' : 'Disk Scan',
          dependencies: dm.dependencies ?? [],
          description: dm.description,
        }))
      );

      const catalogByFolder = new Map(
        WORKSHOP_CATALOG.map((w) => [w.workshopId, w])
      );
      const initialByFolder = new Map(
        INITIAL_UPDATER_MODS.map((u) => [u.folder, u])
      );

      const diskUpdaterRows: UpdaterMod[] = diskMods.map((dm) => {
        const ws = catalogByFolder.get(dm.folder);
        const seed = initialByFolder.get(dm.folder);
        const steamVersion = dm.version;
        const needsUpdate = false;
        return {
          id: `upd-${dm.folder}`,
          folder: dm.folder,
          modName: dm.name,
          author: dm.author,
          localVersion: dm.version,
          steamVersion,
          downloadSize: ws?.fileSize ?? seed?.downloadSize ?? dm.sizeLabel,
          sizeMb: ws?.sizeMb ?? seed?.sizeMb ?? dm.sizeMb,
          updated: dm.updated,
          needsUpdate,
          packageId: dm.packageId,
          supportedVersions: dm.supportedVersions,
        };
      });

      setUpdaterMods(diskUpdaterRows);

      const numericIds = diskMods
        .map((dm) => dm.folder)
        .filter((folder) => /^\d{5,12}$/.test(folder));
      if (numericIds.length > 0 && window.electronAPI) {
        void desktopApi
          .checkWorkshopUpdates(numericIds)
          .then((steamInfo) => {
            if (!steamInfo || Object.keys(steamInfo).length === 0) return;
            setUpdaterMods((prev) =>
              prev.map((row) => {
                const info = steamInfo[row.folder];
                if (!info) return row;
                const steamDate =
                  info.timeUpdated > 0
                    ? new Date(info.timeUpdated * 1000)
                        .toISOString()
                        .slice(0, 10)
                    : row.steamVersion;
                const localMs = Date.parse(row.updated.replace(' ', 'T') + 'Z');
                const steamMs = info.timeUpdated * 1000;
                const needsUpdate =
                  info.timeUpdated > 0 &&
                  !Number.isNaN(localMs) &&
                  steamMs > localMs + 60_000;
                const sizeMb =
                  info.fileSizeBytes > 0
                    ? Number((info.fileSizeBytes / (1024 * 1024)).toFixed(2))
                    : row.sizeMb;
                const downloadSize =
                  info.fileSizeBytes > 0
                    ? `${sizeMb.toFixed(2)} MB`
                    : row.downloadSize;
                return {
                  ...row,
                  modName:
                    row.modName === row.folder && info.title
                      ? info.title
                      : row.modName,
                  steamVersion: steamDate,
                  needsUpdate,
                  sizeMb,
                  downloadSize,
                };
              })
            );
          })
          .catch(() => {
            // ignore transient Steam API errors
          });
      }
    } catch {
      // keep existing state if scan fails transiently
    }
  }, []);

  const startSteamCmdAutoSetup = useCallback(() => {
    steamCmdEsRef.current?.close();
    steamCmdUnsubRef.current?.();
    setSteamCmdPhase('checking');
    setSteamCmdLabel('Checking SteamCMD...');
    setSteamCmdLogs([]);

    if (window.electronAPI) {
      const unsub = window.electronAPI.onSteamCmdSetupEvent((ev) => {
        if (ev.type === 'status') {
          if (ev.phase) setSteamCmdPhase(ev.phase);
          if (ev.label) setSteamCmdLabel(ev.label);
          if (ev.steamCmdPath) {
            setConfig((prev) => ({
              ...prev,
              steamCmdPath: ev.steamCmdPath!,
            }));
          }
        } else if (ev.type === 'log' && ev.line) {
          setSteamCmdLogs((prev) => [...prev.slice(-80), ev.line!]);
        } else if (ev.type === 'done') {
          if (ev.ok) {
            setSteamCmdPhase('ready');
            setSteamCmdLabel('Ready');
            if (ev.steamCmdPath) {
              setConfig((prev) => ({
                ...prev,
                steamCmdPath: ev.steamCmdPath!,
              }));
            }
            if (ev.installed) {
              showToast(`SteamCMD installed to ${ev.steamCmdPath}`);
            }
          } else {
            setSteamCmdPhase('error');
            setSteamCmdLabel(ev.error || 'SteamCMD Error');
          }
          unsub();
          steamCmdUnsubRef.current = null;
        }
      });
      steamCmdUnsubRef.current = unsub;
      window.electronAPI.startSteamCmdAutoSetup().catch((err) => {
        setSteamCmdPhase('error');
        setSteamCmdLabel((err as Error).message || 'SteamCMD setup failed');
        unsub();
        steamCmdUnsubRef.current = null;
      });
      return;
    }

    const es = new EventSource('/api/steamcmd/auto-setup');
    steamCmdEsRef.current = es;

    es.addEventListener('status', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as {
          phase: SteamCmdPhase;
          label: string;
          steamCmdPath?: string;
        };
        setSteamCmdPhase(data.phase);
        setSteamCmdLabel(data.label);
        if (data.steamCmdPath) {
          setConfig((prev) => ({
            ...prev,
            steamCmdPath: data.steamCmdPath!,
          }));
        }
      } catch {
        // ignore parse errors
      }
    });

    es.addEventListener('log', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as {
          line: string;
        };
        setSteamCmdLogs((prev) => [...prev.slice(-80), data.line]);
      } catch {
        // ignore
      }
    });

    es.addEventListener('done', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as {
          ok: boolean;
          status: string;
          steamCmdPath: string;
          installed: boolean;
          error?: string;
        };
        if (data.ok) {
          setSteamCmdPhase('ready');
          setSteamCmdLabel('Ready');
          if (data.steamCmdPath) {
            setConfig((prev) => ({
              ...prev,
              steamCmdPath: data.steamCmdPath,
            }));
          }
          if (data.installed) {
            showToast(`SteamCMD installed to ${data.steamCmdPath}`);
          }
        } else {
          setSteamCmdPhase('error');
          setSteamCmdLabel(data.error || 'SteamCMD Error');
        }
      } catch {
        // ignore
      }
      es.close();
      steamCmdEsRef.current = null;
    });

    es.onerror = () => {
      setSteamCmdPhase('error');
      setSteamCmdLabel('SteamCMD check failed');
      es.close();
      steamCmdEsRef.current = null;
    };
  }, [showToast]);

  const fcpApi = useMemo<CollabProjectApi>(
    () => ({
      shortCode: 'FCP',
      getRepos: () => desktopApi.getFcpRepos(),
      checkUpdates: (repos) => desktopApi.checkFcpUpdates(repos),
      runGitAction: window.electronAPI
        ? (action, repo) => window.electronAPI!.runFcpGitAction(action, repo)
        : undefined,
      onGitEvent: window.electronAPI
        ? (cb) => window.electronAPI!.onFcpGitEvent(cb)
        : undefined,
      fallbackStreamEndpoint: '/api/fcp/git-stream',
    }),
    []
  );

  const escpApi = useMemo<CollabProjectApi>(
    () => ({
      shortCode: 'ESCP',
      getRepos: () => desktopApi.getEscpRepos(),
      checkUpdates: (repos) => desktopApi.checkEscpUpdates(repos),
      runGitAction: window.electronAPI
        ? (action, repo) => window.electronAPI!.runEscpGitAction(action, repo)
        : undefined,
      onGitEvent: window.electronAPI
        ? (cb) => window.electronAPI!.onEscpGitEvent(cb)
        : undefined,
    }),
    []
  );

  const fcpProject = useCollabProject(
    fcpApi,
    effectiveModsFolderPath,
    scanModsFolder
  );
  const escpProject = useCollabProject(
    escpApi,
    effectiveModsFolderPath,
    scanModsFolder
  );

  const refreshRimSortStatus = useCallback(async () => {
    try {
      const status = await desktopApi.detectRimSort();
      setRimSortStatus(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  const refreshInstancesAndMods = useCallback(
    async (explicitFolder?: string) => {
      const instState = await desktopApi.listInstances();
      setInstances(instState.instances);
      setActiveInstanceId(instState.activeInstanceId);
      const nextFolder =
        explicitFolder ??
        (instState.instanceMode && instState.activeInstance
          ? instState.activeInstance.modsFolderPath
          : undefined);
      dispatchQueue({
        type: 'SET_TARGET_FOLDER',
        path: nextFolder ?? effectiveModsFolderPath,
      });
      await scanModsFolder();
      void fcpProject.loadReposAndCheck(true, nextFolder);
      void escpProject.loadReposAndCheck(true, nextFolder);
    },
    [
      effectiveModsFolderPath,
      scanModsFolder,
      fcpProject.loadReposAndCheck,
      escpProject.loadReposAndCheck,
    ]
  );

  // Load persisted config on startup, scan Mods folder, and trigger non-blocking SteamCMD + FCP + ESCP auto-checks
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [loaded, instState, rsStatus, rpStatus] = await Promise.all([
          desktopApi.getConfig(),
          desktopApi.listInstances(),
          desktopApi.detectRimSort(),
          desktopApi.detectRimPy(),
        ]);
        if (!active) return;
        setConfig(loaded);
        setInstances(instState.instances);
        setActiveInstanceId(instState.activeInstanceId);
        setRimSortStatus(rsStatus);
        setRimPyStatus(rpStatus);
        if (loaded.hasCompletedSetup === false) {
          setFirstRunOpen(true);
        } else if (
          rsStatus.present &&
          rpStatus.present &&
          loaded.instanceBackend === 'auto'
        ) {
          setModManagerChoiceOpen(true);
        }
        const startupModsFolder =
          loaded.instanceMode && instState.activeInstance
            ? instState.activeInstance.modsFolderPath
            : loaded.modsFolderPath;
        dispatchQueue({
          type: 'SET_TARGET_FOLDER',
          path: startupModsFolder,
        });
        await scanModsFolder();
        if (active) {
          startSteamCmdAutoSetup();
          void fcpProject.loadReposAndCheck(true, startupModsFolder);
          void escpProject.loadReposAndCheck(true, startupModsFolder);
          void desktopApi
            .checkAppUpdate()
            .then((upd) => {
              if (active && upd.updateAvailable) {
                setAppUpdateInfo({
                  latestVersion: upd.latestVersion,
                  downloadUrl: upd.downloadUrl,
                  releaseUrl: upd.releaseUrl,
                });
              }
            })
            .catch(() => {});
        }
      } catch {
        // ignore startup fetch error
      }
    })();
    return () => {
      active = false;
      steamCmdEsRef.current?.close();
      steamCmdUnsubRef.current?.();
      fcpProject.cleanup();
      escpProject.cleanup();
    };
  }, [
    scanModsFolder,
    startSteamCmdAutoSetup,
    fcpProject.loadReposAndCheck,
    escpProject.loadReposAndCheck,
    fcpProject.cleanup,
    escpProject.cleanup,
  ]);

  // Persist config updates
  const handleSaveConfig = async (patch: ConfigUpdatePatch) => {
    const data = await desktopApi.saveConfig(patch);
    setConfig(data as AppConfig);
    if (patch.instanceMode === false && activeTab === 'instances') {
      setActiveTab('updater');
    }
    if (
      patch.instanceMode !== undefined ||
      patch.instancesFolder !== undefined
    ) {
      await refreshInstancesAndMods(
        data.instanceMode ? undefined : data.modsFolderPath
      );
    } else if (patch.modsFolderPath !== undefined) {
      dispatchQueue({ type: 'SET_TARGET_FOLDER', path: data.modsFolderPath });
      await scanModsFolder();
      void fcpProject.loadReposAndCheck(true, data.modsFolderPath);
      void escpProject.loadReposAndCheck(true, data.modsFolderPath);
    } else if (patch.modsConfigPath !== undefined) {
      await scanModsFolder();
    }
  };

  // Resolve and persist selected RimWorld or Mods folder
  const applyResolvedModsFolder = async (selectedPath: string) => {
    const data = await desktopApi.resolveModsFolder(selectedPath);
    setConfig(data.config);
    dispatchQueue({ type: 'SET_TARGET_FOLDER', path: data.resolvedPath });

    if (data.autoResolvedFromExe) {
      const msg = data.createdModsDir
        ? 'RimWorldWin64.exe found — created and selected Mods subfolder'
        : 'RimWorldWin64.exe found — resolved to Mods subfolder';
      setResolutionNote(msg);
      showToast(msg);
    } else {
      setResolutionNote(null);
      showToast(`Mods folder set to ${data.resolvedPath}`);
    }
    await scanModsFolder();
    void fcpProject.loadReposAndCheck(true, data.resolvedPath);
    void escpProject.loadReposAndCheck(true, data.resolvedPath);
  };

  const handleProvisionInstance = useCallback(
    async (input: ProvisionInstanceInput) => {
      const res = await desktopApi.provisionInstance(input);
      setInstances(res.instances);
      setActiveInstanceId(res.activeInstanceId);
      setRimSortStatus(res.rimsortDetection);
      setConfig((prev) => ({
        ...prev,
        activeInstanceId: res.activeInstanceId,
        instanceMode:
          input.activateInstanceMode === true ? true : prev.instanceMode,
      }));
      const backendLabel =
        res.backend === 'rimsort' ? 'RimSort' : 'Standalone';
      appendQueueLog(
        'info',
        `Provisioned ${backendLabel} instance "${res.instance.name}" (${res.activeModCount} active mods in ModsConfig.xml, RimWorld ${res.rimWorldVersion}) at ${res.instanceRoot}`
      );
      if (res.warning) {
        appendQueueLog('warn', res.warning);
        showToast(res.warning);
      } else {
        showToast(
          `Provisioned ${backendLabel} instance "${res.instance.name}"`
        );
      }
      await refreshInstancesAndMods(res.modsDir);
      return res;
    },
    [appendQueueLog, refreshInstancesAndMods, showToast]
  );

  const handleSyncInstanceToRimSort = useCallback(
    async (id: string) => {
      const res = await desktopApi.syncInstanceToRimSort(id);
      await refreshRimSortStatus();
      if (res.updated) {
        showToast(`Synced instance to RimSort (${res.settingsJsonPath})`);
      } else {
        showToast(res.warning || 'Could not sync instance to RimSort.');
      }
      return res;
    },
    [refreshRimSortStatus, showToast]
  );

  const handleCreateInstance = async (input: {
    name: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
    setActive?: boolean;
  }) => {
    if (!input.modsFolderPath?.trim()) {
      await handleProvisionInstance({
        name: input.name,
        description: input.description,
        setActive: input.setActive,
        backend: config.instanceBackend,
      });
      return;
    }
    const res = await desktopApi.createInstance(input);
    setInstances(res.instances);
    setActiveInstanceId(res.activeInstanceId);
    setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId }));
    showToast(`Created instance "${res.instance.name}"`);
    await refreshInstancesAndMods(res.instance.modsFolderPath);
  };

  const handleUpdateInstance = async (input: {
    id: string;
    name?: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
  }) => {
    const res = await desktopApi.updateInstance(input);
    setInstances(res.instances);
    showToast(`Updated instance "${res.instance.name}"`);
    if (res.instance.id === activeInstanceId) {
      await refreshInstancesAndMods(res.instance.modsFolderPath);
    }
  };

  const handleDeleteInstance = async (id: string) => {
    const target = instances.find((i) => i.id === id);
    const res = await desktopApi.deleteInstance(id);
    setInstances(res.instances);
    setActiveInstanceId(res.activeInstanceId);
    setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId }));
    showToast(`Removed instance "${target?.name ?? id}"`);
    await refreshInstancesAndMods();
  };

  const handleSelectActiveInstance = async (id: string) => {
    const res = await desktopApi.setActiveInstance(id);
    setActiveInstanceId(res.activeInstanceId);
    setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId }));
    if (res.activeInstance) {
      if (config.instanceBackend === 'rimpy') {
        try {
          const syncRes = await desktopApi.syncInstanceToRimPy(id);
          if (syncRes.warning) {
            showToast(syncRes.warning);
          } else {
            showToast(
              `Active instance: ${res.activeInstance.name} (RimPy paths updated)`
            );
          }
        } catch {
          showToast(`Active instance: ${res.activeInstance.name}`);
        }
      } else if (
        config.instanceBackend !== 'standalone' &&
        rimSortStatus?.present
      ) {
        try {
          const syncRes = await desktopApi.syncInstanceToRimSort(id);
          if (syncRes.warning) {
            showToast(syncRes.warning);
          } else {
            showToast(
              `Active instance: ${res.activeInstance.name} (RimSort updated)`
            );
          }
        } catch {
          showToast(`Active instance: ${res.activeInstance.name}`);
        }
      } else {
        showToast(`Active instance: ${res.activeInstance.name}`);
      }
      await refreshInstancesAndMods(res.activeInstance.modsFolderPath);
    }
  };

  const handleChangeModsFolder = async () => {
    const nativeResult = await tryNativeDirectoryPicker();
    if (nativeResult.handled) {
      if (nativeResult.path) {
        try {
          await applyResolvedModsFolder(nativeResult.path);
        } catch (err) {
          showToast((err as Error).message);
        }
      }
      return;
    }
    setPickerOpen(true);
  };

  const handleOpenModsFolder = async () => {
    try {
      const data = await desktopApi.openFolder(effectiveModsFolderPath);
      showToast(data.message || `Target folder: ${effectiveModsFolderPath}`);
    } catch {
      showToast(`Active folder: ${effectiveModsFolderPath}`);
    }
  };

  // Subscribe to RimSort settings.json changes for two-way instance sync
  useEffect(() => {
    if (!window.electronAPI?.onRimSortSettingsSynced) return;
    return window.electronAPI.onRimSortSettingsSynced((payload) => {
      setInstances(payload.instances);
      setActiveInstanceId(payload.activeInstanceId);
      setConfig((prev) => ({
        ...prev,
        activeInstanceId: payload.activeInstanceId,
        instanceMode: true,
      }));
      const active = payload.instances.find(
        (i) => i.id === payload.activeInstanceId
      );
      if (active) {
        showToast(`Synced active instance from RimSort: ${active.name}`);
        void refreshInstancesAndMods(active.modsFolderPath);
      }
    });
  }, [refreshInstancesAndMods, showToast]);

  // Subscribe to SteamCMD download progress IPC events
  useEffect(() => {
    if (!window.electronAPI) return;
    return window.electronAPI.onSteamCmdDownloadProgress((ev) => {
      dispatchQueue({
        type: 'UPDATE_PROGRESS',
        id: ev.queueItemId,
        progress: ev.progress,
        statusText: ev.statusText,
      });
      if (ev.logLine) {
        const important =
          ev.level === 'warn' ||
          ev.logLine.includes('About/About.xml') ||
          ev.logLine.includes('Installed ') ||
          ev.logLine.includes('Backed up') ||
          ev.logLine.includes('Running SteamCMD') ||
          ev.logLine.includes('Success.') ||
          ev.logLine.includes('Copying ');
        if (important) {
          appendQueueLog(ev.level ?? 'info', ev.logLine);
        }
      }
    });
  }, [appendQueueLog]);

  // Resume sequential queue when unpaused
  useEffect(() => {
    if (!queuePaused && activeDownloadId === null) {
      dispatchQueue({ type: 'START_NEXT', paused: false });
    }
  }, [queuePaused, activeDownloadId]);

  // Strict sequential SteamCMD download worker: runs one active item at a time
  useEffect(() => {
    if (!activeDownloadId) return;
    if (runningDownloadIdRef.current === activeDownloadId) return;

    const activeItem = queue.find(
      (i) => i.id === activeDownloadId && i.status === 'Downloading'
    );
    if (!activeItem) return;

    runningDownloadIdRef.current = activeItem.id;

    (async () => {
      try {
        if (!window.electronAPI) {
          throw new Error(
            'SteamCMD execution requires the Electron desktop app.'
          );
        }

        const result = await window.electronAPI.downloadWorkshopMod({
          queueItemId: activeItem.id,
          workshopId: activeItem.workshopId,
          targetFolder: activeItem.targetFolder || effectiveModsFolderPath,
          backupUpdatedMods: config.backupUpdatedMods,
        });

        if (result.ok) {
          await scanModsFolder();
          dispatchQueue({
            type: 'COMPLETE_ITEM',
            id: activeItem.id,
            modName: result.modName,
            paused: queuePausedRef.current,
          });
          const label = result.modName || activeItem.name;
          setStatusMessage(`Downloaded & installed ${label}. Waiting...`);
          showToast(`Installed ${label} (${activeItem.workshopId})`);
        } else {
          const errMsg = result.error || 'SteamCMD download failed.';
          appendQueueLog(
            'warn',
            `[${activeItem.workshopId}] ${errMsg}`
          );
          dispatchQueue({
            type: 'FAIL_ITEM',
            id: activeItem.id,
            errorMessage: errMsg,
            paused: queuePausedRef.current,
          });
          setStatusMessage(`Error downloading ${activeItem.name}: ${errMsg}`);
          showToast(`Failed: ${activeItem.name}`);
        }
      } catch (err) {
        const errMsg = (err as Error).message;
        appendQueueLog('warn', `[${activeItem.workshopId}] ${errMsg}`);
        dispatchQueue({
          type: 'FAIL_ITEM',
          id: activeItem.id,
          errorMessage: errMsg,
          paused: queuePausedRef.current,
        });
      } finally {
        if (runningDownloadIdRef.current === activeItem.id) {
          runningDownloadIdRef.current = null;
        }
        setIsUpdating(false);
      }
    })();
  }, [
    activeDownloadId,
    queue,
    effectiveModsFolderPath,
    config.backupUpdatedMods,
    scanModsFolder,
    appendQueueLog,
    showToast,
  ]);

  // Auto-provision RimWorld instance when a Workshop modpack download batch completes
  useEffect(() => {
    if (workshopBatchIdsRef.current.size === 0) return;
    const hasPending = queue.some(
      (q) => q.status === 'Queued' || q.status === 'Downloading'
    );
    if (hasPending) return;

    const batchIds = new Set(workshopBatchIdsRef.current);
    workshopBatchIdsRef.current.clear();

    const extractedFromBatch = queue.filter(
      (q) => batchIds.has(q.id) && q.status === 'Extracted'
    );
    if (extractedFromBatch.length === 0) return;
    if (!config.autoProvisionInstances || !window.electronAPI) return;

    const targetName =
      config.instanceMode && activeInstance
        ? activeInstance.name
        : lastWorkshopRootTitleRef.current ||
          `Modpack-${new Date().toISOString().slice(0, 10)}`;
    const updatingExistingInstance = Boolean(
      config.instanceMode && activeInstance
    );

    void handleProvisionInstance({
      name: targetName,
      sourceModsFolder: effectiveModsFolderPath,
      copySourceMods: !updatingExistingInstance,
      backend: config.instanceBackend,
      setActive: true,
      activateInstanceMode: true,
    }).catch((err) => {
      const msg = `Auto-provisioning failed: ${(err as Error).message}`;
      appendQueueLog('warn', msg);
      showToast(msg);
    });
  }, [
    queue,
    config.autoProvisionInstances,
    config.instanceMode,
    config.instanceBackend,
    activeInstance,
    effectiveModsFolderPath,
    handleProvisionInstance,
    appendQueueLog,
    showToast,
  ]);

  // Updater handlers
  const handleToggleUpdaterSelect = (id: string) => {
    setSelectedUpdaterIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleUpdaterSelectAll = (visibleIds: string[]) => {
    const allSelected =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedUpdaterIds.includes(id));
    if (allSelected) {
      setSelectedUpdaterIds((prev) =>
        prev.filter((id) => !visibleIds.includes(id))
      );
    } else {
      setSelectedUpdaterIds((prev) =>
        Array.from(new Set([...prev, ...visibleIds]))
      );
    }
  };

  const handleManualUpdate = (targetIds: string[]) => {
    if (targetIds.length === 0) {
      setStatusMessage('All mods are already up to date. Waiting...');
      return;
    }

    const modsToUpdate = updaterMods.filter((m) => targetIds.includes(m.id));
    const workshopMods = modsToUpdate.filter((m) => /^\d{5,12}$/.test(m.folder));

    if (workshopMods.length === 0) {
      setStatusMessage(
        'Selected mods do not have numeric Steam Workshop folder IDs.'
      );
      showToast('No numeric Steam Workshop IDs in selection.');
      return;
    }

    setIsUpdating(true);
    setStatusMessage(
      config.backupUpdatedMods
        ? `Backing up and queuing ${workshopMods.length} mod(s) for SteamCMD...`
        : `Queuing ${workshopMods.length} mod(s) for SteamCMD update...`
    );

    const activeQueuedIds = new Set(
      queueRef.current
        .filter((q) => q.status === 'Downloading' || q.status === 'Queued')
        .map((q) => q.workshopId)
    );

    const additions: QueueItem[] = workshopMods
      .filter((m) => !activeQueuedIds.has(m.folder))
      .map((m, idx) => ({
        id: `q-upd-${m.folder}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        workshopId: m.folder,
        name: m.modName,
        source: 'Updater',
        sizeLabel: m.downloadSize,
        sizeMb: m.sizeMb,
        progress: 0,
        status: 'Queued',
        targetFolder: effectiveModsFolderPath,
        addedAt: nowTimeString(),
        author: m.author,
        version: m.steamVersion,
        gameVersions: m.supportedVersions,
      }));

    if (additions.length === 0) {
      setIsUpdating(false);
      showToast('Selected mod(s) are already queued or downloading.');
      return;
    }

    dispatchQueue({ type: 'ENQUEUE', items: additions, paused: queuePaused });
    setSelectedUpdaterIds([]);
    showToast(`Queued ${additions.length} mod(s) for SteamCMD update.`);
  };

  const handleResetUpdater = () => {
    setSelectedUpdaterIds([]);
    setIsUpdating(false);
    setStatusMessage('Waiting...');
    scanModsFolder();
    showToast(`Rescanned ${effectiveModsFolderPath}`);
  };

  // Multi-tab browser handlers
  const handleNewBrowserTab = useCallback(
    (initialUrl?: string, activate = true) => {
      tabCounterRef.current += 1;
      const newTab = createHomeTab(tabCounterRef.current, initialUrl);
      setBrowserTabs((prev) => [...prev, newTab]);
      if (activate) {
        setActiveBrowserTabId(newTab.id);
      }
    },
    []
  );

  const handleCloseBrowserTab = (id: string) => {
    setBrowserTabs((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        tabCounterRef.current += 1;
        const fresh = createHomeTab(tabCounterRef.current);
        setActiveBrowserTabId(fresh.id);
        return [fresh];
      }
      if (id === activeBrowserTabId) {
        setActiveBrowserTabId(remaining[remaining.length - 1].id);
      }
      return remaining;
    });
  };

  const handleUpdateBrowserTab = useCallback(
    (id: string, updater: (tab: BrowserTab) => BrowserTab) => {
      setBrowserTabs((prev) =>
        prev.map((tab) => (tab.id === id ? updater(tab) : tab))
      );
    },
    []
  );

  // Enqueue Workshop 294100 mod (and missing prerequisite dependencies ahead of main mod when enabled)
  const handleDownloadWorkshopId = useCallback(
    async (rawWorkshopId: string) => {
      const workshopId = extractWorkshopId(rawWorkshopId) ?? rawWorkshopId.trim();
      if (!/^\d{5,12}$/.test(workshopId)) {
        showToast(`Invalid Workshop ID: ${rawWorkshopId}`);
        return;
      }

      showToast(`Checking Workshop item ${workshopId}...`);

      let rootDetails;
      let orderedDepIds: string[] = [];
      let detailsById: Record<
        string,
        {
          workshopId: string;
          title: string;
          author: string;
          fileSizeLabel: string;
          sizeMb: number;
        }
      > = {};

      try {
        const resolution =
          await desktopApi.resolveWorkshopDependencies(workshopId);
        rootDetails = resolution.rootItem;
        orderedDepIds = resolution.orderedDependencyIds;
        detailsById = resolution.detailsById;
      } catch {
        const catalogEntry = WORKSHOP_CATALOG.find(
          (w) => w.workshopId === workshopId
        );
        rootDetails = {
          workshopId,
          title: catalogEntry?.title ?? `Workshop Mod ${workshopId}`,
          author: catalogEntry?.author ?? 'Steam Workshop',
          fileSizeLabel: catalogEntry?.fileSize ?? 'SteamCMD',
          sizeMb: catalogEntry?.sizeMb ?? 1.0,
          requiredWorkshopIds: catalogEntry?.dependencies ?? [],
          url: `https://steamcommunity.com/sharedfiles/filedetails/?id=${workshopId}`,
        };
        orderedDepIds = catalogEntry?.dependencies ?? [];
      }

      // Scan disk fresh so already-installed dependencies are accurately skipped
      let installedIds = new Set(downloadedMods.map((d) => d.folder));
      try {
        const scanned = await desktopApi.scanMods();
        installedIds = new Set(scanned.mods.map((m) => m.folder));
      } catch {
        // keep current downloadedMods set
      }

      const activeQueuedIds = new Set(
        queueRef.current
          .filter((q) => q.status === 'Downloading' || q.status === 'Queued')
          .map((q) => q.workshopId)
      );

      const missingDepIds = orderedDepIds.filter(
        (depId) => !installedIds.has(depId) && !activeQueuedIds.has(depId)
      );
      const isMainAlreadyQueued = activeQueuedIds.has(workshopId);

      const makeQueueItem = (id: string): QueueItem => {
        const detail = detailsById[id];
        const catalog = WORKSHOP_CATALOG.find((w) => w.workshopId === id);
        return {
          id: `q-ws-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          workshopId: id,
          name:
            detail?.title ??
            catalog?.title ??
            (id === workshopId ? rootDetails.title : `Workshop Mod ${id}`),
          source: 'Workshop',
          sizeLabel:
            detail?.fileSizeLabel ?? catalog?.fileSize ?? 'SteamCMD',
          sizeMb: detail?.sizeMb ?? catalog?.sizeMb ?? 1.0,
          progress: 0,
          status: 'Queued',
          targetFolder: effectiveModsFolderPath,
          addedAt: nowTimeString(),
          author: detail?.author ?? catalog?.author ?? 'Steam Workshop',
          version: catalog?.version ?? '1.5.0',
          description: catalog?.description ?? '',
          gameVersions: catalog?.gameVersions ?? ['1.5'],
        };
      };

      const itemsToEnqueue: QueueItem[] = [];
      const queuedDepItems: QueueItem[] = [];

      if (config.autoDownloadDependencies && missingDepIds.length > 0) {
        for (const depId of missingDepIds) {
          const depItem = makeQueueItem(depId);
          itemsToEnqueue.push(depItem);
          queuedDepItems.push(depItem);
        }
      }

      if (!isMainAlreadyQueued) {
        itemsToEnqueue.push(makeQueueItem(workshopId));
      }

      if (itemsToEnqueue.length === 0) {
        const msg = `${rootDetails.title} (${workshopId}) is already downloading or queued.`;
        appendQueueLog('info', msg);
        showToast(msg);
        return;
      }

      const startingNow =
        !queuePausedRef.current && activeDownloadId === null;
      lastWorkshopRootTitleRef.current = rootDetails.title;
      for (const item of itemsToEnqueue) {
        workshopBatchIdsRef.current.add(item.id);
      }
      dispatchQueue({
        type: 'ENQUEUE',
        items: itemsToEnqueue,
        paused: queuePausedRef.current,
      });

      if (queuedDepItems.length > 0) {
        const depListText = queuedDepItems
          .map((d) => `${d.name} (${d.workshopId})`)
          .join(' -> ');
        const logMsg = `Auto-queued ${queuedDepItems.length} missing dependency(s) ahead of ${rootDetails.title} (${workshopId}): ${depListText}.`;
        appendQueueLog('info', logMsg);
        setStatusMessage(logMsg);
        showToast(
          `Queued ${queuedDepItems.length} dependency(s) + ${rootDetails.title}`
        );
      } else if (!config.autoDownloadDependencies && missingDepIds.length > 0) {
        const skipMsg = `Auto-dependencies skipped for ${rootDetails.title} (${workshopId}) — autoDownloadDependencies is disabled; missing: ${missingDepIds.join(', ')}.`;
        appendQueueLog('warn', skipMsg);
        setStatusMessage(skipMsg);
        showToast(`Queued ${rootDetails.title} (auto-dependencies off)`);
      } else {
        const baseMsg = startingNow
          ? `Downloading ${rootDetails.title} (${workshopId})...`
          : `Queued ${rootDetails.title} (${workshopId})`;
        appendQueueLog(
          'info',
          orderedDepIds.length > 0
            ? `${baseMsg} (all required dependencies already installed or queued).`
            : baseMsg
        );
        setStatusMessage(baseMsg);
        showToast(baseMsg);
      }
    },
    [
      config.autoDownloadDependencies,
      effectiveModsFolderPath,
      downloadedMods,
      activeDownloadId,
      appendQueueLog,
      showToast,
    ]
  );

  useEffect(() => {
    if (!window.electronAPI?.onWorkshopContextMenu) return;
    return window.electronAPI.onWorkshopContextMenu((payload) => {
      setContextMenu({
        x: Math.min(payload.x, window.innerWidth - 250),
        y: Math.min(payload.y + 80, window.innerHeight - 220),
        linkUrl: payload.linkUrl,
        pageUrl: payload.pageUrl,
        linkWorkshopId: payload.linkWorkshopId,
        pageWorkshopId: payload.pageWorkshopId,
      });
    });
  }, []);

  // Listen to right-click context actions and target=_blank tabs from <webview>
  useEffect(() => {
    if (!window.electronAPI) return;
    return window.electronAPI.onWorkshopContextAction((payload) => {
      if (payload.action === 'download' && payload.workshopId) {
        handleDownloadWorkshopId(payload.workshopId);
      } else if (payload.action === 'open-tab' && payload.url) {
        setActiveTab('downloader');
        handleNewBrowserTab(payload.url);
      }
    });
  }, [handleDownloadWorkshopId, handleNewBrowserTab]);

  const handleStartQueueItem = (id: string) => {
    setQueuePaused(false);
    dispatchQueue({ type: 'START_ITEM', id });
  };

  const handleRetryQueueItem = (id: string) => {
    setQueuePaused(false);
    dispatchQueue({ type: 'RETRY_ITEM', id, paused: false });
  };

  const handleRetryAllErrors = () => {
    setQueuePaused(false);
    dispatchQueue({ type: 'RETRY_ALL_ERRORS', paused: false });
  };

  const handleRemoveQueueItem = (id: string) => {
    dispatchQueue({ type: 'REMOVE_ITEM', id });
  };

  const handleClearCompletedQueue = () => {
    dispatchQueue({ type: 'CLEAR_COMPLETED' });
  };

  const handleToggleDownloadedEnabled = (id: string) => {
    setDownloadedMods((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
    );
  };

  const handleRequeueDownloadedMod = (mod: DownloadedMod) => {
    if (/^\d{5,12}$/.test(mod.folder)) {
      handleDownloadWorkshopId(mod.folder);
      return;
    }
    showToast(`${mod.name} is not a numeric Steam Workshop folder.`);
  };

  const handleRemoveDownloadedMod = async (id: string) => {
    const target = downloadedMods.find((m) => m.id === id);
    setDownloadedMods((prev) => prev.filter((m) => m.id !== id));
    if (!target) return;
    try {
      await desktopApi.deleteModFolder(target.folder);
      await scanModsFolder();
      showToast(`Removed ${target.name} from ${effectiveModsFolderPath}`);
    } catch {
      // ignore transient delete error
    }
  };

  const activeDownloadCount = queue.filter(
    (q) => q.status === 'Downloading' || q.status === 'Queued'
  ).length;

  return (
    <I18nProvider language={config.language}>
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        instanceMode={config.instanceMode}
        showCollabProjects={Boolean(config.showCollabProjects)}
        queueCount={queue.length}
        activeDownloadCount={activeDownloadCount}
        onToggleQueue={() => setQueueOpen((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <ModsFolderBar
        modsFolderPath={effectiveModsFolderPath}
        onChangeFolder={handleChangeModsFolder}
        onOpenFolder={handleOpenModsFolder}
        resolutionNote={resolutionNote}
        instanceMode={config.instanceMode}
        instances={instances}
        activeInstance={activeInstance}
        onSelectInstance={(id) => void handleSelectActiveInstance(id)}
        onManageInstances={() => setActiveTab('instances')}
      />

      <main className="flex-1 min-h-0 flex flex-col relative">
        {appUpdateInfo && (
          <div className="fixed top-14 left-4 z-50 flex items-center gap-2.5 px-3.5 py-2 rounded-md bg-[var(--bg-surface-elevated)] border border-[var(--accent)]/70 shadow-xl text-[12px] text-[var(--text-heading)]">
            <span>
              RIMU update available (<strong>{appUpdateInfo.latestVersion}</strong>)
            </span>
            {appUpdateInfo.downloadUrl && (
              <button
                type="button"
                disabled={installingAppUpdate}
                onClick={async () => {
                  if (!appUpdateInfo.downloadUrl) return;
                  setInstallingAppUpdate(true);
                  showToast('Downloading update and restarting...');
                  const res = await desktopApi.installAppUpdate(
                    appUpdateInfo.downloadUrl
                  );
                  if (!res.ok) {
                    setInstallingAppUpdate(false);
                    showToast(res.error || 'Failed to install update.');
                  }
                }}
                className="px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[11.5px] font-semibold text-[var(--accent-fg)] transition-colors"
              >
                {installingAppUpdate ? 'Installing...' : 'Install'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAppUpdateInfo(null)}
              aria-label="Dismiss update notification"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1"
            >
              ×
            </button>
          </div>
        )}
        <div key={activeTab} className="flex-1 flex flex-col min-h-0 rimu-page-enter">
        {activeTab === 'updater' && (
          <UpdaterView
            mods={updaterMods}
            selectedIds={selectedUpdaterIds}
            onToggleSelect={handleToggleUpdaterSelect}
            onToggleSelectAll={handleToggleUpdaterSelectAll}
            backupEnabled={config.backupUpdatedMods}
            onToggleBackup={(checked) =>
              handleSaveConfig({ backupUpdatedMods: checked }).catch(() => {})
            }
            rimWorldFolder={effectiveModsFolderPath}
            onOpenRimWorldFolder={handleOpenModsFolder}
            onManualUpdate={handleManualUpdate}
            onReset={handleResetUpdater}
            statusMessage={statusMessage}
            isUpdating={isUpdating}
            steamCmdPhase={steamCmdPhase}
            steamCmdLabel={steamCmdLabel}
          />
        )}

        {activeTab === 'downloader' && (
          <DownloaderView
            tabs={browserTabs}
            activeTabId={activeBrowserTabId}
            modsFolderPath={effectiveModsFolderPath}
            steamCmdPath={config.steamCmdPath}
            queue={queue}
            onSelectTab={setActiveBrowserTabId}
            onNewTab={handleNewBrowserTab}
            onCloseTab={handleCloseBrowserTab}
            onUpdateTab={handleUpdateBrowserTab}
            queueCount={queue.length}
            onToggleQueue={() => setQueueOpen((v) => !v)}
            onDownloadWorkshopId={handleDownloadWorkshopId}
          />
        )}

        {activeTab === 'downloaded' && (
          <DownloadedModsView
            mods={downloadedMods}
            targetFolder={effectiveModsFolderPath}
            onToggleEnabled={handleToggleDownloadedEnabled}
            onRequeueMod={handleRequeueDownloadedMod}
            onRemoveMod={handleRemoveDownloadedMod}
          />
        )}

        {activeTab === 'fcp' && (
          <FcpGitView
            projectName="Fallout Collaboration Project"
            shortCode="FCP"
            githubOrgName="FalloutCollaborationProject"
            repoPrefix="FCP-*"
            modsFolderPath={effectiveModsFolderPath}
            installed={fcpProject.installed}
            available={fcpProject.available}
            rateLimit={fcpProject.rateLimit}
            githubError={fcpProject.githubError}
            loading={fcpProject.loading}
            checkingRepos={fcpProject.checkingRepos}
            logs={fcpProject.logs}
            runningJob={fcpProject.runningJob}
            onRefreshRepos={() => void fcpProject.loadReposAndCheck(true)}
            onCheckUpdates={(repos) => void fcpProject.checkUpdates(repos)}
            onRunGitAction={fcpProject.runGitAction}
            onClearLogs={fcpProject.clearLogs}
          />
        )}

        {activeTab === 'escp' && (
          <FcpGitView
            projectName="Elder Scrolls Collaboration Project"
            shortCode="ESCP"
            githubOrgName="ElderScrollsCollaborationProject"
            repoPrefix="ESCP-*"
            modsFolderPath={effectiveModsFolderPath}
            installed={escpProject.installed}
            available={escpProject.available}
            rateLimit={escpProject.rateLimit}
            githubError={escpProject.githubError}
            loading={escpProject.loading}
            checkingRepos={escpProject.checkingRepos}
            logs={escpProject.logs}
            runningJob={escpProject.runningJob}
            onRefreshRepos={() => void escpProject.loadReposAndCheck(true)}
            onCheckUpdates={(repos) => void escpProject.checkUpdates(repos)}
            onRunGitAction={escpProject.runGitAction}
            onClearLogs={escpProject.clearLogs}
          />
        )}

        {activeTab === 'instances' && config.instanceMode && (
          <InstancesView
            instancesFolder={config.instancesFolder}
            instances={instances}
            activeInstanceId={activeInstanceId}
            rimSortStatus={rimSortStatus}
            onRefreshRimSort={refreshRimSortStatus}
            onSyncInstanceToRimSort={handleSyncInstanceToRimSort}
            onChangeInstancesFolder={async (folder) => {
              await handleSaveConfig({ instancesFolder: folder });
            }}
            onCreateInstance={handleCreateInstance}
            onUpdateInstance={handleUpdateInstance}
            onDeleteInstance={handleDeleteInstance}
            onSelectActiveInstance={handleSelectActiveInstance}
          />
        )}

        {toastText && (
          <div
            role="status"
            className="fixed bottom-12 right-5 z-40 px-4 py-2.5 rounded-md bg-[var(--bg-surface-elevated)] border border-[var(--accent)]/60 shadow-xl text-[12.5px] font-medium text-[var(--text-heading)]"
          >
            {toastText}
          </div>
        )}
        </div>
      </main>

      <DownloadQueueDrawer
        isOpen={queueOpen}
        onClose={() => setQueueOpen(false)}
        queue={queue}
        activeDownloadId={activeDownloadId}
        isPaused={queuePaused}
        onTogglePause={() => setQueuePaused((p) => !p)}
        targetFolder={effectiveModsFolderPath}
        onChangeTargetFolder={(path) =>
          handleSaveConfig({ modsFolderPath: path }).catch(() => {})
        }
        onStartItem={handleStartQueueItem}
        onRetryItem={handleRetryQueueItem}
        onRemoveItem={handleRemoveQueueItem}
        onRetryAllErrors={handleRetryAllErrors}
        onClearCompleted={handleClearCompletedQueue}
        queueLogs={queueLogs}
        onClearLogs={() => setQueueLogs([])}
        onProvisionInstance={async (name) => {
          await handleProvisionInstance({
            name,
            sourceModsFolder: effectiveModsFolderPath,
            copySourceMods: true,
            backend: config.instanceBackend,
            setActive: true,
            activateInstanceMode: true,
          });
        }}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={config}
        rimSortStatus={rimSortStatus}
        onRefreshRimSort={refreshRimSortStatus}
        instances={instances}
        onMigrateSingleInstall={async (input) => {
          const res = await desktopApi.migrateSingleInstall({
            ...input,
            backend: config.instanceBackend,
          });
          setInstances(res.instances);
          setActiveInstanceId(res.activeInstanceId);
          setRimSortStatus(res.rimsortDetection);
          setConfig((prev) => ({
            ...prev,
            activeInstanceId: res.activeInstanceId,
            instanceMode: true,
          }));
          if (res.warning) {
            showToast(res.warning);
          } else {
            showToast(
              `Migrated ${res.migratedModsCount} mods, ${res.migratedConfigCount} config files, ${res.migratedSavesCount} saves to "${res.instance.name}"`
            );
          }
          await refreshInstancesAndMods(res.modsDir);
        }}
        onSaveConfig={handleSaveConfig}
        onChangeModsFolder={handleChangeModsFolder}
        onOpenModsFolder={handleOpenModsFolder}
        steamCmdPhase={steamCmdPhase}
        steamCmdLabel={steamCmdLabel}
        steamCmdLogs={steamCmdLogs}
        onAutoDetectSteamCmd={startSteamCmdAutoSetup}
      />

      <DirectoryPickerModal
        isOpen={pickerOpen}
        initialPath={effectiveModsFolderPath}
        onClose={() => setPickerOpen(false)}
        onSelectPath={applyResolvedModsFolder}
      />

      <FirstRunSetupModal
        isOpen={firstRunOpen}
        config={config}
        rimSortStatus={rimSortStatus}
        rimPyStatus={rimPyStatus}
        onComplete={async (patch) => {
          await handleSaveConfig(patch);
          setFirstRunOpen(false);
          showToast('RIMU setup complete!');
        }}
      />

      {contextMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            className="fixed w-64 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] py-1.5 shadow-2xl text-[12.5px] text-[var(--text-primary)]"
          >
            {contextMenu.linkWorkshopId && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const id = contextMenu.linkWorkshopId!;
                    setContextMenu(null);
                    void handleDownloadWorkshopId(id);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-selected)] hover:text-[var(--text-heading)]"
                >
                  Download Workshop Mod ({contextMenu.linkWorkshopId})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const url = contextMenu.linkUrl;
                    setContextMenu(null);
                    handleNewBrowserTab(url, false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-selected)] hover:text-[var(--text-heading)]"
                >
                  Open Workshop Link in New Tab
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = contextMenu.linkWorkshopId!;
                    setContextMenu(null);
                    void window.electronAPI?.copyText(id);
                    showToast(`Copied Workshop ID ${id}`);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-selected)] hover:text-[var(--text-heading)]"
                >
                  Copy Workshop ID ({contextMenu.linkWorkshopId})
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
              </>
            )}
            {!contextMenu.linkWorkshopId && contextMenu.linkUrl && (
              <button
                type="button"
                onClick={() => {
                  const url = contextMenu.linkUrl;
                  setContextMenu(null);
                  handleNewBrowserTab(url, false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-selected)] hover:text-[var(--text-heading)]"
              >
                Open Link in New Tab
              </button>
            )}
            {contextMenu.pageWorkshopId &&
              contextMenu.pageWorkshopId !== contextMenu.linkWorkshopId && (
                <button
                  type="button"
                  onClick={() => {
                    const id = contextMenu.pageWorkshopId!;
                    setContextMenu(null);
                    void handleDownloadWorkshopId(id);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-selected)] hover:text-[var(--text-heading)]"
                >
                  Download Current Page Mod ({contextMenu.pageWorkshopId})
                </button>
              )}
            {contextMenu.linkUrl && (
              <button
                type="button"
                onClick={() => {
                  const url = contextMenu.linkUrl;
                  setContextMenu(null);
                  void window.electronAPI?.copyText(url);
                  showToast('Copied link address');
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-selected)] hover:text-[var(--text-heading)]"
              >
                Copy Link Address
              </button>
            )}
          </div>
        </div>
      )}

      {modManagerChoiceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4">
            <h2 className="text-[15px] font-semibold text-[var(--text-heading)]">
              Both RimSort and RimPy Detected
            </h2>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Choose which mod manager RIMU should integrate with. The other will
              be disabled for instance provisioning (you can change this anytime
              in Settings).
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={async () => {
                  await handleSaveConfig({ instanceBackend: 'rimsort' });
                  setModManagerChoiceOpen(false);
                  showToast('Using RimSort (RimPy integration disabled).');
                }}
                className="px-3 py-2.5 rounded-md border border-[var(--accent)] bg-[var(--accent)]/15 hover:bg-[var(--accent)]/25 text-[12.5px] font-semibold text-[var(--text-heading)] transition-colors"
              >
                Use RimSort
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleSaveConfig({ instanceBackend: 'rimpy' });
                  setModManagerChoiceOpen(false);
                  showToast(
                    'Using RimPy with RIMU instances (RimSort disabled).'
                  );
                }}
                className="px-3 py-2.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] text-[12.5px] font-semibold text-[var(--text-heading)] transition-colors"
              >
                Use RimPy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </I18nProvider>
  );
}
