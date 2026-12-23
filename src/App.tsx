/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { DirectoryPickerModal } from './components/DirectoryPickerModal';
import { DownloadQueueDrawer } from './components/DownloadQueueDrawer';
import { DownloadedModsView } from './components/DownloadedModsView';
import { TexturesView } from './components/TexturesView';
import { LaunchModal } from './components/LaunchModal';
import { CommandPalette, type CommandItem } from './components/CommandPalette';
import { useNavItems } from './components/TopNav';
import { DownloaderView } from './components/DownloaderView';
import { FcpGitView } from './components/FcpGitView';
import { FirstRunSetupModal } from './components/FirstRunSetupModal';
import { InstancesView } from './components/InstancesView';
import { SharedPacksModal } from './components/SharedPacksModal';
import { ModInstallModal } from './components/ModInstallModal';
import { ModsFolderBar } from './components/ModsFolderBar';
import { PatchNotesPanel } from './components/PatchNotesPanel';
import { TroubleshootingView } from './components/TroubleshootingView';
import { CopyModsModal } from './components/CopyModsModal';
import { SettingsConflictModal } from './components/SettingsConflictModal';
import { SorterImportModal } from './components/SorterImportModal';
import {
  EMPTY_COLORS,
  applyCustomColors,
  applyCustomTheme,
  readColorsForTheme,
  writeCustomColors,
} from './utils/customColors';
import type {
  CopyInstanceModsResult,
  ModpackInstallProgress,
  ModpackInstallResult,
  SettingsConflictInfo,
} from './types/electron';
import {
  ModpackModal,
  type ModpackPreviewState,
} from './components/ModpackModal';
import { SettingsModal, SteamCmdPhase } from './components/SettingsModal';
import { APPEARANCE_EVENT } from './utils/appearance';
import { syncTitleBar } from './utils/windowChrome';
import { SideNav } from './components/SideNav';
import { TopNav } from './components/TopNav';
import { I18nProvider, useTranslation } from './i18n';
import { UpdaterView } from './components/UpdaterView';
import { DEFAULT_WORKSHOP_HOME, WORKSHOP_CATALOG } from './data/mockData';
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
import {
  collectInstalledWorkshopKeys,
  findMissingDependencyIds,
} from './utils/dependencies';
import { formatBytes } from './utils/downloadBytes';
import { analyzeLog } from './utils/logAnalysis';
import {
  emptyLogErrorSummary,
  summarizeLogByMod,
  type LogErrorSummary,
} from './utils/logModErrors';
import { reduceWarmTabsForMemoryPressure } from './utils/browserPrefs';
import { tryNativeDirectoryPicker } from './utils/folderPicker';
import { initialQueueState, queueReducer } from './utils/queue';
import {
  readCachedTheme,
  readUiPrefs,
  writeCachedTheme,
  writeUiPrefs,
} from './utils/uiPrefs';
import {
  readStoredTabs,
  restoreBrowserTab,
  writeStoredTabs,
} from './utils/browserTabsStore';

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


const APP_LAYOUT_INITIAL = readUiPrefs().appearanceLayout;

export default function App() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<MainTab>('updater');
  // The Git tab holds both collaboration projects, one shown at a time.
  const [collabPane, setCollabPane] = useState<'fcp' | 'escp'>('fcp');
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const collabPaneRef = useRef(collabPane);
  collabPaneRef.current = collabPane;
  // The remembered tab is applied once the config is loaded, so a saved
  // "Instances" tab is not restored while instance mode is still unknown.
  const uiPrefsRestoredRef = useRef(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queuePaused, setQueuePaused] = useState(false);
  // Opt-in: add downloads to the queue without starting them. Off by default,
  // and remembered, so a queued-only workflow survives a restart.
  const [queueOnlyMode, setQueueOnlyMode] = useState(
    () => readUiPrefs().queueWithoutStarting
  );
  const queueOnlyRef = useRef(queueOnlyMode);
  queueOnlyRef.current = queueOnlyMode;

  useEffect(() => {
    writeUiPrefs({ queueWithoutStarting: queueOnlyMode });
  }, [queueOnlyMode]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [resolutionNote, setResolutionNote] = useState<string | null>(null);

  // Remember where the user left off once startup has restored the tab: a
  // write before that would overwrite the saved tab with the default.
  useEffect(() => {
    if (!uiPrefsRestoredRef.current) return;
    writeUiPrefs({ mainTab: activeTab });
  }, [activeTab]);

  const [config, setConfig] = useState<AppConfig>({
    modsFolderPath: '',
    modsConfigPath: '',
    rimWorldExePath: '',
    // Empty until the saved config arrives: RIMU finds or installs SteamCMD
    // itself instead of assuming a path on one drive.
    steamCmdPath: '',
    // Seed from the theme the pre-paint script applied: with plain 'dark' here
    // the mount effect would repaint the default theme and then the loaded
    // config would switch it back, which is the startup flicker.
    theme: readCachedTheme() ?? 'dark',
    backupUpdatedMods: true,
    autoDownloadDependencies: true,
    autoUpdateMods: false,
    modUpdateCheckMinutes: 10,
    syncRimPyConfig: false,
    hasGithubToken: false,
    githubTokenMasked: '',
    instanceMode: false,
    activeInstanceId: '',
    instancesFolder: '',
    instanceBackend: 'auto',
    autoProvisionInstances: true,
    sharedPacksRepo: '',
  });
  const [instances, setInstances] = useState<GameInstance[]>([]);
  const [activeInstanceId, setActiveInstanceId] = useState<string>('');
  const [rimSortStatus, setRimSortStatus] =
    useState<RimSortDetectionStatus | null>(null);
  const [rimPyStatus, setRimPyStatus] =
    useState<RimPyDetectionStatus | null>(null);
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  const [appUpdateInfo, setAppUpdateInfo] = useState<{
    latestVersion: string;
    downloadUrl: string | null;
    releaseUrl: string;
  } | null>(null);
  const [installingAppUpdate, setInstallingAppUpdate] = useState(false);
  const [appUpdateProgress, setAppUpdateProgress] = useState<{
    phase: 'download' | 'verify' | 'launch';
    percent: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    linkUrl: string;
    pageUrl: string;
    linkWorkshopId: string | null;
    pageWorkshopId: string | null;
    /** Picture of the Steam page, under the menu while the page is out. */
    snapshot: string;
    /** Where the page sat, so the picture covers exactly that area. */
    pane: { x: number; y: number; width: number; height: number };
  } | null>(null);

  // Patch notes + extra mod sources
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [releaseInfo, setReleaseInfo] = useState<{
    version: string;
    notes: string;
    publishedAt: string;
    url: string;
  } | null>(null);
  const [patchNotesOpen, setPatchNotesOpen] = useState(false);
  const [patchNotesLoading, setPatchNotesLoading] = useState(false);
  const [patchNotesError, setPatchNotesError] = useState<string | null>(null);
  const [installOpen, setInstallOpen] = useState(false);

  const [copyModsTarget, setCopyModsTarget] = useState<GameInstance | null>(null);
  // Two settings folders holding separate configs: asked here, in the app.
  const [settingsConflict, setSettingsConflict] =
    useState<SettingsConflictInfo | null>(null);
  // One-time offer to copy a RimSort setup into RIMU. Asked once, at most.
  const [sorterImportOpen, setSorterImportOpen] = useState(false);

  // Modpack files: confirm, install progress, result.
  const [modpackPreview, setModpackPreview] =
    useState<ModpackPreviewState | null>(null);
  const [modpackProgress, setModpackProgress] =
    useState<ModpackInstallProgress | null>(null);
  const [modpackResult, setModpackResult] =
    useState<ModpackInstallResult | null>(null);
  const [modpackInstalling, setModpackInstalling] = useState(false);
  const [copyingHeldBack, setCopyingHeldBack] = useState(false);
  const [modpackGameLine, setModpackGameLine] = useState('');
  /** Mods folder the modpack import copies existing mods from ('' = none). */
  const [modpackCopyFrom, setModpackCopyFrom] = useState('');
  // Only meaningful outside instance mode: keep the current single install as
  // its own instance before the pack takes over.
  const [modpackImportCurrentSetup, setModpackImportCurrentSetup] =
    useState(true);
  const modpackImportIdRef = useRef('');

  useEffect(() => {
    if (!window.electronAPI?.getSettingsConflict) return;
    let cancelled = false;
    window.electronAPI
      .getSettingsConflict()
      .then((info) => {
        if (!cancelled) setSettingsConflict(info);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const [installTab, setInstallTab] = useState<'github' | 'file'>('github');

  const activeInstance = config.instanceMode
    ? instances.find((i) => i.id === activeInstanceId) ?? instances[0] ?? null
    : null;
  const effectiveModsFolderPath =
    config.instanceMode && activeInstance
      ? activeInstance.modsFolderPath
      : config.modsFolderPath;

  // Folders a modpack import can copy existing mods from: every instance, plus
  // the single install when RIMU is not in instance mode.
  const modpackCopySources = [
    ...instances.map((instance) => ({
      label: `Instance: ${instance.name}`,
      folder: instance.modsFolderPath,
    })),
    ...(!config.instanceMode && config.modsFolderPath
      ? [
          {
            label: 'My game folder (current Mods folder)',
            folder: config.modsFolderPath,
          },
        ]
      : []),
  ].filter(
    (source, index, all) =>
      Boolean(source.folder) &&
      all.findIndex((other) => other.folder === source.folder) === index
  );

  const [queueState, dispatchQueue] = useReducer(
    queueReducer,
    initialQueueState
  );
  const queue = queueState.items;
  const activeDownloadId = queueState.activeDownloadId;
  const queueRef = useRef<QueueItem[]>(queue);
  queueRef.current = queue;

  const runningDownloadIdRef = useRef<string | null>(null);
  // Set once while auto-update is waiting for RimWorld to close, so the queue
  // log gets one note instead of one per update check.
  const autoUpdatePausedByGameRef = useRef(false);
  // Game-log analysis: refreshed at launch and again once RimWorld closes, so
  // the Installed Mods list can badge the mods the log points at.
  const [logErrorSummary, setLogErrorSummary] = useState<LogErrorSummary>(
    emptyLogErrorSummary
  );
  const logModsRef = useRef<DownloadedMod[]>([]);
  const gameSessionStartedRef = useRef(false);
  const gameWasRunningRef = useRef(false);
  const gameLaunchedAtRef = useRef(0);
  const workshopBatchIdsRef = useRef<Set<string>>(new Set());
  const downloadWasActiveRef = useRef(false);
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
  useEffect(() => {
    logModsRef.current = downloadedMods;
  }, [downloadedMods]);

  const analyzeGameLog = useCallback(async () => {
    try {
      const log = await desktopApi.readGameLog();
      if (!log?.exists || !Array.isArray(log.lines) || log.lines.length === 0) {
        return;
      }
      const modRefs = logModsRef.current.map((mod) => ({
        packageId: mod.packageId,
        folder: mod.folder,
        name: mod.name,
      }));
      const report = analyzeLog(log.lines, modRefs);
      setLogErrorSummary(summarizeLogByMod(report));
    } catch {
      // A missing or unreadable log just leaves the badges hidden.
    }
  }, []);

  // Once at startup, and then while a game session started from RIMU runs, poll
  // for the game process and analyze the log right after it closes.
  useEffect(() => {
    void analyzeGameLog();
    const timer = window.setInterval(async () => {
      if (!gameSessionStartedRef.current) return;
      const running = await desktopApi.isGameRunning();
      if (running) {
        gameWasRunningRef.current = true;
        return;
      }
      const waited = Date.now() - gameLaunchedAtRef.current > 8000;
      if (gameWasRunningRef.current || waited) {
        gameSessionStartedRef.current = false;
        gameWasRunningRef.current = false;
        void analyzeGameLog();
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [analyzeGameLog]);
  // Read from RimWorld's Version.txt during the scan; '' when unknown.
  const [gameVersion, setGameVersion] = useState('');
  const [activeModOrder, setActiveModOrder] = useState<string[]>([]);
  const [selectedUpdaterIds, setSelectedUpdaterIds] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState('Waiting...');
  const [isUpdating, setIsUpdating] = useState(false);
  // True once Steam's published-file metadata for the current scan is in, so
  // the startup auto-update pass knows what is actually behind.
  const [updaterCheckDone, setUpdaterCheckDone] = useState(false);

  // Downloader multi-tab browser state. The open tabs are remembered between
  // launches; restored tabs only load when selected or kept warm by the
  // "Loaded" setting, so remembering many tabs costs no extra renderers.
  const restoredBrowserTabsRef = useRef(readStoredTabs());
  const tabCounterRef = useRef(restoredBrowserTabsRef.current.tabs.length + 1);
  const [browserTabs, setBrowserTabs] = useState<BrowserTab[]>(() => {
    const stored = restoredBrowserTabsRef.current.tabs;
    if (stored.length === 0) return [createHomeTab(1)];
    return stored.map(restoreBrowserTab);
  });
  const [activeBrowserTabId, setActiveBrowserTabId] = useState<string>(() => {
    const stored = restoredBrowserTabsRef.current;
    return stored.activeId || stored.tabs[0]?.id || createHomeTab(1).id;
  });

  // Remember the tab strip as it changes (titles and navigations included).
  useEffect(() => {
    const timer = window.setTimeout(
      () => writeStoredTabs(browserTabs, activeBrowserTabId),
      400
    );
    return () => window.clearTimeout(timer);
  }, [browserTabs, activeBrowserTabId]);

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

  // The browser pages live in the main process; lower the setting here too so it still
  // drops when the user is on another tab. Nothing is persisted besides the
  // "Loaded" preference itself.
  useEffect(() => {
    const unsubscribe = window.electronAPI?.onMemoryPressure?.((event) => {
      if (event.level !== 'high') return;
      const lowered = reduceWarmTabsForMemoryPressure();
      showToast(t('toasts.highMemoryUsageDetectedUnloadedBackgroundTabsLoa', { lowered: lowered }));
    });
    return () => unsubscribe?.();
  }, [t, showToast]);

  useEffect(() => {
    let active = true;
    void desktopApi
      .getAppVersion()
      .then((version) => {
        if (active && version) setAppVersion(version);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Patch notes are fetched the first time the panel is opened.
  useEffect(() => {
    if (!patchNotesOpen) return;
    // The startup update check can fill this in while the panel's own request
    // is still in flight. Clearing the flag here keeps the panel from sitting
    // on "Loading notes..." forever, since the guard stops the effect from
    // ever reaching the code that would finish it.
    if (releaseInfo) {
      setPatchNotesLoading(false);
      return;
    }
    let active = true;
    setPatchNotesLoading(true);
    setPatchNotesError(null);
    void desktopApi
      .checkAppUpdate()
      .then((res) => {
        if (!active) return;
        setReleaseInfo({
          version: res.latestVersion || res.currentVersion,
          notes: res.releaseNotes || '',
          publishedAt: res.releasePublishedAt || '',
          url: res.releaseUrl || '',
        });
        // Learning here that an update exists is what reveals the install
        // button, so a failed startup check does not hide it for good.
        if (res.updateAvailable && res.downloadUrl) {
          setAppUpdateInfo({
            latestVersion: res.latestVersion,
            downloadUrl: res.downloadUrl,
            releaseUrl: res.releaseUrl,
          });
        }
      })
      .catch(() => {
        if (active) setPatchNotesError('Could not load patch notes.');
      })
      .finally(() => {
        // Always cleared: the request may have been superseded by the startup
        // check, and that path never reaches this effect again.
        setPatchNotesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [patchNotesOpen, releaseInfo]);

  // Shared by the update banner and the patch notes panel: download the
  // matching release asset, verify it, run it, and let it relaunch RIMU.
  const handleInstallAppUpdate = useCallback(async () => {
    const downloadUrl = appUpdateInfo?.downloadUrl;
    if (!downloadUrl || installingAppUpdate) return;
    setInstallingAppUpdate(true);
    setAppUpdateProgress({ phase: 'download', percent: 0 });
    showToast(t('toasts.downloadingUpdateAndRestarting', 'Downloading update and restarting...'));
    const res = await desktopApi.installAppUpdate(downloadUrl);
    if (!res.ok) {
      setInstallingAppUpdate(false);
      setAppUpdateProgress(null);
      showToast(
        res.error || t('toasts.installFailed', 'Failed to install update.')
      );
    }
  }, [t, appUpdateInfo?.downloadUrl, installingAppUpdate, showToast]);

  // The main process streams the download, so the Install button can say what
  // it is doing instead of looking frozen until the app closes.
  useEffect(() => {
    if (!window.electronAPI?.onAppUpdateProgress) return;
    return window.electronAPI.onAppUpdateProgress((progress) =>
      setAppUpdateProgress({ phase: progress.phase, percent: progress.percent })
    );
  }, []);

  const installProgressLabel = !installingAppUpdate
    ? 'Install'
    : appUpdateProgress?.phase === 'launch'
      ? 'Restarting…'
      : appUpdateProgress?.phase === 'verify'
        ? 'Verifying…'
        : appUpdateProgress && appUpdateProgress.percent > 0
          ? `Downloading ${appUpdateProgress.percent}%`
          : 'Downloading…';

  // Where the main navigation lives. Kept in state so the shell can render the
  // top bar or the sidebar without remounting the views inside it.
  const [appLayout, setAppLayout] = useState(APP_LAYOUT_INITIAL);

  useEffect(() => {
    const sync = () => setAppLayout(readUiPrefs().appearanceLayout);
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);

  // Apply theme CSS variable attribute to root element. "custom" is a theme of
  // its own: its colors only apply while it is selected, and picking a preset
  // clears them so presets always look exactly as designed.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', config.theme);
    const colors = readColorsForTheme(config.theme);
    if (colors.accent || colors.background) {
      applyCustomTheme(colors);
    } else {
      applyCustomColors(EMPTY_COLORS);
      root.classList.toggle('dark', config.theme !== 'light');
    }
    // The pre-paint script reads the flat key, so it has to describe the theme
    // that is now active rather than whichever one was edited last.
    writeCustomColors(colors);
    // Cache it so the inline script in index.html can paint this theme on the
    // next start, before React and the saved config have loaded.
    writeCachedTheme(config.theme);
  }, [config.theme]);

  // Mirror ModsConfig.xml's active list into state: both the enabled flag and
  // the load-order position the Installed Mods tab renders.
  const applyActiveModIds = useCallback((ids: string[]) => {
    setActiveModOrder((prev) => {
      const next = ids.map((id) => id.toLowerCase());
      const unchanged =
        prev.length === next.length && prev.every((id, i) => id === next[i]);
      return unchanged ? prev : next;
    });
    const active = new Set(ids.map((id) => id.toLowerCase()));
    setDownloadedMods((prev) => {
      let changed = false;
      const next = prev.map((mod) => {
        const enabled = active.has(mod.packageId.trim().toLowerCase());
        if (enabled === mod.enabled) return mod;
        changed = true;
        return { ...mod, enabled };
      });
      return changed ? next : prev;
    });
  }, []);

  const refreshActiveModIds = useCallback(async () => {
    const res = await desktopApi.getActiveModIds();
    if (res.found) applyActiveModIds(res.ids);
    return res;
  }, [applyActiveModIds]);

  // Steam's published-file metadata, applied to whatever rows are on screen.
  // The folder scan and the periodic check both go through this, so a row
  // describes a mod the same way whichever path filled in the date.
  const applyWorkshopInfo = useCallback(
    (
      steamInfo: Record<
        string,
        { timeUpdated: number; fileSizeBytes: number; title: string }
      >
    ) => {
      if (!steamInfo || Object.keys(steamInfo).length === 0) return;
      setUpdaterMods((prev) =>
        prev.map((row) => {
          const info = row.workshopId
            ? steamInfo[row.workshopId]
            : steamInfo[row.folder];
          if (!info) return row;
          const steamDate =
            info.timeUpdated > 0
              ? new Date(info.timeUpdated * 1000).toISOString().slice(0, 10)
              : row.steamVersion;
          const localMs =
            row.aboutUpdatedMs ??
            Date.parse(row.updated.replace(' ', 'T') + 'Z');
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
    },
    []
  );

  // Asks Steam which of these mods changed. Metadata only: nothing is
  // downloaded or written here.
  const checkWorkshopUpdatesFor = useCallback(
    async (
      sourceMods: Array<{
        workshopId?: string;
        folder: string;
        isDlc?: boolean;
        isCore?: boolean;
      }>
    ) => {
      const workshopIds = Array.from(
        new Set(
          sourceMods
            .filter((dm) => !dm.isDlc && !dm.isCore)
            .map((dm) =>
              dm.workshopId && /^\d{5,12}$/.test(dm.workshopId)
                ? dm.workshopId
                : /^\d{5,12}$/.test(dm.folder)
                  ? dm.folder
                  : undefined
            )
            .filter((id): id is string => Boolean(id))
        )
      );
      if (workshopIds.length === 0 || !window.electronAPI) {
        setUpdaterCheckDone(true);
        return;
      }
      // Flipped for the length of every check, so the auto-update pass runs
      // again each time new metadata arrives (launch, timer, or rescan).
      setUpdaterCheckDone(false);
      try {
        applyWorkshopInfo(await desktopApi.checkWorkshopUpdates(workshopIds));
      } catch {
        // A transient Steam error leaves the rows as they were.
      } finally {
        setUpdaterCheckDone(true);
      }
    },
    [applyWorkshopInfo]
  );

  // Scan modsFolderPath on disk and sync Updater + Downloaded Mods
  const scanModsFolder = useCallback(async () => {
    try {
      const data = await desktopApi.scanMods();
      const diskMods = data.mods ?? [];
      setUpdaterCheckDone(false);
      setGameVersion(data.gameVersion ?? '');

      setDownloadedMods(
        diskMods.map((dm) => ({
          id: `disk-${dm.folder}`,
          folder: dm.folder,
          workshopId: dm.workshopId,
          packageId: dm.packageId,
          name: dm.name,
          author: dm.author,
          version: dm.version,
          supportedVersions: dm.supportedVersions,
          sizeLabel: dm.sizeLabel,
          installedAt: dm.updated.slice(0, 10),
          enabled: Boolean(dm.enabled),
          source: dm.isCore
            ? 'Base Game'
            : dm.isDlc
              ? 'DLC'
              : dm.isFcp
                ? 'FCP Release'
                : 'Disk Scan',
          dependencies: dm.dependencies ?? [],
          description: dm.description,
          isDlc: Boolean(dm.isDlc),
          isCore: Boolean(dm.isCore),
          brokenReason: dm.brokenReason,
        }))
      );

      const diskUpdaterRows: UpdaterMod[] = diskMods
        .filter((dm) => !dm.isDlc && !dm.isCore)
        .map((dm) => ({
          id: `upd-${dm.folder}`,
          folder: dm.folder,
          modName: dm.name,
          author: dm.author,
          localVersion: dm.version,
          // Steam's published-file metadata fills these in below. Until then a
          // row shows nothing rather than repeating the About.xml version as
          // if Steam published that same string.
          steamVersion: '',
          downloadSize: '',
          sizeMb: 0,
          updated: dm.updated,
          needsUpdate: false,
          packageId: dm.packageId,
          supportedVersions: dm.supportedVersions,
          workshopId: dm.workshopId,
          aboutUpdatedMs: dm.aboutUpdatedMs,
          brokenReason: dm.brokenReason,
        }));

      setUpdaterMods(diskUpdaterRows);

      // Sizes are measured off the scan path, so the table is usable first and
      // rows without a Steam size fill in when the disk walk finishes.
      void desktopApi
        .getModFolderSizes()
        .then((sizes) => {
          if (!sizes || Object.keys(sizes).length === 0) return;
          setUpdaterMods((prev) =>
            prev.map((row) => {
              const size = sizes[row.folder];
              if (!size?.mb || row.downloadSize) return row;
              return { ...row, downloadSize: size.label, sizeMb: size.mb };
            })
          );
        })
        .catch(() => {
          // A failed walk only leaves the size column empty.
        });

      void checkWorkshopUpdatesFor(diskMods);
    } catch {
      // keep existing state if scan fails transiently
    }
  }, [checkWorkshopUpdatesFor]);

  // A session left open still notices mod updates: the timer asks Steam again
  // without rescanning the disk. The ref keeps the interval stable while the
  // mod list itself changes underneath it.
  const downloadedModsRef = useRef<DownloadedMod[]>([]);
  useEffect(() => {
    downloadedModsRef.current = downloadedMods;
  }, [downloadedMods]);

  useEffect(() => {
    const minutes = config.modUpdateCheckMinutes ?? 0;
    if (!minutes || minutes <= 0) return;
    const timer = window.setInterval(() => {
      if (downloadedModsRef.current.length === 0) return;
      void checkWorkshopUpdatesFor(downloadedModsRef.current);
    }, minutes * 60_000);
    return () => window.clearInterval(timer);
  }, [config.modUpdateCheckMinutes, checkWorkshopUpdatesFor]);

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
              showToast(
                t('toasts.steamcmdInstalledTo', {
                  steamCmdPath: ev.steamCmdPath ?? '',
                })
              );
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
            showToast(
              t('toasts.steamcmdInstalledTo', {
                steamCmdPath: data.steamCmdPath ?? '',
              })
            );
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
  }, [t, showToast]);

  const fcpApi = useMemo<CollabProjectApi>(
    () => ({
      shortCode: 'FCP',
      getRepos: () => desktopApi.getFcpRepos(),
      checkUpdates: (repos) => desktopApi.checkFcpUpdates(repos),
      getHistory: (repo) => desktopApi.getFcpHistory(repo),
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
      getHistory: (repo) => desktopApi.getEscpHistory(repo),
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

  const refreshRimPyStatus = useCallback(async () => {
    try {
      const status = await desktopApi.detectRimPy();
      setRimPyStatus(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  const refreshRimSortStatus = useCallback(async () => {
    try {
      const status = await desktopApi.detectRimSort();
      setRimSortStatus(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  // The Mods folder the last scan was run against. Switching instance changes
  // it, and Updater/Installed Mods must never keep showing the previous
  // instance's rows until someone presses Refresh.
  const lastScannedFolderRef = useRef('');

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
      lastScannedFolderRef.current = (
        nextFolder ?? effectiveModsFolderPath
      ).toLowerCase();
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

  // Rescan whenever the active Mods folder changes from anywhere — the
  // instance dropdown, the Instances tab, Settings, or a RimSort sync.
  useEffect(() => {
    if (!effectiveModsFolderPath) return;
    const key = effectiveModsFolderPath.toLowerCase();
    if (lastScannedFolderRef.current === key) return;
    // The first value is covered by the startup scan below.
    const isFirstKnownFolder = lastScannedFolderRef.current === '';
    lastScannedFolderRef.current = key;
    if (isFirstKnownFolder) return;
    void scanModsFolder();
    void refreshActiveModIds().catch(() => {});
  }, [effectiveModsFolderPath, scanModsFolder, refreshActiveModIds]);

  // A mod installed or removed by Steam, RimSort or Explorer shows up without
  // the user pressing Refresh: the main process watches the active Mods folder
  // and tells us when it settles. When the Git tab is open, its list is read
  // again too, so a deleted FCP or ESCP folder disappears from it at once.
  useEffect(() => {
    return desktopApi.onModsFolderChanged(() => {
      void scanModsFolder().catch(() => {});
      void refreshActiveModIds().catch(() => {});
      if (activeTabRef.current !== 'git') return;
      if (collabPaneRef.current === 'fcp') {
        void fcpProject.loadReposAndCheck(false);
      } else {
        void escpProject.loadReposAndCheck(false);
      }
    });
  }, [
    scanModsFolder,
    refreshActiveModIds,
    fcpProject.loadReposAndCheck,
    escpProject.loadReposAndCheck,
  ]);

  // The Git tab keeps its own installed list. Refresh it from disk whenever the
  // tab or its pane is opened, so the list never relies on startup state.
  useEffect(() => {
    if (activeTab !== 'git' || !config.showCollabProjects) return;
    if (collabPane === 'fcp') void fcpProject.loadReposAndCheck(false);
    else void escpProject.loadReposAndCheck(false);
  }, [
    activeTab,
    collabPane,
    config.showCollabProjects,
    fcpProject.loadReposAndCheck,
    escpProject.loadReposAndCheck,
  ]);

  // Ctrl+K (Cmd+K) opens the palette from anywhere; Ctrl+K again closes it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      setCommandPaletteOpen((open) => !open);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
        const savedTab = readUiPrefs().mainTab;
        // FCP and ESCP no longer have tabs of their own; an old saved one
        // reopens the Installed Mods page on that pane.
        const savedCollabPane =
          (savedTab === 'fcp' || savedTab === 'escp') &&
          loaded.showCollabProjects
            ? savedTab
            : null;
        if (savedCollabPane) setCollabPane(savedCollabPane);
        // A saved tab whose setting is off would leave the window blank, so
        // fall back to one that is always there.
        let tab = savedCollabPane ?? savedTab;
        if (tab === 'git' && !loaded.showCollabProjects) tab = 'updater';
        if (
          (tab === 'instances' || tab === 'shared') &&
          !loaded.instanceMode
        ) {
          tab = 'updater';
        }
        setActiveTab(tab);
        uiPrefsRestoredRef.current = true;
        setConfig(loaded);
        setInstances(instState.instances);
        setActiveInstanceId(instState.activeInstanceId);
        setRimSortStatus(rsStatus);
        setRimPyStatus(rpStatus);
        if (loaded.hasCompletedSetup === false) {
          setFirstRunOpen(true);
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
              if (!active) return;
              setReleaseInfo({
                version: upd.latestVersion || upd.currentVersion,
                notes: upd.releaseNotes || '',
                publishedAt: upd.releasePublishedAt || '',
                url: upd.releaseUrl || '',
              });
              if (upd.updateAvailable) {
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
        uiPrefsRestoredRef.current = true;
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
  // Either answer ends the one-time question for good; Settings can reopen it.
  const handleDismissSorterImport = () => {
    setSorterImportOpen(false);
    void handleSaveConfig({ sorterImportPromptSeen: true }).catch(() => {});
  };

  const handleSaveConfig = async (patch: ConfigUpdatePatch) => {
    const data = await desktopApi.saveConfig(patch);
    setConfig(data as AppConfig);
    if (
      patch.instanceMode === false &&
      (activeTab === 'instances' || activeTab === 'shared')
    ) {
      setActiveTab('updater');
    }
    // Its tab disappears with the setting, so leave it if it was open.
    if (patch.showCollabProjects === false && activeTab === 'git') {
      setActiveTab('updater');
    }
    if (
      patch.instanceMode !== undefined ||
      patch.instancesFolder !== undefined ||
      // Another manager means another set of instances and saves.
      patch.instanceBackend !== undefined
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
    // In instance mode the active instance owns its Mods folder, so changing
    // this setting must update the instance rather than the global fallback.
    if (config.instanceMode && activeInstance) {
      const data = await desktopApi.resolveModsFolder(selectedPath, {
        persist: false,
      });
      const res = await desktopApi.updateInstance({
        id: activeInstance.id,
        modsFolderPath: data.resolvedPath,
      });
      setInstances(res.instances);
      const msg = data.autoResolvedFromExe
        ? `RimWorld executable found — instance "${activeInstance.name}" now uses ${data.resolvedPath}`
        : `Instance "${activeInstance.name}" now uses ${data.resolvedPath}`;
      setResolutionNote(data.autoResolvedFromExe ? msg : null);
      showToast(msg);
      await refreshInstancesAndMods(data.resolvedPath);
      return;
    }

    const data = await desktopApi.resolveModsFolder(selectedPath);
    setConfig(data.config);
    dispatchQueue({ type: 'SET_TARGET_FOLDER', path: data.resolvedPath });

    if (data.autoResolvedFromExe) {
      const msg = data.createdModsDir
        ? 'RimWorld executable found — created and selected Mods subfolder'
        : 'RimWorld executable found — resolved to Mods subfolder';
      setResolutionNote(msg);
      showToast(msg);
    } else {
      setResolutionNote(null);
      showToast(t('toasts.modsFolderSetTo', { resolvedPath: data.resolvedPath }));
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
        showToast(t('toasts.provisionedInstance', { backendLabel: backendLabel, name: res.instance.name }));
      }
      await refreshInstancesAndMods(res.modsDir);
      return res;
    },
    [t, appendQueueLog, refreshInstancesAndMods, showToast]
  );

  const handleSyncInstanceToRimSort = useCallback(
    async (id: string) => {
      const res = await desktopApi.syncInstanceToRimSort(id);
      await refreshRimSortStatus();
      if (res.updated) {
        showToast(t('toasts.syncedInstanceToRimsort', { settingsJsonPath: res.settingsJsonPath }));
      } else {
        showToast(
          res.warning ||
            t('toasts.syncInstanceFailed', 'Could not sync instance to RimSort.')
        );
      }
      return res;
    },
    [t, refreshRimSortStatus, showToast]
  );

  const handleCreateInstance = async (input: {
    name: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
    setActive?: boolean;
    modsMode?: 'isolated' | 'shared';
    sharedModsFolder?: string;
  }) => {
    if (!input.modsFolderPath?.trim()) {
      await handleProvisionInstance({
        name: input.name,
        description: input.description,
        setActive: input.setActive,
        modsMode: input.modsMode,
        sharedModsFolder: input.sharedModsFolder,
        backend: config.instanceBackend,
      });
      return;
    }
    const res = await desktopApi.createInstance(input);
    setInstances(res.instances);
    setActiveInstanceId(res.activeInstanceId);
    setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId }));
    showToast(t('toasts.createdInstance', { name: res.instance.name }));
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
    showToast(t('toasts.updatedInstance', { name: res.instance.name }));
    if (res.instance.id === activeInstanceId) {
      await refreshInstancesAndMods(res.instance.modsFolderPath);
    }
  };

  const handleBackupInstance = async (id: string) => {
    const res = await desktopApi.backupInstance(id);
    if (!res.ok) {
      showToast(
        res.error || t('toasts.instanceBackupFailed', 'The instance backup failed.')
      );
      return;
    }
    showToast(
      t('toasts.backedUpTo', {
        path: res.backupPath,
        size:
          typeof res.sizeMb === 'number' && res.sizeMb >= 0.1
            ? t('toasts.backedUpToSize', { size: res.sizeMb })
            : '',
      })
    );
  };

  const handleCloneInstance = async (id: string) => {
    const res = await desktopApi.cloneInstance(id);
    if (!res.ok) {
      showToast(
        res.error || t('toasts.instanceCloneFailed', 'The instance clone failed.')
      );
      return;
    }
    if (res.instances) setInstances(res.instances);
    if (res.activeInstanceId) {
      setActiveInstanceId(res.activeInstanceId);
      setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId! }));
    }
    await refreshInstancesAndMods();
    showToast(
      t('toasts.clonedInstanceAs', { instanceName: res.instanceName ?? '' })
    );
  };

  const handleRestoreInstanceBackup = async (payload?: {
    archivePath?: string;
    instanceId?: string;
  }) => {
    const res = await desktopApi.restoreInstanceBackup(payload);
    if (res.canceled) return;
    if (!res.ok) {
      showToast(
        res.error ||
          t('toasts.instanceRestoreFailed', 'The instance restore failed.')
      );
      return;
    }
    if (res.instances) setInstances(res.instances);
    if (res.activeInstanceId) {
      setActiveInstanceId(res.activeInstanceId);
      setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId! }));
    }
    await refreshInstancesAndMods();
    showToast(
      t('toasts.restoredFromTheBackup', {
        instanceName: res.instanceName ?? '',
      })
    );
  };

  const handleModsCopied = async (
    result: CopyInstanceModsResult,
    target: GameInstance
  ) => {
    const parts = [
      `Copied ${result.copied.length} mod${result.copied.length === 1 ? '' : 's'}`,
    ];
    if (result.skipped.length > 0) {
      parts.push(`skipped ${result.skipped.length} already installed`);
    }
    if (result.failed.length > 0) {
      parts.push(`${result.failed.length} failed`);
    }
    showToast(t('toasts.into', { value1: parts.join(' · '), name: target.name }));
    if (target.id === activeInstanceId) {
      await refreshInstancesAndMods();
    }
  };

  const handleOpenBackupsFolder = async () => {
    const res = await desktopApi.openInstanceBackupsFolder();
    showToast(
      res.ok
        ? `Instance backups: ${res.path}`
        : res.error || 'Could not open the backups folder.'
    );
  };

  const handleDeleteInstance = async (
    id: string,
    options?: { deleteFolder?: boolean }
  ) => {
    const target = instances.find((i) => i.id === id);
    const res = await desktopApi.deleteInstance(id, options);
    setInstances(res.instances);
    setActiveInstanceId(res.activeInstanceId);
    setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId }));
    const name = target?.name ?? id;
    if (res.removedFolder && res.folderPath) {
      showToast(t('toasts.removedInstanceAndDeleted', { name: name, folderPath: res.folderPath }));
    } else {
      showToast(t('toasts.removedInstanceItsFolderWasLeftOnDisk', { name: name }));
    }
    await refreshInstancesAndMods();
  };

  // Writes an instance as a shareable .rimu-modpack (Workshop ids + load order).
  const handleExportModpack = async (instance: GameInstance) => {
    try {
      const res = await desktopApi.exportInstanceModpack(instance.id);
      if (res.canceled) return;
      if (!res.ok) {
        showToast(t('toasts.exportFailed', { value1: res.error ?? 'unknown error' }));
        return;
      }
      showToast(
        t('toasts.exportedMod', {
          count: res.mods ?? 0,
          path: res.path ?? '',
        })
      );
    } catch (err) {
      showToast(t('toasts.exportFailed2', { message: (err as Error).message }));
    }
  };

  /** Hands a mod list to the confirmation dialog, from a file or a link. */
  const openModpackPreview = async (preview: ModpackPreviewState) => {
    setModpackResult(null);
    setModpackProgress(null);
    setModpackPreview(preview);
    setModpackImportCurrentSetup(true);
    // A modpack import builds a brand-new instance with fresh downloads by
    // default; copying from an existing folder is opt-in in the dialog.
    setModpackCopyFrom('');
    const version = await desktopApi.getInstalledGameVersion();
    const match = version.match(/(\d+)\.(\d+)/);
    setModpackGameLine(match ? `${match[1]}.${match[2]}` : '');
  };

  const handleImportModpack = async () => {
    try {
      const picked = await desktopApi.pickModpackFile();
      if (picked.canceled) return;
      if (!picked.ok || !picked.path || !picked.pack) {
        showToast(
          picked.error ?? t('toasts.notAModpack', 'That file is not a modpack.')
        );
        return;
      }
      await openModpackPreview({ path: picked.path, pack: picked.pack });
    } catch (err) {
      showToast(t('toasts.couldNotOpenTheModpack', { message: (err as Error).message }));
    }
  };

  const handleCopyHeldBackMods = async () => {
    const held = modpackResult?.outOfDate ?? [];
    if (!modpackResult?.instanceId || !modpackCopyFrom || held.length === 0) {
      return;
    }
    setCopyingHeldBack(true);
    try {
      const res = await desktopApi.copyHeldBackMods({
        instanceId: modpackResult.instanceId,
        sourceFolder: modpackCopyFrom,
        folders: held.map((mod) => mod.folder),
      });
      setModpackResult((prev) =>
        prev
          ? {
              ...prev,
              copied: (prev.copied ?? 0) + res.copied,
              outOfDate: [],
            }
          : prev
      );
      showToast(
        res.copied > 0
          ? `Copied ${res.copied} out-of-date mod${
              res.copied === 1 ? '' : 's'
            }. They may cause issues.`
          : 'Nothing was copied.'
      );
      if (res.failed.length > 0) {
        showToast(t('toasts.couldNotBeCopied', { length: res.failed.length }));
      }
      await refreshInstancesAndMods();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setCopyingHeldBack(false);
    }
  };

  const handleStartModpackInstall = async () => {
    if (!modpackPreview) return;
    const importId = `mp-${Date.now().toString(36)}`;
    modpackImportIdRef.current = importId;
    setModpackInstalling(true);
    setModpackProgress(null);
    const unsubscribe = desktopApi.onModpackProgress((event) => {
      if (event.importId !== importId) return;
      setModpackProgress(event);
    });
    try {
      const result = await desktopApi.installModpack({
        importId,
        filePath: modpackPreview.path,
        importCurrentSetup:
          !config.instanceMode && modpackImportCurrentSetup,
        copyFromModsFolder: modpackCopyFrom || undefined,
      });
      setModpackResult(result);
      if (result.ok) {
        showToast(t('toasts.modsInstalledInto', { value1: result.installed ?? 0, value2: result.instanceName ?? 'modpack' }));
      }
      await refreshInstancesAndMods();
    } catch (err) {
      setModpackResult({ ok: false, error: (err as Error).message });
    } finally {
      unsubscribe();
      setModpackInstalling(false);
      setModpackPreview(null);
    }
  };

  const handleSelectActiveInstance = async (id: string) => {
    const res = await desktopApi.setActiveInstance(id);
    setActiveInstanceId(res.activeInstanceId);
    setConfig((prev) => ({ ...prev, activeInstanceId: res.activeInstanceId }));
    if (res.activeInstance) {
      if (config.syncRimPyConfig) {
        try {
          const syncRes = await desktopApi.syncInstanceToRimPy(id);
          if (syncRes.warning) {
            showToast(syncRes.warning);
          } else {
            showToast(t('toasts.activeInstanceRimpyPathsUpdated', { name: res.activeInstance.name }));
          }
        } catch {
          showToast(t('toasts.activeInstance', { name: res.activeInstance.name }));
        }
      } else if (
        config.instanceBackend === 'rimsort' &&
        rimSortStatus?.present
      ) {
        try {
          const syncRes = await desktopApi.syncInstanceToRimSort(id);
          if (syncRes.warning) {
            showToast(syncRes.warning);
          } else {
            showToast(t('toasts.activeInstanceRimsortUpdated', { name: res.activeInstance.name }));
          }
        } catch {
          showToast(t('toasts.activeInstance', { name: res.activeInstance.name }));
        }
      } else {
        showToast(t('toasts.activeInstance', { name: res.activeInstance.name }));
      }
    }
    // Always rescan, even if the switcher returned no instance record.
    await refreshInstancesAndMods(res.activeInstance?.modsFolderPath);
  };

  const handleChangeModsFolder = async () => {
    const nativeResult = await tryNativeDirectoryPicker(
      effectiveModsFolderPath
    );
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
      showToast(
        data.message ||
          t('toasts.targetFolder', { effectiveModsFolderPath })
      );
    } catch {
      showToast(t('toasts.activeFolder', { effectiveModsFolderPath: effectiveModsFolderPath }));
    }
  };

  // Startup repairs: settings and scenarios that older builds did not copy into
  // instances, and old `RimWorld Mod Updater` folder names moved to RIMU.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      desktopApi
        .getScenariosRestored()
        .catch(() => ({ instances: 0, files: 0 })),
      desktopApi
        .getLegacyMigrationInfo()
        .catch(() => ({ migratedFolders: 0, repairedPaths: 0, importedWindowsPaths: 0 })),
    ]).then(([info, legacy]) => {
      if (cancelled) return;
      const parts: string[] = [];
      if (info.instances > 0) {
        parts.push(
          `Restored saved settings and ${info.files} scenario file(s) for ${info.instances} instance(s).`
        );
      }
      if (legacy.migratedFolders > 0) {
        parts.push(`Moved ${legacy.migratedFolders} old-name folder(s) to RIMU.`);
      }
      if (legacy.repairedPaths > 0) {
        parts.push(
          `Updated ${legacy.repairedPaths} saved path(s) to the new RIMU folder name.`
        );
      }
      if ((legacy.importedWindowsPaths ?? 0) > 0) {
        parts.push(
          `Updated ${legacy.importedWindowsPaths} saved path(s) from your Windows install to this PC.`
        );
      }
      if (parts.length === 0) return;
      showToast(parts.join(' '));
      void refreshInstancesAndMods();
    });
    return () => {
      cancelled = true;
    };
  }, [refreshInstancesAndMods, showToast]);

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
        showToast(t('toasts.syncedActiveInstanceFromRimsort', { name: active.name }));
        void refreshInstancesAndMods(active.modsFolderPath);
      }
    });
  }, [t, refreshInstancesAndMods, showToast]);

  // RimSort and RimWorld can change ModsConfig.xml while RIMU is open. Polling a
  // cheap signature keeps a mod re-enabled in RimSort from staying disabled here,
  // without relying on filesystem events that may be missed.
  const modsConfigSignatureRef = useRef('');
  useEffect(() => {
    if (!window.electronAPI?.getActiveModIds) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await desktopApi.getActiveModIds();
        if (cancelled || !res.signature) return;
        modsConfigSignatureRef.current = res.signature;
        applyActiveModIds(res.ids);
      } catch {
        // ignore transient read errors; the next poll retries
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [applyActiveModIds]);

  // Alt-tabbing back from RimSort or RimWorld should always show fresh state,
  // even if a filesystem event for ModsConfig.xml was missed.
  useEffect(() => {
    const onFocus = () => {
      void scanModsFolder();
      void refreshActiveModIds().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [scanModsFolder, refreshActiveModIds]);

  // Subscribe to SteamCMD download progress IPC events
  useEffect(() => {
    if (!window.electronAPI) return;
    return window.electronAPI.onSteamCmdDownloadProgress((ev) => {
      dispatchQueue({
        type: 'UPDATE_PROGRESS',
        id: ev.queueItemId,
        progress: ev.progress,
        statusText: ev.statusText,
        downloadedBytes: ev.downloadedBytes,
        totalBytes: ev.totalBytes,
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

  // Resume sequential queue when unpaused. In queue-only mode nothing starts on
  // its own: the user starts items from the queue drawer. The resume only fires
  // on the paused -> running transition; starting whenever nothing was active
  // also meant that removing a queued item began the next download.
  const wasQueuePausedRef = useRef(queuePaused);
  useEffect(() => {
    const wasPaused = wasQueuePausedRef.current;
    wasQueuePausedRef.current = queuePaused;
    if (wasPaused && !queuePaused && !queueOnlyMode && activeDownloadId === null) {
      dispatchQueue({ type: 'START_NEXT', paused: false });
    }
  }, [queuePaused, queueOnlyMode, activeDownloadId]);

  // Strict sequential SteamCMD download worker: runs one active item at a time
  useEffect(() => {
    if (!activeDownloadId) return;
    if (runningDownloadIdRef.current === activeDownloadId) return;

    const activeItem = queue.find(
      (i) => i.id === activeDownloadId && i.status === 'Downloading'
    );
    if (!activeItem) return;

    runningDownloadIdRef.current = activeItem.id;

    const targetFolder = activeItem.targetFolder || effectiveModsFolderPath;

    (async () => {
      try {
        if (!window.electronAPI) {
          throw new Error(
            'SteamCMD execution requires the Electron desktop app.'
          );
        }

        // One item per call, one after the other. The main process keeps one
        // SteamCMD process open for the whole queue, so each mod reuses the
        // same login instead of starting a new process for every download.
        const result = await window.electronAPI.downloadWorkshopMod({
          queueItemId: activeItem.id,
          workshopId: activeItem.workshopId,
          skipIfInstalled: Boolean(activeItem.isDependency),
          targetFolder,
          backupUpdatedMods: config.backupUpdatedMods,
        });

        const stillQueued = queueRef.current.some(
          (queued) => queued.id === activeItem.id
        );

        if (result?.cancelled) {
          appendQueueLog(
            'info',
            `Cancelled ${activeItem.name} (${activeItem.workshopId}).`
          );
          setStatusMessage(`Cancelled ${activeItem.name}.`);
          if (stillQueued) {
            dispatchQueue({
              type: 'FAIL_ITEM',
              id: activeItem.id,
              errorMessage: 'Cancelled.',
              paused: queuePausedRef.current,
            });
          }
        } else if (!result || !result.ok) {
          const errMsg = result?.error || 'SteamCMD download failed.';
          appendQueueLog('warn', `[${activeItem.workshopId}] ${errMsg}`);
          if (stillQueued) {
            dispatchQueue({
              type: 'FAIL_ITEM',
              id: activeItem.id,
              errorMessage: errMsg,
              paused: queuePausedRef.current,
            });
          }
          setStatusMessage(
            `Error downloading ${activeItem.name}: ${errMsg}`
          );
          showToast(t('toasts.failed', { name: activeItem.name }));
        } else {
          // The folder rescan happens once the whole queue drains (see the
          // effect below): rescanning every mod after every item re-read the
          // entire Mods folder once per download.
          dispatchQueue({
            type: 'COMPLETE_ITEM',
            id: activeItem.id,
            modName: result.modName,
            paused: queuePausedRef.current,
          });
          const label = result.modName || activeItem.name;
          if (result.skipped) {
            const skipMsg = `${label} (${activeItem.workshopId}) is already installed - skipped download.`;
            appendQueueLog('info', skipMsg);
            setStatusMessage(`Dependency ${label} already installed.`);
            showToast(t('toasts.skippedAlreadyInstalled', { label: label }));
          } else {
            setStatusMessage(`Downloaded & installed ${label}.`);
            showToast(
              t('toasts.installed', {
                label: label,
                workshopId: activeItem.workshopId,
              })
            );
          }
        }

        // If the active item was removed mid-download, nothing else promotes
        // the next queued item, so start it here.
        dispatchQueue({ type: 'START_NEXT', paused: queuePausedRef.current });
      } catch (err) {
        const errMsg = (err as Error).message;
        if (queueRef.current.some((queued) => queued.id === activeItem.id)) {
          appendQueueLog('warn', `[${activeItem.workshopId}] ${errMsg}`);
          dispatchQueue({
            type: 'FAIL_ITEM',
            id: activeItem.id,
            errorMessage: errMsg,
            paused: queuePausedRef.current,
          });
        }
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
    appendQueueLog,
    showToast,
    t,
  ]);

  // Refresh what is on disk once the queue goes idle. Scanning after every
  // completed item re-read every installed mod's About.xml for each download; a
  // batch of 20 mods in a 300-mod library meant thousands of redundant reads.
  useEffect(() => {
    const pending = queue.some(
      (q) => q.status === 'Queued' || q.status === 'Downloading'
    );
    if (pending) {
      downloadWasActiveRef.current = true;
      return;
    }
    if (!downloadWasActiveRef.current) return;
    downloadWasActiveRef.current = false;
    void scanModsFolder().catch(() => {});
    void refreshActiveModIds().catch(() => {});
  }, [queue, scanModsFolder, refreshActiveModIds]);

  /**
   * Switches finished Workshop downloads on in a load order without rewriting
   * the rest of it, so the user's sorted order survives. Nothing here may throw
   * into the render pass: a failed load-order update is a log line, not a crash.
   */
  const enableFinishedDownloads = useCallback(
    (
      workshopIds: string[],
      modsFolderPath: string,
      modsConfigPath: string | undefined,
      instanceName: string | null
    ): void => {
      const where = instanceName ? `"${instanceName}"` : 'your load order';
      void (async () => {
        try {
          const res = await desktopApi.enableDownloadedMods({
            workshopIds,
            modsFolderPath,
            ...(modsConfigPath ? { modsConfigPath } : {}),
          });
          const enabled = Array.isArray(res?.enabled) ? res.enabled : [];
          const failed = Array.isArray(res?.failed) ? res.failed : [];
          if (enabled.length > 0) {
            // Switch on and sort: a new mod belongs where the rules put it, not
            // tacked onto the bottom of a list the user may have sorted already.
            let sorted = false;
            try {
              await desktopApi.sortModsLoadOrder();
              sorted = true;
            } catch (err) {
              appendQueueLog(
                'warn',
                `The new mods were added, but sorting the load order failed: ${
                  (err as Error)?.message ?? 'unknown error'
                }`
              );
            }
            await refreshActiveModIds().catch(() => {});
            await scanModsFolder().catch(() => {});
            showToast(t('toasts.addedDownloadedModTo', { length: enabled.length, value2: enabled.length === 1 ? '' : 's', where: where, value4: sorted ? ' and sorted the load order' : '' }));
          }
          if (res?.configMissing) {
            appendQueueLog(
              'warn',
              instanceName
                ? `"${instanceName}" has no ModsConfig.xml yet. Start RimWorld once with this instance, then enable the new mods under Installed Mods.`
                : 'RimWorld has no ModsConfig.xml yet. Start the game once, then enable the new mods under Installed Mods.'
            );
          } else if (failed.length > 0) {
            const names = failed
              .map((item) => item?.workshopId ?? 'unknown')
              .join(', ');
            appendQueueLog(
              'warn',
              `${failed.length} downloaded mod(s) could not be added to ${where}: ${names}.`
            );
          }
        } catch (err) {
          appendQueueLog(
            'warn',
            `Adding downloads to the load order failed: ${
              (err as Error)?.message ?? 'unknown error'
            }`
          );
        }
      })();
    },
    [t, appendQueueLog, refreshActiveModIds, scanModsFolder, showToast]
  );

  // Switch finished Workshop downloads on in the active load order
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
    if (!config.autoProvisionInstances) return;
    if (!window.electronAPI) return;

    const workshopIds = [
      ...new Set(
        extractedFromBatch
          .map((item) => (item.workshopId ?? '').trim())
          .filter(Boolean)
      ),
    ];
    if (workshopIds.length === 0) return;

    // Game Folder mode has no instance: the mods are already in the game's Mods
    // folder, so switching them on and sorting its load order is the whole job.
    if (!config.instanceMode) {
      enableFinishedDownloads(
        workshopIds,
        effectiveModsFolderPath,
        undefined,
        null
      );
      return;
    }

    // Instance mode: the downloads landed in the active instance's own Mods
    // folder, so switch them on in that instance's ModsConfig.xml. Re-provisioning
    // here rebuilt the file from a folder scan, which replaced a sorted load
    // order with scan order and silently dropped anything the scan missed.
    if (activeInstance) {
      enableFinishedDownloads(
        workshopIds,
        activeInstance.modsFolderPath,
        activeInstance.modsConfigPath,
        activeInstance.name
      );
      return;
    }

    // Instance mode with no active instance yet: this batch is the start of a
    // new instance, so provision one from it.
    const targetName =
      lastWorkshopRootTitleRef.current ||
      `Modpack-${new Date().toISOString().slice(0, 10)}`;

    void handleProvisionInstance({
      name: targetName,
      sourceModsFolder: effectiveModsFolderPath,
      copySourceMods: true,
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
    enableFinishedDownloads,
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

  // Queue SteamCMD updates for the given rows. Shared by the Updater buttons
  // and the startup auto-update pass so both queue identically.
  const enqueueUpdateRows = useCallback(
    (rows: UpdaterMod[]): number => {
      const workshopMods = rows
        .map((mod) => {
          const workshopId =
            mod.workshopId && /^\d{5,12}$/.test(mod.workshopId)
              ? mod.workshopId
              : /^\d{5,12}$/.test(mod.folder)
                ? mod.folder
                : undefined;
          return workshopId ? { mod, workshopId } : null;
        })
        .filter(
          (entry): entry is { mod: UpdaterMod; workshopId: string } =>
            entry !== null
        );

      if (workshopMods.length === 0) return 0;

      const activeQueuedIds = new Set(
        queueRef.current
          .filter((q) => q.status === 'Downloading' || q.status === 'Queued')
          .map((q) => q.workshopId)
      );

      const additions: QueueItem[] = workshopMods
        .filter(({ workshopId }) => !activeQueuedIds.has(workshopId))
        .map(({ mod: m, workshopId }, idx) => ({
          id: `q-upd-${workshopId}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          workshopId,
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

      if (additions.length === 0) return 0;

      dispatchQueue({
        type: 'ENQUEUE',
        items: additions,
        paused: queuePausedRef.current || queueOnlyRef.current,
      });
      return additions.length;
    },
    [effectiveModsFolderPath]
  );

  const handleManualUpdate = (targetIds: string[]) => {
    if (targetIds.length === 0) {
      setStatusMessage('All mods are already up to date. Waiting...');
      return;
    }

    const versionLocks = config.modVersionLocks ?? {};
    const isLocked = (mod: UpdaterMod) =>
      Boolean(versionLocks[mod.packageId.trim().toLowerCase()]);
    const lockedSkipped = updaterMods.filter(
      (m) => targetIds.includes(m.id) && isLocked(m)
    );
    const modsToUpdate = updaterMods.filter(
      (m) => targetIds.includes(m.id) && !isLocked(m)
    );

    if (lockedSkipped.length > 0) {
      showToast(t('toasts.skippedModSLockedToAVersion', { length: lockedSkipped.length, value2: lockedSkipped
          .map((m) => m.modName)
          .slice(0, 3)
          .join(', '), value3: lockedSkipped.length > 3 ? '…' : '' }));
    }

    if (modsToUpdate.length === 0) {
      setStatusMessage(
        'The selected mods are version-locked. Unlock one in Installed Mods to update it.'
      );
      return;
    }
    const rowsWithWorkshopIds = modsToUpdate.filter(
      (mod) =>
        /^\d{5,12}$/.test(mod.workshopId || '') || /^\d{5,12}$/.test(mod.folder)
    );

    if (rowsWithWorkshopIds.length === 0) {
      setStatusMessage(
        'Selected mods do not have a Steam Workshop ID (About/PublishedFileId.txt).'
      );
      showToast(t('toasts.noSteamWorkshopIdsInSelection', 'No Steam Workshop IDs in selection.'));
      return;
    }

    setIsUpdating(true);
    setStatusMessage(
      config.backupUpdatedMods
        ? `Backing up and queuing ${rowsWithWorkshopIds.length} mod(s) for SteamCMD...`
        : `Queuing ${rowsWithWorkshopIds.length} mod(s) for SteamCMD update...`
    );

    const queued = enqueueUpdateRows(rowsWithWorkshopIds);
    setIsUpdating(false);

    if (queued === 0) {
      showToast(t('toasts.selectedModSAreAlreadyQueuedOrDownloading', 'Selected mod(s) are already queued or downloading.'));
      return;
    }

    setSelectedUpdaterIds([]);
    showToast(t('toasts.queuedModSForSteamcmdUpdate', { length: queued }));
  };

  // Auto-update: runs after every Workshop update check, not only at launch.
  // It adds the mods that are behind to the queue and does nothing while
  // RimWorld is open, so files are never swapped under a running colony.
  // Queue-only mode leaves the updates waiting for the user instead of
  // starting SteamCMD.
  useEffect(() => {
    if (!config.autoUpdateMods) return;
    if (!updaterCheckDone) return;

    let cancelled = false;
    const run = async () => {
      const versionLocks = config.modVersionLocks ?? {};
      // A mod that is already queued, downloading, or sitting in the queue as
      // an error is left alone: re-adding it on every check would bury the
      // error and retry a broken download forever. Retries stay manual.
      const inQueue = new Set(
        queueRef.current.map((item) => item.workshopId)
      );
      const workshopIdOf = (mod: UpdaterMod) =>
        mod.workshopId && /^\d{5,12}$/.test(mod.workshopId)
          ? mod.workshopId
          : /^\d{5,12}$/.test(mod.folder)
            ? mod.folder
            : '';
      const targets = updaterMods.filter(
        (mod) =>
          mod.needsUpdate &&
          !versionLocks[mod.packageId.trim().toLowerCase()] &&
          !inQueue.has(workshopIdOf(mod))
      );
      if (targets.length === 0) {
        autoUpdatePausedByGameRef.current = false;
        return;
      }

      const running = await desktopApi.isGameRunning();
      if (cancelled) return;
      if (running) {
        if (!autoUpdatePausedByGameRef.current) {
          autoUpdatePausedByGameRef.current = true;
          const waiting = `Auto-update: RimWorld is open, so ${targets.length} mod update(s) are paused until it closes.`;
          appendQueueLog('info', waiting);
          setStatusMessage(waiting);
        }
        return;
      }
      autoUpdatePausedByGameRef.current = false;

      const queued = enqueueUpdateRows(targets);
      if (queued === 0) return;

      const message = queueOnlyRef.current
        ? `Auto-update: queued ${queued} mod update(s). They wait in the queue until you start them.`
        : `Auto-update: downloading ${queued} mod update(s).`;
      appendQueueLog('info', message);
      setStatusMessage(message);
      showToast(message);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    config.autoUpdateMods,
    updaterCheckDone,
    updaterMods,
    config.modVersionLocks,
    enqueueUpdateRows,
    appendQueueLog,
    showToast,
  ]);

  const handleSetVersionLock = async (packageId: string, version: string) => {
    const key = packageId.trim().toLowerCase();
    if (!key) return;
    const next = { ...(config.modVersionLocks ?? {}) };
    if (version.trim()) {
      next[key] = version.trim();
    } else {
      delete next[key];
    }
    try {
      await handleSaveConfig({ modVersionLocks: next });
      showToast(
        version.trim()
          ? `Locked ${packageId} to v${version.trim()}; updates will skip it.`
          : `Unlocked ${packageId}; updates may change its version again.`
      );
    } catch (err) {
      showToast(t('toasts.couldNotSaveVersionLock', { message: (err as Error).message }));
    }
  };

  const handleToggleHideOlderWarnings = (hide: boolean) => {
    handleSaveConfig({ hideOlderVersionWarnings: hide }).catch(() => {});
  };

  const handleResetUpdater = () => {
    setSelectedUpdaterIds([]);
    setIsUpdating(false);
    setStatusMessage('Waiting...');
    scanModsFolder();
    showToast(t('toasts.rescanned', { effectiveModsFolderPath: effectiveModsFolderPath }));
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

  // A Steam link that asks for a new window becomes a RIMU tab instead of an
  // unmanaged Chromium window with no toolbar or address bar.
  useEffect(() => {
    return window.electronAPI?.onBrowserOpenTab((url) => {
      handleNewBrowserTab(url);
    });
  }, [handleNewBrowserTab]);

  // Right-click on a mod row: put that mod's own Workshop page in front of the
  // user inside RIMU, reusing a browser tab that is already on it.
  const handleOpenWorkshopInRimu = useCallback(
    (workshopId: string) => {
      const id = (workshopId ?? '').trim();
      if (!/^\d{5,12}$/.test(id)) {
        showToast(t('toasts.thisModHasNoSteamWorkshopId', 'This mod has no Steam Workshop ID.'));
        return;
      }
      setActiveTab('downloader');
      const existing = browserTabs.find(
        (tab) => extractWorkshopId(tab.url) === id
      );
      if (existing) {
        setActiveBrowserTabId(existing.id);
        return;
      }
      handleNewBrowserTab(
        `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`,
        true
      );
    },
    [t, browserTabs, handleNewBrowserTab, showToast]
  );

  // Opens an arbitrary Workshop page (a search, for example) in a new RIMU tab.
  const handleOpenWorkshopSearch = useCallback(
    (url: string) => {
      setActiveTab('downloader');
      handleNewBrowserTab(url, true);
    },
    [handleNewBrowserTab]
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
    async (
      rawWorkshopId: string,
      options?: { force?: boolean; startNow?: boolean }
    ) => {
      const workshopId = extractWorkshopId(rawWorkshopId) ?? rawWorkshopId.trim();
      if (!/^\d{5,12}$/.test(workshopId)) {
        showToast(t('toasts.invalidWorkshopId', { rawWorkshopId: rawWorkshopId }));
        return;
      }

      showToast(t('toasts.checkingWorkshopItem', { workshopId: workshopId }));

      // Scan disk fresh so already-installed dependencies are accurately skipped.
      // Match on the mod's Workshop ID from About/PublishedFileId.txt: Steam
      // installs mods under names like "Harmony", so folder-name matching never
      // saw them and dependencies were re-downloaded on every queue.
      let installedKeys = collectInstalledWorkshopKeys(downloadedMods);
      try {
        installedKeys = collectInstalledWorkshopKeys(
          (await desktopApi.scanMods()).mods
        );
      } catch {
        // keep the renderer's view of installed mods
      }
      const activeQueuedIds = new Set(
        queueRef.current
          .filter((q) => q.status === 'Downloading' || q.status === 'Queued')
          .map((q) => q.workshopId)
      );

      // A collection is queued whole: its members, each with its missing
      // dependencies resolved ahead of it. SteamCMD cannot download one item
      // that stands for a collection.
      const plan = await desktopApi
        .planWorkshopCollection(workshopId)
        .catch(() => null);
      if (plan && plan.memberIds.length > 0) {
        const label = plan.title || `collection ${workshopId}`;
        const wanted = plan.orderedIds.filter(
          (id) => !activeQueuedIds.has(id) && !installedKeys.has(id)
        );
        if (wanted.length === 0) {
          const msg = `Nothing to queue from “${label}” — every mod in it is already installed or queued.`;
          appendQueueLog('info', msg);
          setStatusMessage(msg);
          showToast(msg);
          return;
        }

        const addedAt = nowTimeString();
        const members = new Set(plan.memberIds);
        // Steam's own file sizes, so the queue shows what the whole collection
        // costs before a single byte is downloaded.
        const collectionSizes = await desktopApi
          .checkWorkshopUpdates(wanted)
          .catch(() => null);
        const bytesFor = (id: string) =>
          collectionSizes?.[id]?.fileSizeBytes ?? 0;
        const collectionBytes = wanted.reduce(
          (total, id) => total + bytesFor(id),
          0
        );
        const items: QueueItem[] = wanted.map((id) => ({
          id: `q-coll-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          workshopId: id,
          name: plan.names[id] ?? `Workshop mod ${id}`,
          source: 'Workshop',
          sizeLabel: bytesFor(id) > 0 ? formatBytes(bytesFor(id)) : 'SteamCMD',
          sizeMb: bytesFor(id) / (1024 * 1024),
          progress: 0,
          status: 'Queued',
          targetFolder: effectiveModsFolderPath,
          addedAt,
          author: 'Steam Workshop',
          version: '',
          gameVersions: [],
          isDependency: !members.has(id),
        }));
        for (const item of items) {
          workshopBatchIdsRef.current.add(item.id);
        }
        dispatchQueue({
          type: 'ENQUEUE',
          items,
          paused: options?.startNow
            ? false
            : queuePausedRef.current || queueOnlyRef.current,
        });
        if (options?.startNow && items[0]) {
          setQueuePaused(false);
          dispatchQueue({ type: 'START_ITEM', id: items[0].id });
        }
        const depCount = items.filter((item) => item.isDependency).length;
        const skipped = plan.orderedIds.length - items.length;
        const sizeText =
          collectionBytes > 0 ? ` (${formatBytes(collectionBytes)})` : '';
        const msg = `Queued ${items.length} mod(s) from “${label}”${sizeText}${
          depCount > 0 ? `, including ${depCount} dependency` : ''
        }`;
        appendQueueLog(
          'info',
          `${msg} (${workshopId})${
            skipped > 0 ? `. ${skipped} already installed or queued.` : '.'
          }`
        );
        setStatusMessage(msg);
        showToast(msg);
        return;
      }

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

      const missingDepIds = findMissingDependencyIds({
        dependencyIds: orderedDepIds,
        installed: installedKeys,
        queued: activeQueuedIds,
      });
      const isMainAlreadyQueued = activeQueuedIds.has(workshopId);
      const isMainInstalled =
        installedKeys.has(workshopId) ||
        installedKeys.has(workshopId.toLowerCase());

      // "Download" on a mod that is already on disk should not run SteamCMD or
      // re-queue its dependencies. The updater/"requeue" path passes force so
      // updates still work.
      if (!options?.force && isMainInstalled) {
        const alreadyMsg = `${rootDetails.title} is already installed.`;
        appendQueueLog(
          'info',
          `${rootDetails.title} (${workshopId}) is already installed in ${effectiveModsFolderPath}; skipped download.`
        );
        setStatusMessage(alreadyMsg);
        showToast(alreadyMsg);
        return;
      }

      const makeQueueItem = (id: string, isDependency = false): QueueItem => {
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
          isDependency: isDependency || undefined,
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
          const depItem = makeQueueItem(depId, true);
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
        !queuePausedRef.current &&
        !queueOnlyRef.current &&
        activeDownloadId === null;
      lastWorkshopRootTitleRef.current = rootDetails.title;
      for (const item of itemsToEnqueue) {
        workshopBatchIdsRef.current.add(item.id);
      }
      dispatchQueue({
        type: 'ENQUEUE',
        items: itemsToEnqueue,
        paused: options?.startNow
          ? false
          : queuePausedRef.current || queueOnlyRef.current,
      });
      if (options?.startNow && itemsToEnqueue[0]) {
        setQueuePaused(false);
        dispatchQueue({ type: 'START_ITEM', id: itemsToEnqueue[0].id });
      }

      if (queuedDepItems.length > 0) {
        const depListText = queuedDepItems
          .map((d) => `${d.name} (${d.workshopId})`)
          .join(' -> ');
        const logMsg = `Auto-queued ${queuedDepItems.length} missing dependency(s) ahead of ${rootDetails.title} (${workshopId}): ${depListText}.`;
        appendQueueLog('info', logMsg);
        setStatusMessage(logMsg);
        showToast(t('toasts.queuedDependencyS', { length: queuedDepItems.length, title: rootDetails.title }));
      } else if (!config.autoDownloadDependencies && missingDepIds.length > 0) {
        const skipMsg = `Auto-dependencies skipped for ${rootDetails.title} (${workshopId}) — autoDownloadDependencies is disabled; missing: ${missingDepIds.join(', ')}.`;
        appendQueueLog('warn', skipMsg);
        setStatusMessage(skipMsg);
        showToast(t('toasts.queuedAutoDependenciesOff', { title: rootDetails.title }));
      } else {
        // The size is known before the download starts, so the queue entry is
        // not a blank 'SteamCMD' label for the first seconds of a big mod.
        const knownSize =
          rootDetails.fileSizeLabel &&
          rootDetails.fileSizeLabel !== 'SteamCMD'
            ? ` · ${rootDetails.fileSizeLabel}`
            : '';
        const baseMsg = startingNow
          ? `Downloading ${rootDetails.title} (${workshopId})${knownSize}...`
          : `Queued ${rootDetails.title} (${workshopId})${knownSize}`;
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
      t,
    ]
  );

  /** Right-click "Queue download": adds to the queue, honoring pause/queue-only. */
  const handleQueueWorkshopDownload = useCallback(
    (workshopId: string) => {
      void handleDownloadWorkshopId(workshopId, { force: true });
    },
    [handleDownloadWorkshopId]
  );

  /** Right-click "Download now": starts this mod straight away, queue or not. */
  const handleDownloadWorkshopNow = useCallback(
    (workshopId: string) => {
      void handleDownloadWorkshopId(workshopId, { force: true, startNow: true });
    },
    [handleDownloadWorkshopId]
  );

  useEffect(() => {
    if (!window.electronAPI?.onWorkshopContextMenu) return;
    return window.electronAPI.onWorkshopContextMenu((payload) => {
      setContextMenu({
        x: Math.min(payload.x, window.innerWidth - 250),
        // The main process reports the page's own coordinates already offset
        // by the browser pane, so this is a window position.
        y: Math.min(payload.y, window.innerHeight - 220),
        linkUrl: payload.linkUrl,
        pageUrl: payload.pageUrl,
        linkWorkshopId: payload.linkWorkshopId,
        pageWorkshopId: payload.pageWorkshopId,
        snapshot: payload.snapshot,
        pane: payload.pane,
      });
    });
  }, []);

  // Listen to right-click context actions and target=_blank links from the
  // Steam pages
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
    // A downloading item owns a SteamCMD process. Removing it has to stop that
    // process, or the mod still lands on disk afterwards. Checking the status
    // as well covers the window where no process exists yet — the item is
    // waiting for the SteamCMD lock or sitting in a retry pause.
    const removing = queue.find((item) => item.id === id);
    if (removing?.status === 'Downloading' || activeDownloadId === id) {
      void desktopApi.cancelWorkshopDownload(id).catch(() => {});
    }
    dispatchQueue({ type: 'REMOVE_ITEM', id });
  };

  const handleClearCompletedQueue = () => {
    dispatchQueue({ type: 'CLEAR_COMPLETED' });
  };

  const handleToggleDownloadedEnabled = async (id: string) => {
    const mod = downloadedMods.find((m) => m.id === id);
    if (!mod) return;
    const nextEnabled = !mod.enabled;
    // Optimistic flip; the rescan below replaces it with what is on disk.
    setDownloadedMods((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled: nextEnabled } : m))
    );
    try {
      await desktopApi.setModEnabled(mod.packageId, nextEnabled);
      await scanModsFolder();
      const rimSortNote = rimSortStatus?.isRunning
        ? ' Reload RimSort to pick up the change.'
        : '';
      showToast(t('toasts.inModsconfigXml', { value1: nextEnabled ? 'Enabled' : 'Disabled', name: mod.name, rimSortNote: rimSortNote }));
    } catch (err) {
      setDownloadedMods((prev) =>
        prev.map((m) => (m.id === id ? { ...m, enabled: mod.enabled } : m))
      );
      showToast(t('toasts.couldNot', { value1: nextEnabled ? 'enable' : 'disable', name: mod.name, message: (err as Error).message }));
    }
  };

  // A batch of enabled flags in one pass: the bisect helper switches half the
  // list at a time, and rescanning after every single mod would make each round
  // take minutes.
  const handleSetModsEnabled = async (
    changes: Array<{ id: string; enabled: boolean }>
  ) => {
    const targets = changes
      .map((change) => ({
        ...change,
        mod: downloadedMods.find((m) => m.id === change.id),
      }))
      .filter(
        (entry): entry is { id: string; enabled: boolean; mod: DownloadedMod } =>
          Boolean(entry.mod)
      );
    if (targets.length === 0) return;
    const nextState = new Map(targets.map((t) => [t.id, t.enabled]));
    setDownloadedMods((prev) =>
      prev.map((m) =>
        nextState.has(m.id)
          ? { ...m, enabled: nextState.get(m.id) as boolean }
          : m
      )
    );
    try {
      for (const target of targets) {
        await desktopApi.setModEnabled(target.mod.packageId, target.enabled);
      }
    } finally {
      await scanModsFolder().catch(() => {});
      await refreshActiveModIds().catch(() => {});
    }
  };

  /** True when the list on disk is not in the order the sorter would write. */
  const [loadOrderNeedsSort, setLoadOrderNeedsSort] = useState(false);
  const refreshLoadOrderSorted = useCallback(async () => {
    try {
      const res = await desktopApi.checkLoadOrderSorted();
      setLoadOrderNeedsSort(!res.sorted);
    } catch {
      // No ModsConfig to compare against, so there is nothing to warn about.
      setLoadOrderNeedsSort(false);
    }
  }, []);

  // Checked on opening the tab and after any hand change to the order. The
  // check reads every About.xml, so it is never run on a timer.
  useEffect(() => {
    if (activeTab !== 'downloaded') return;
    void refreshLoadOrderSorted();
  }, [activeTab, activeModOrder, refreshLoadOrderSorted]);

  const handleSortInstalledMods = async () => {
    try {
      const res = await desktopApi.sortModsLoadOrder();
      setLoadOrderNeedsSort(false);
      await scanModsFolder();
      await refreshActiveModIds().catch(() => {});
      const sortedCount = res.order.length - res.unplaced.length;
      const note =
        res.unplaced.length > 0
          ? ` ${res.unplaced.length} mod(s) without a local About.xml were kept at the end.`
          : '';
      showToast(t('toasts.sortedActiveModsInModsconfigXml', { sortedCount: sortedCount, note: note }));
    } catch (err) {
      showToast(t('toasts.couldNotSortLoadOrder', { message: (err as Error).message }));
    }
  };

  // Hand edits to the load order. The main process rewrites ModsConfig.xml and
  // returns the order it actually wrote, so the list can never drift from disk.
  const handleMoveMod = async (
    packageId: string,
    move: { direction: 'up' | 'down' } | { before: string } | { after: string }
  ) => {
    try {
      const res = await desktopApi.moveModInLoadOrder({ packageId, move });
      if (res.order.length > 0) applyActiveModIds(res.order);
    } catch (err) {
      showToast(
        t('toasts.couldNot', {
          value1: 'move',
          name: packageId,
          message: (err as Error).message,
        })
      );
    }
  };

  // Undo/redo of hand edits: write a whole order back and mirror what landed.
  const handleSetLoadOrder = async (ids: string[]) => {
    try {
      const res = await desktopApi.setLoadOrder(ids);
      if (res.order.length > 0) applyActiveModIds(res.order);
    } catch (err) {
      showToast(
        t('toasts.couldNot', {
          value1: 'restore',
          name: 'the load order',
          message: (err as Error).message,
        })
      );
    }
  };

  const handleRefreshInstalledMods = async () => {
    await scanModsFolder();
    await refreshActiveModIds().catch(() => {});
    showToast(t('toasts.rescannedTheModsFolder', 'Rescanned the mods folder.'));
  };

  const handleLaunchGame = async (args: string[]) => {
    try {
      const result = await desktopApi.launchGame(args);
      setLaunchOpen(false);
      gameSessionStartedRef.current = true;
      gameWasRunningRef.current = false;
      gameLaunchedAtRef.current = Date.now();
      const notes: string[] = [];
      if (result.modsCopied) {
        notes.push(`copied ${result.modsCopied} mod(s) into the game folder`);
      }
      if (result.modsRemoved) {
        notes.push(
          `removed ${result.modsRemoved} missing mod(s) from the load order`
        );
      }
      showToast(
        notes.length
          ? `${notes.join(', ')}. Launching RimWorld...`
          : 'Launching RimWorld...'
      );
    } catch (err) {
      showToast(t('toasts.couldNotLaunchRimworld', { message: (err as Error).message }));
    }
  };

  const handleRemoveDownloadedMod = async (id: string) => {
    const target = downloadedMods.find((m) => m.id === id);
    if (!target) return;
    try {
      await desktopApi.deleteModFolder(target.folder);
    } catch (err) {
      showToast(t('toasts.couldNotDelete', { name: target.name, message: (err as Error).message }));
      return;
    }
    try {
      await scanModsFolder();
    } catch {
      // deletion succeeded; a failed rescan should not hide that
    }
    void fcpProject.loadReposAndCheck(false);
    void escpProject.loadReposAndCheck(false);
    showToast(t('toasts.deletedFromDiskAndRemovedItFromTheLoadOrder', { name: target.name, folder: target.folder }));
  };

  const handleDeleteUpdaterMod = async (mod: {
    folder: string;
    modName: string;
  }) => {
    try {
      await desktopApi.deleteModFolder(mod.folder);
    } catch (err) {
      showToast(t('toasts.couldNotDelete2', { modName: mod.modName, message: (err as Error).message }));
      return;
    }
    try {
      await scanModsFolder();
    } catch {
      // deletion succeeded; a failed rescan should not hide that
    }
    void fcpProject.loadReposAndCheck(false);
    void escpProject.loadReposAndCheck(false);
    showToast(t('toasts.deletedFrom', { modName: mod.modName, effectiveModsFolderPath: effectiveModsFolderPath }));
  };

  // Finished downloads stay in the drawer as history, so the badge counts only
  // what is still pending — otherwise a mod that just finished makes the header
  // look like something is still queued.
  const pendingQueueCount = queue.filter(
    (q) => q.status === 'Downloading' || q.status === 'Queued'
  ).length;
  const activeDownloadCount = queue.filter(
    (q) => q.status === 'Downloading'
  ).length;

  const navItems = useNavItems(
    config.instanceMode,
    Boolean(config.showCollabProjects)
  );
  const commandItems: CommandItem[] = [
    ...navItems.map((item) => ({
      id: `nav:${item.id}`,
      label: t('command.goTo', { name: item.label }),
      hint: t('command.navigate', 'Navigate'),
      keywords: item.id,
      run: () => setActiveTab(item.id),
    })),
    {
      id: 'action:settings',
      label: t('command.settings', 'Open settings'),
      hint: t('command.action', 'Action'),
      run: () => setSettingsOpen(true),
    },
    {
      id: 'action:queue',
      label: t('command.queue', 'Open download queue'),
      hint: t('command.action', 'Action'),
      run: () => setQueueOpen(true),
    },
    {
      id: 'action:play',
      label: t('command.play', 'Play RimWorld'),
      hint: t('command.action', 'Action'),
      run: () => setLaunchOpen(true),
    },
    {
      id: 'action:refresh',
      label: t('command.refresh', 'Rescan the Mods folder'),
      hint: t('command.action', 'Action'),
      run: () => void scanModsFolder().catch(() => {}),
    },
    {
      id: 'action:sort',
      label: t('command.sort', 'Sort the load order'),
      hint: t('command.action', 'Action'),
      run: () => void handleSortInstalledMods(),
    },
    {
      id: 'action:patch-notes',
      label: t('command.patchNotes', 'Open patch notes'),
      hint: t('command.action', 'Action'),
      run: () => setPatchNotesOpen(true),
    },
  ];

  // packageId -> name for the places that show a mod list without the mods
  // themselves, like the save comparison.
  // The window's own buttons are drawn over the app, so they follow the theme
  // the same way the top bar does, including a custom palette. When they are,
  // the shell puts Play up there beside them instead of in the side nav.
  // Both projects render the same view, so the props live in one place.
  const collabProjectProps = (code: 'fcp' | 'escp') => {
    const project = code === 'fcp' ? fcpProject : escpProject;
    return {
      projectName:
        code === 'fcp'
          ? 'Fallout Collaboration Project'
          : 'Elder Scrolls Collaboration Project',
      shortCode: code === 'fcp' ? 'FCP' : 'ESCP',
      githubOrgName:
        code === 'fcp'
          ? 'FalloutCollaborationProject'
          : 'ElderScrollsCollaborationProject',
      repoPrefix: code === 'fcp' ? 'FCP-*' : 'ESCP-*',
      modsFolderPath: effectiveModsFolderPath,
      installed: project.installed,
      available: project.available,
      rateLimit: project.rateLimit,
      githubError: project.githubError,
      loading: project.loading,
      checkingRepos: project.checkingRepos,
      logs: project.logs,
      runningJob: project.runningJob,
      onRefreshRepos: () => void project.loadReposAndCheck(true),
      onCheckUpdates: (repos?: string[]) => void project.checkUpdates(repos),
      onRunGitAction: project.runGitAction,
      onClearLogs: project.clearLogs,
      history: project.history,
      historyLoading: project.historyLoading,
      onLoadHistory: (repo: string) => void project.loadHistory(repo),
    };
  };

  const [hasTitleBarOverlay, setHasTitleBarOverlay] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      void syncTitleBar().then((active) => {
        if (!cancelled) setHasTitleBarOverlay(active);
      });
    };
    sync();
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => {
      cancelled = true;
      window.removeEventListener(APPEARANCE_EVENT, sync);
    };
  }, [config.theme]);

  // With a drawn-over title bar the folder bar is the window's top row, so it is
  // rendered inside the strip instead of as a row of its own.
  const inTitleStrip = appLayout !== 'top' && hasTitleBarOverlay;
  // The Git tab is optional, so nothing renders there once it is switched off.
  const showGitTab = Boolean(config.showCollabProjects);
  const folderBar = (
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
      inline={inTitleStrip}
    />
  );

  const modNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const mod of downloadedMods) {
      const key = mod.packageId.trim().toLowerCase();
      if (key) map[key] = mod.name;
    }
    return map;
  }, [downloadedMods]);

  return (
    <I18nProvider language={config.language}>
    <div
      className={`h-screen w-screen overflow-hidden flex rimu-shell ${
        appLayout === 'top' ? 'flex-col rimu-shell-top' : ''
      } bg-[var(--bg-canvas)] text-[var(--text-primary)]`}
    >
      {/* Without a top bar the folder bar doubles as the window's own bar, so
          the instance, its path and the folder buttons sit on that top row
          rather than in a second, mostly empty one. */}
      {appLayout !== 'top' && hasTitleBarOverlay && (
        <div className="rimu-titlebar-strip">
          {folderBar}
        </div>
      )}

      {appLayout === 'top' ? (
        <TopNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          instanceMode={config.instanceMode}
          showCollabProjects={Boolean(config.showCollabProjects)}
          queueCount={pendingQueueCount}
          activeDownloadCount={activeDownloadCount}
          onToggleQueue={() => setQueueOpen((v) => !v)}
          onOpenSettings={() => setSettingsOpen(true)}
          onQuickLaunch={() => setLaunchOpen(true)}
          appVersion={appVersion}
          onOpenPatchNotes={() => setPatchNotesOpen((open) => !open)}
        />
      ) : (
                <SideNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          instanceMode={config.instanceMode}
          showCollabProjects={Boolean(config.showCollabProjects)}
          queueCount={pendingQueueCount}
          activeDownloadCount={activeDownloadCount}
          onToggleQueue={() => setQueueOpen((v) => !v)}
          onOpenSettings={() => setSettingsOpen(true)}
          onQuickLaunch={() => setLaunchOpen(true)}
          compact={appLayout === 'rail'}
        />
      )}

      <div className="flex-1 min-h-0 min-w-0 flex flex-col">

      <PatchNotesPanel
        open={patchNotesOpen}
        loading={patchNotesLoading}
        error={patchNotesError}
        version={releaseInfo?.version ?? appVersion}
        publishedAt={releaseInfo?.publishedAt ?? ''}
        notes={releaseInfo?.notes ?? ''}
        releaseUrl={releaseInfo?.url ?? ''}
        updateAvailable={Boolean(appUpdateInfo?.downloadUrl)}
        currentVersion={appVersion}
        installing={installingAppUpdate}
        onInstallUpdate={() => void handleInstallAppUpdate()}
        onClose={() => setPatchNotesOpen(false)}
      />

      {inTitleStrip ? null : folderBar}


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
                onClick={() => void handleInstallAppUpdate()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-70 text-[11.5px] font-semibold text-[var(--accent-fg)] transition-colors"
              >
                {installingAppUpdate && (
                  <span
                    className="inline-block h-3 w-3 rounded-full border-2 border-[var(--accent-fg)]/40 border-t-[var(--accent-fg)] animate-spin"
                    aria-hidden="true"
                  />
                )}
                {installProgressLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAppUpdateInfo(null)}
              aria-label={t('update.dismissAria', 'Dismiss update notification')}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1"
            >
              ×
            </button>
          </div>
        )}
        <div
          key={activeTab}
          className={`flex-1 flex flex-col min-h-0 ${
            // The browser page is a native view drawn over the pane, and a native
            // view ignores an animated ancestor's transform: the page is then
            // drawn offset and clipped instead of following the pane. Every
            // other tab keeps the enter animation.
            activeTab === 'downloader' ? '' : 'rimu-page-enter'
          }`}
        >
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
            versionLocks={config.modVersionLocks ?? {}}
            onDeleteMod={handleDeleteUpdaterMod}
            onReset={handleResetUpdater}
            statusMessage={statusMessage}
            isUpdating={isUpdating}
            gameVersion={gameVersion}
            steamCmdPhase={steamCmdPhase}
            steamCmdLabel={steamCmdLabel}
            onOpenWorkshopInRimu={handleOpenWorkshopInRimu}
            onQueueWorkshopDownload={handleQueueWorkshopDownload}
            onDownloadWorkshopNow={handleDownloadWorkshopNow}
          />
        )}

        {activeTab === 'downloader' && (
          <DownloaderView
            tabs={browserTabs}
            activeTabId={activeBrowserTabId}
            queue={queue}
            onSelectTab={setActiveBrowserTabId}
            onNewTab={handleNewBrowserTab}
            onCloseTab={handleCloseBrowserTab}
            onUpdateTab={handleUpdateBrowserTab}
            onDownloadWorkshopId={handleDownloadWorkshopId}
            queueOnly={queueOnlyMode}
            onToggleQueueOnly={setQueueOnlyMode}
          />
        )}

        {activeTab === 'downloaded' && (
          <DownloadedModsView
            mods={downloadedMods}
            activeOrder={activeModOrder}
            targetFolder={effectiveModsFolderPath}
            onRefresh={handleRefreshInstalledMods}
            onToggleEnabled={handleToggleDownloadedEnabled}
            onSetModsEnabled={handleSetModsEnabled}
            onSortMods={handleSortInstalledMods}
            needsSort={
              // With automatic sorting on, being out of order is momentary.
              loadOrderNeedsSort && !config.autoProvisionInstances
            }
            onMoveMod={handleMoveMod}
            onSetLoadOrder={handleSetLoadOrder}
            onRemoveMod={handleRemoveDownloadedMod}
            gameVersion={gameVersion}
            versionLocks={config.modVersionLocks ?? {}}
            hideOlderWarnings={Boolean(config.hideOlderVersionWarnings)}
            onToggleHideOlderWarnings={handleToggleHideOlderWarnings}
            hideLogErrorBanner={Boolean(config.hideLogErrorBanner)}
            onSetVersionLock={handleSetVersionLock}
            onOpenWorkshopInRimu={handleOpenWorkshopInRimu}
            onQueueWorkshopDownload={handleQueueWorkshopDownload}
            onDownloadWorkshopNow={handleDownloadWorkshopNow}
            onOpenWorkshopSearch={handleOpenWorkshopSearch}
            appLanguage={config.language ?? 'en'}
            logErrors={logErrorSummary.byPackageId}
            logIssueTotals={{
              errors: logErrorSummary.totalErrors,
              warnings: logErrorSummary.totalWarnings,
            }}
            onOpenInstall={(tab) => {
              setInstallTab(tab);
              setInstallOpen(true);
            }}
          />
        )}

        {activeTab === 'git' && showGitTab && (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="flex items-center gap-1 bg-[var(--bg-surface)] px-4 lg:px-6 pt-2">
              <div
                role="tablist"
                aria-label={t('git.panes', 'FCP and ESCP projects')}
                className="flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5"
              >
                {[
                  { id: 'fcp' as const, label: t('nav.fcp') },
                  { id: 'escp' as const, label: t('nav.escp') },
                ].map((pane) => (
                  <button
                    key={pane.id}
                    type="button"
                    role="tab"
                    aria-selected={collabPane === pane.id}
                    onClick={() => setCollabPane(pane.id)}
                    className={`rounded px-3 py-1 text-[12.5px] font-medium transition-colors ${
                      collabPane === pane.id
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {pane.label}
                  </button>
                ))}
              </div>
            </div>
            <FcpGitView {...collabProjectProps(collabPane)} />
          </div>
        )}

        {activeTab === 'textures' && (
          <TexturesView
            mods={downloadedMods}
            activeOrder={activeModOrder}
            onSetLoadOrder={handleSetLoadOrder}
            onOpenModFolder={(folder) => void desktopApi.openModFolder(folder)}
            gameVersion={gameVersion}
          />
        )}

        {activeTab === 'troubleshooting' && (
          <TroubleshootingView modsFolderPath={effectiveModsFolderPath} />
        )}

        {activeTab === 'instances' && config.instanceMode && (
          <InstancesView
            instancesFolder={config.instancesFolder}
            instances={instances}
            activeInstanceId={activeInstanceId}
            rimSortStatus={rimSortStatus}
            instanceBackend={config.instanceBackend}
            onRefreshRimSort={refreshRimSortStatus}
            onSyncInstanceToRimSort={handleSyncInstanceToRimSort}
            onChangeInstancesFolder={async (folder) => {
              await handleSaveConfig({ instancesFolder: folder });
            }}
            onCreateInstance={handleCreateInstance}
            onUpdateInstance={handleUpdateInstance}
            onDeleteInstance={handleDeleteInstance}
            onSelectActiveInstance={handleSelectActiveInstance}
            onCopyMods={setCopyModsTarget}
            onBackupInstance={handleBackupInstance}
            onCloneInstance={handleCloneInstance}
            onRestoreInstanceBackup={handleRestoreInstanceBackup}
            onOpenBackupsFolder={handleOpenBackupsFolder}
            onExportModpack={(instance) => void handleExportModpack(instance)}
            onImportModpack={() => void handleImportModpack()}
            onSharedModpackPreview={(preview) => void openModpackPreview(preview)}
            registryRepo={config.sharedPacksRepo ?? ''}
            modNames={modNameById}
          />
        )}

        {activeTab === 'shared' && config.instanceMode && (
          <SharedPacksModal
            isOpen
            variant="inline"
            registryRepo={config.sharedPacksRepo ?? ''}
            onClose={() => setActiveTab('instances')}
            onImported={(preview) => void openModpackPreview(preview)}
          />
        )}

        <ModpackModal
          preview={modpackPreview}
          progress={modpackProgress}
          result={modpackResult}
          installing={modpackInstalling}
          currentGameLine={modpackGameLine}
          instanceMode={config.instanceMode}
          copySources={modpackCopySources}
          copyFrom={modpackCopyFrom}
          onChangeCopyFrom={setModpackCopyFrom}
          importCurrentSetup={modpackImportCurrentSetup}
          onToggleImportCurrentSetup={setModpackImportCurrentSetup}
          onInstall={() => void handleStartModpackInstall()}
          onDismiss={() => setModpackPreview(null)}
          onStop={() => {
            void desktopApi.cancelModpackInstall(modpackImportIdRef.current);
            showToast(t('toasts.stoppingAfterThisMod', 'Stopping after this mod...'));
          }}
          onCloseResult={() => setModpackResult(null)}
          onCopyOutOfDate={() => void handleCopyHeldBackMods()}
          copyingOutOfDate={copyingHeldBack}
        />

        {toastText && (
          <div
            role="status"
            className={`fixed left-4 z-40 max-w-[340px] px-4 py-2.5 rounded-md bg-[var(--bg-surface-elevated)] border border-[var(--accent)]/60 shadow-xl text-[12.5px] font-medium leading-snug break-words [overflow-wrap:anywhere] text-[var(--text-heading)] ${
              appUpdateInfo ? 'top-28' : 'top-14'
            }`}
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

      <CopyModsModal
        isOpen={copyModsTarget !== null}
        target={copyModsTarget}
        instances={instances}
        onClose={() => setCopyModsTarget(null)}
        onCopied={(result, target) => void handleModsCopied(result, target)}
      />

      <SorterImportModal
        isOpen={sorterImportOpen}
        onDismiss={handleDismissSorterImport}
        onImported={(summary) => {
          setSorterImportOpen(false);
          void handleSaveConfig({ sorterImportPromptSeen: true }).catch(() => {});
          void refreshInstancesAndMods();
          showToast(summary);
        }}
      />

      <SettingsConflictModal
        info={settingsConflict}
        onDismiss={() => setSettingsConflict(null)}
        onResolved={(kept) => {
          setSettingsConflict(null);
          showToast(
            kept === 'older'
              ? 'Using the older settings folder.'
              : 'Keeping the current settings folder.'
          );
        }}
      />

      <ModInstallModal
        isOpen={installOpen}
        initialTab={installTab}
        modsFolderPath={effectiveModsFolderPath}
        onClose={() => setInstallOpen(false)}
        onInstalled={(message) => {
          void scanModsFolder();
          showToast(message);
        }}
      />

      <LaunchModal
        isOpen={launchOpen}
        onClose={() => setLaunchOpen(false)}
        exePath={config.rimWorldExePath}
        onOpenSettings={() => {
          setLaunchOpen(false);
          setSettingsOpen(true);
        }}
        onLaunch={handleLaunchGame}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={config}
        effectiveModsFolderPath={effectiveModsFolderPath}
        rimSortStatus={rimSortStatus}
        rimPyStatus={rimPyStatus}
        onRefreshRimSort={refreshRimSortStatus}
        onRefreshRimPy={refreshRimPyStatus}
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
            showToast(t('toasts.migratedModsConfigFilesSavesScenariosTo', { migratedModsCount: res.migratedModsCount, migratedConfigCount: res.migratedConfigCount, migratedSavesCount: res.migratedSavesCount, migratedScenariosCount: res.migratedScenariosCount, name: res.instance.name }));
          }
          await refreshInstancesAndMods(res.modsDir);
        }}
        onSaveConfig={handleSaveConfig}
        onOpenSorterImport={() => setSorterImportOpen(true)}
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
        instances={instances}
        activeInstanceId={activeInstanceId}
        onImportSorterSetup={() => setSorterImportOpen(true)}
        onComplete={async (patch, options) => {
          await handleSaveConfig(
            options?.importSorter
              ? { ...patch, sorterImportPromptSeen: true }
              : patch
          );
          setFirstRunOpen(false);
          showToast(t('toasts.rimuSetupComplete', 'RIMU setup complete!'));
          // The wizard already asked whether to bring RimSort's setups across,
          // so this is the only place that opens the import — and the question
          // is marked answered either way, so no second window appears later.
          if (options?.importSorter) {
            const detected = await desktopApi.detectSorterImport().catch(() => null);
            if (detected?.candidates?.length) {
              setSorterImportOpen(true);
            }
          }
        }}
      />

      {contextMenu && (
        <div
          className="fixed inset-0 z-50"
          // Tells the browser pane to step aside: the page is a native view and
          // would sit over this menu, so it leaves while the menu is open.
          data-rimu-overlay="workshop-context-menu"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          {contextMenu.snapshot && contextMenu.pane.width > 0 && (
            <img
              src={contextMenu.snapshot}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute select-none"
              style={{
                left: contextMenu.pane.x,
                top: contextMenu.pane.y,
                width: contextMenu.pane.width,
                height: contextMenu.pane.height,
              }}
            />
          )}
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            role="menu"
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
                    showToast(t('toasts.copiedWorkshopId', { id: id }));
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
                  showToast(t('toasts.copiedLinkAddress', 'Copied link address'));
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-selected)] hover:text-[var(--text-heading)]"
              >
                Copy Link Address
              </button>
            )}
          </div>
        </div>
      )}

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        items={commandItems}
      />
      </div>
    </div>
    </I18nProvider>
  );
}
