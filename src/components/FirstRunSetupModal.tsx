import React, { useEffect, useState } from 'react';
import {
  FolderOpen,
  LayoutDashboard,
  Layers,
  Palette,
  Sparkles,
} from 'lucide-react';
import type {
  AppConfig,
  ConfigUpdatePatch,
  GameInstallDetection,
  GameInstance,
  InstanceBackendMode,
  RimPyDetectionStatus,
  RimSortDetectionStatus,
  ThemeId,
} from '../types/mods';
import { LanguageId, SUPPORTED_LANGUAGES, useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import {
  readUiPrefs,
  writeUiPrefs,
  type AppearanceLayout,
} from '../utils/uiPrefs';
import { applyAppearance } from '../utils/appearance';
import {
  tryNativeDirectoryPicker,
  tryNativeRimWorldExePicker,
} from '../utils/folderPicker';

interface FirstRunSetupModalProps {
  isOpen: boolean;
  config: AppConfig;
  rimSortStatus: RimSortDetectionStatus | null;
  rimPyStatus: RimPyDetectionStatus | null;
  /** RIMU instances that already exist, shown instead of a folder to seed. */
  instances: GameInstance[];
  activeInstanceId: string;
  /** Opens the RimSort/RimPy import, which copies mods, saves and scenarios. */
  onImportSorterSetup?: () => void;
  onComplete: (
    patch: ConfigUpdatePatch,
    /** Set when the wizard itself should open the sorter import. */
    options?: { importSorter?: boolean }
  ) => Promise<void>;
}

const QUICK_THEMES: { id: ThemeId; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'rimworld-rim', label: 'RimWorld Rim' },
  { id: 'rimworld-archotech', label: 'RimWorld Archotech' },
  { id: 'skyrim-nord', label: 'Skyrim Nord' },
  { id: 'skyrim-daedric', label: 'Skyrim Daedric' },
  { id: 'fallout-pipboy', label: 'Fallout Pip-Boy' },
];

export const FirstRunSetupModal: React.FC<FirstRunSetupModalProps> = ({
  isOpen,
  config,
  rimSortStatus,
  rimPyStatus,
  instances,
  activeInstanceId,
  onImportSorterSetup,
  onComplete,
}) => {
  const { t } = useTranslation();
  const [instanceMode, setInstanceMode] = useState(config.instanceMode);
  const [instanceBackend, setInstanceBackend] = useState<InstanceBackendMode>(
    // 'auto' was the old default and means the same thing as standalone.
    config.instanceBackend === 'auto' ? 'standalone' : config.instanceBackend
  );
  const [modsFolderPath, setModsFolderPath] = useState(config.modsFolderPath);
  // RimSort is the only external manager RIMU offers, so a machine without it
  // always manages its own instances.
  useEffect(() => {
    if (!isOpen || rimSortStatus?.present) return;
    // Only RimSort can own instances; RimPy chosen as a sorter stays valid.
    setInstanceBackend((current) =>
      current === 'rimsort' ? 'standalone' : current
    );
  }, [isOpen, rimSortStatus?.present]);
  // Filled from the backend's own detection (registry, Steam library files,
  // GOG/Epic install locations), so the field is already right for most users
  // and only needs changing when RimWorld lives somewhere else.
  const [rimWorldExePath, setRimWorldExePath] = useState(
    config.rimWorldExePath
  );
  // Warn instead of provisioning: an empty source folder means an empty
  // instance, and setup should never quietly build one.
  const [modsFolderCount, setModsFolderCount] = useState<number | null>(null);
  const [sorterInstanceCount, setSorterInstanceCount] = useState(0);
  const [alreadyImportedCount, setAlreadyImportedCount] = useState(0);
  /** Bring RimSort's instances across as part of finishing setup. */
  const [importSorter, setImportSorter] = useState(false);
  // RimPy is a sorter, not an instance owner: this keeps it pointed at whatever
  // instance RIMU has active. Off unless the user already asked for it — RIMU
  // is the default for everything and nothing is changed behind their back.
  const [syncRimPyConfig, setSyncRimPyConfig] = useState(
    () => config.syncRimPyConfig
  );
  // Leftover settings from an uninstalled RimPy must not look like a sorter.
  const rimPyInstalled = Boolean(rimPyStatus?.installed);

  // Where the chosen backend actually creates instances. Picking RimSort means
  // its own instances folder, not RIMU's, and the dialog has to say so.
  const usesRimSortInstances =
    instanceBackend === 'rimsort' && Boolean(rimSortStatus?.instancesDir);
  const displayedInstancesFolder = usesRimSortInstances
    ? (rimSortStatus?.instancesDir ?? '')
    : config.instancesFolder;
  // Asked for when the wizard opens, not at startup: the lookup spawns registry
  // queries, and a first paint must never wait on that.
  const [detectedInstall, setDetectedInstall] =
    useState<GameInstallDetection | null>(null);
  // Another sorting app on this machine is worth offering before the user
  // starts building a load order from scratch.
  const [sorterFound, setSorterFound] = useState<{
    instances: number;
    rimPy: boolean;
  } | null>(null);

  // Tell the user up front that an existing setup can come across, instead of
  // only offering it once setup has already finished.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    desktopApi
      .detectSorterImport()
      .then((res) => {
        if (cancelled) return;
        const found = res.candidates?.length ?? 0;
        setSorterInstanceCount(found);
        setAlreadyImportedCount(res.alreadyImported ?? 0);
        setSorterFound(
          found > 0 ? { instances: found, rimPy: Boolean(res.rimPyPresent) } : null
        );
      })
      .catch(() => {
        if (!cancelled) setSorterInstanceCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    // Existing instances own their Mods folders, so the folder field is hidden
    // and there is nothing for a probe to fill in.
    if (!isOpen || (instanceMode && instances.length > 0)) return;
    let cancelled = false;
    desktopApi
      .detectGameInstall()
      .then((res) => {
        if (!cancelled) setDetectedInstall(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, instanceMode, instances.length]);

  useEffect(() => {
    const target = modsFolderPath.trim();
    if (!target) {
      setModsFolderCount(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      desktopApi
        .countModsInFolder(target)
        .then((res) => {
          if (!cancelled) setModsFolderCount(res.ok ? res.count : null);
        })
        .catch(() => {
          if (!cancelled) setModsFolderCount(null);
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [modsFolderPath]);
  // Checked as the user types, debounced like the mods-folder probe, so a typo
  // shows up in the field instead of failing on the next launch. Only the async
  // result sets state, and it carries the path it was made for, so a stale
  // answer can never describe a path the user has since changed.
  useEffect(() => {
    const target = rimWorldExePath.trim();
    if (!target) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      desktopApi
        .checkRimWorldExePath(target)
        .then((res) => {
          if (cancelled || !res.ok) return;
          setExeCheck({
            path: target,
            exists: res.exists !== false,
            message: res.message,
          });
        })
        .catch(() => {});
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [rimWorldExePath]);

  const [autoDownloadDependencies, setAutoDownloadDependencies] = useState(
    config.autoDownloadDependencies
  );
  const [autoProvisionInstances, setAutoProvisionInstances] = useState(
    config.autoProvisionInstances
  );
  const [theme, setTheme] = useState<ThemeId>(config.theme);
  // The interface layout is a UI preference rather than a config field.
  const [layout, setLayout] = useState<AppearanceLayout>(
    () => readUiPrefs().appearanceLayout
  );
  const [showCollab, setShowCollab] = useState(
    Boolean(config.showCollabProjects)
  );
  const [sharedRepo, setSharedRepo] = useState(config.sharedPacksRepo ?? '');
  const [autoUpdateMods, setAutoUpdateMods] = useState(config.autoUpdateMods);
  const [language, setLanguage] = useState<LanguageId>(config.language ?? 'en');
  const [saving, setSaving] = useState(false);
  /** Result of the last check, kept with the path it was made for. */
  const [exeCheck, setExeCheck] = useState<{
    path: string;
    exists: boolean;
    message?: string;
  } | null>(null);

  if (!isOpen) return null;

  const activeInstance =
    instances.find((instance) => instance.id === activeInstanceId) ??
    instances[0] ??
    null;
  const normalizedPath = (value: string) =>
    value.replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '');
  // An instance imported from RimSort (or migrated from a single install) can
  // still point into another app's folder; RIMU only owns what is inside its
  // own instances folder.
  const activeInstanceInRimuFolder = activeInstance
    ? normalizedPath(activeInstance.modsFolderPath).startsWith(
        `${normalizedPath(config.instancesFolder)}/`
      )
    : true;
  // With instances already in RIMU there is no folder to choose: the active
  // instance owns its Mods folder, so setup shows where they live instead of
  // asking for a source folder that would only matter for a new instance.
  const hasExistingInstances =
    instanceMode &&
    (instances.length > 0 ||
      sorterInstanceCount > 0 ||
      alreadyImportedCount > 0 ||
      // A RimPy-only machine has no instances yet, but its setup can still come
      // across, so the panel (and its copy option) has to show.
      Boolean(sorterFound?.rimPy));

  const handleBrowseRimWorldExe = async () => {
    const res = await tryNativeRimWorldExePicker();
    if (res.handled && res.path) {
      setRimWorldExePath(res.path);
    }
  };

  const handleBrowseMods = async () => {
    const res = await tryNativeDirectoryPicker(
      modsFolderPath.trim() || undefined
    );
    if (res.handled && res.path) {
      setModsFolderPath(res.path);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      // Applied now as well as saved, so the shell switches as setup closes.
      writeUiPrefs({ appearanceLayout: layout });
      applyAppearance(readUiPrefs());
      await onComplete(
        {
          instanceMode,
          instanceBackend,
          modsFolderPath: modsFolderPath.trim() || config.modsFolderPath,
          rimWorldExePath: rimWorldExePath.trim(),
          // Picking RimPy as the sorter implies keeping its settings in step.
          syncRimPyConfig: instanceBackend === 'rimpy' ? true : syncRimPyConfig,
          autoDownloadDependencies,
          autoProvisionInstances,
          autoUpdateMods,
          showCollabProjects: showCollab,
          sharedPacksRepo: sharedRepo.trim(),
          theme,
          language,
          hasCompletedSetup: true,
        },
        // Asked here rather than as a second dialog after setup finishes.
        {
          importSorter:
            importSorter &&
            (sorterInstanceCount > 0 || Boolean(sorterFound?.rimPy)),
        }
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-run-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden rimu-page-enter">
        <div className="px-6 py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/20 border border-[var(--accent)]/40 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="first-run-title"
              className="text-[16px] font-semibold text-[var(--text-heading)]"
            >
              {t('firstRun.title', 'Welcome to RIMU')}
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              {t(
                'firstRun.subtitleLong',
                'Quick first-time setup — you can change any of these later in Settings.'
              )}
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* 1. Mode */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-heading)]">
              <Layers className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              {t('firstRun.storageMode', 'Storage Mode')}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setInstanceMode(false)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  !instanceMode
                    ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                    : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                }`}
              >
                <div className="text-[12.5px] font-semibold">
                  {t('firstRun.gameFolder', 'Game Folder')}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {t(
                    'firstRun.gameFolderHint',
                    'Manage one global RimWorld Mods folder'
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setInstanceMode(true)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  instanceMode
                    ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                    : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                }`}
              >
                <div className="text-[12.5px] font-semibold">
                  {t('nav.instances', 'Instances')}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {t('firstRun.instancesHint', 'Separate mod sets, configs & saves')}
                </div>
              </button>
            </div>
            {instanceMode &&
              (alreadyImportedCount > 0 ||
                sorterInstanceCount > 0 ||
                sorterFound?.rimPy) && (
                <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/20 p-3">
                  {alreadyImportedCount > 0 && sorterInstanceCount === 0 && (
                    <p className="break-words text-[11.5px] text-[var(--text-muted)]">
                      {t('firstRun.alreadyImported', {
                        count: alreadyImportedCount,
                      })}
                    </p>
                  )}

                  {(sorterInstanceCount > 0 || sorterFound?.rimPy) && (
                    <label className="flex items-start gap-2 text-[11.5px]">
                      <input
                        type="checkbox"
                        checked={importSorter}
                        onChange={(e) => setImportSorter(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium text-[var(--text-heading)]">
                          {sorterInstanceCount > 0 && sorterFound?.rimPy
                            ? t('firstRun.bringSorterAndRimPy', {
                                count: sorterInstanceCount,
                              })
                            : sorterInstanceCount > 0
                              ? t('firstRun.bringSorter', {
                                  count: sorterInstanceCount,
                                })
                              : t(
                                  'firstRun.bringRimPy',
                                  'Bring my RimPy setup across'
                                )}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                          {t(
                            'firstRun.copyNote',
                            'Mods, saves, config and load order are copied into a new instance. Nothing is moved or deleted.'
                          )}
                        </span>
                      </span>
                    </label>
                  )}

                  {rimPyInstalled && instanceBackend !== 'rimpy' && (
                    <label className="flex items-start gap-2 border-t border-white/10 pt-2.5 text-[11.5px]">
                      <input
                        type="checkbox"
                        checked={syncRimPyConfig}
                        onChange={(e) => setSyncRimPyConfig(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium text-[var(--text-heading)]">
                          {t('firstRun.keepRimPy', 'Keep using RimPy as my sorter')}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                          {t(
                            'firstRun.keepRimPyHint',
                            'RimPy has no instances of its own, so RIMU keeps it pointed at whichever instance is active. Switch instances here and RimPy follows.'
                          )}
                        </span>
                      </span>
                    </label>
                  )}
                </div>
              )}
          </div>

          {/* 2. Who owns instances. RimPy is not a manager: it is offered as
              an import above, so this only appears when RimSort is installed. */}
          {(rimSortStatus?.present || rimPyInstalled) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12.5px] font-semibold text-[var(--text-heading)]">
                <span>
                  {t('settings.instanceBackend', 'Instance Manager & Mod Sorter')}
                </span>
                <span className="text-[11px] font-normal text-[var(--text-muted)]">
                  {[rimSortStatus?.present ? 'RimSort' : '', rimPyInstalled ? 'RimPy' : '']
                    .filter(Boolean)
                    .join(' & ')}{' '}
                  {t('firstRun.detectedSuffix', 'detected')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    'standalone',
                    ...(rimSortStatus?.present ? (['rimsort'] as const) : []),
                    ...(rimPyInstalled ? (['rimpy'] as const) : []),
                  ] as InstanceBackendMode[]
                ).map(
                  (mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setInstanceBackend(mode)}
                      className={`px-2.5 py-2 rounded-lg border text-[11.5px] font-medium transition-colors ${
                        instanceBackend === mode
                          ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                          : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                      }`}
                    >
                      {mode === 'standalone'
                        ? 'RIMU'
                        : mode === 'rimsort'
                          ? 'RimSort'
                          : 'RimPy'}
                    </button>
                  )
                )}
              </div>
              <p className="break-words text-[11px] text-[var(--text-muted)]">
                {instanceBackend === 'rimsort'
                  ? t(
                      'firstRun.backendRimSort',
                      "Instances are created in RimSort's folder and registered with it."
                    )
                  : instanceBackend === 'rimpy'
                    ? t(
                        'firstRun.backendRimPy',
                        "RimPy can't manage instances. RIMU keeps creating them and points RimPy at whichever one is active, so you can still sort there."
                      )
                    : t(
                        'firstRun.backendStandalone',
                        'RIMU creates and owns the instances in its own instances folder.'
                      )}
              </p>
            </div>
          )}

          {/* 3. Existing instances, or the folder a first setup would use */}
          {hasExistingInstances ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-[12.5px] font-semibold text-[var(--text-heading)]">
                <span>
                  {instances.length > 0
                    ? t('firstRun.existingInstances', {
                        count: instances.length,
                      })
                    : t('firstRun.rimSortInstances', 'RimSort Instances')}
                </span>
                {activeInstance && (
                  <span className="truncate text-[11px] font-normal text-[var(--text-muted)]">
                    {t('firstRun.activeInstanceName', {
                      name: activeInstance.name,
                    })}
                  </span>
                )}
              </div>
              <div className="space-y-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
                <div className="flex items-center justify-between gap-2 text-[10.5px] uppercase tracking-wide text-[var(--text-muted)]">
                  <span>{t('firstRun.instancesFolder', 'Instances folder')}</span>
                  <span className="normal-case tracking-normal text-[10px]">
                    {usesRimSortInstances
                      ? t('firstRun.managedByRimSort', 'managed by RimSort')
                      : t('firstRun.managedByRimu', 'managed by RIMU')}
                  </span>
                </div>
                <div className="break-all font-mono text-[11px] text-[var(--text-secondary)]">
                  {displayedInstancesFolder}
                </div>
                {activeInstance && (
                  <>
                    <div className="pt-1 text-[10.5px] uppercase tracking-wide text-[var(--text-muted)]">
                      {t(
                        'firstRun.activeInstanceMods',
                        'Active instance Mods folder'
                      )}
                    </div>
                    <div className="break-all font-mono text-[11px] text-[var(--text-secondary)]">
                      {activeInstance.modsFolderPath}
                    </div>
                  </>
                )}
              </div>
              <p className="break-words text-[11px] text-[var(--text-muted)]">
                {usesRimSortInstances
                  ? t(
                      'firstRun.instancesFolderNoteRimSort',
                      'New instances are created in RimSort’s folder and registered with RimSort; the ones you already have stay where they are. Switch or manage instances in the Instances tab.'
                    )
                  : activeInstance
                    ? t(
                        'firstRun.instancesFolderNoteActive',
                        'RIMU updates the active instance’s Mods folder. Switch or manage instances in the Instances tab.'
                      )
                    : t(
                        'firstRun.instancesFolderNoteEmpty',
                        'These instances are created in the folder above once you import them.'
                      )}
              </p>
              {(sorterFound || (activeInstance && !activeInstanceInRimuFolder)) &&
                onImportSorterSetup && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2">
                    <span className="min-w-0 break-words text-[11px] text-[var(--text-secondary)]">
                      {sorterFound
                        ? sorterFound.instances > 0
                          ? t('firstRun.previousRimSortFound', {
                              count: sorterFound.instances,
                            })
                          : t(
                              'firstRun.previousRimPyFound',
                              'A previous RimPy install was found. Import the game’s mods, saves, scenarios and load order?'
                            )
                        : t(
                            'firstRun.instanceOutsideFolder',
                            'This instance lives outside RIMU’s folder. Import it so RIMU keeps its mods, saves and scenarios in one place.'
                          )}
                    </span>
                    <button
                      type="button"
                      onClick={onImportSorterSetup}
                      className="shrink-0 rounded border border-[var(--status-warn)]/50 px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--status-warn)]/20"
                    >
                      {t('firstRun.importSetup', 'Import…')}
                    </button>
                  </div>
                )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                {t('firstRun.modsFolderLabel', 'RimWorld Mods Folder')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={modsFolderPath}
                  onChange={(e) => setModsFolderPath(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-black/30 border border-white/10 font-mono text-[11.5px] text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleBrowseMods}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[12px] text-[var(--text-primary)]"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  {t('common.browse', 'Browse')}
                </button>
              </div>
              <p className="break-words text-[11px] text-[var(--text-muted)]">
                {instanceMode
                  ? t(
                      'firstRun.modsFolderHintInstances',
                      'RIMU copies your mods from here into a new instance. Each instance keeps its own Mods folder, and that copy is the one RIMU updates from then on.'
                    )
                  : t(
                      'firstRun.modsFolderHintGlobal',
                      'The folder RimWorld loads mods from. RIMU updates it in place.'
                    )}
              </p>
              {instanceMode && modsFolderCount === 0 && (
                <p className="break-words text-[11px] text-[var(--status-warn)]">
                  {t(
                    'firstRun.emptyFolderWarning',
                    'No mods found in that folder. An instance created from it will start empty — you can add mods to the instance afterwards.'
                  )}
                </p>
              )}
              {detectedInstall &&
                modsFolderCount === 0 &&
                detectedInstall.modsFolderPath !== modsFolderPath.trim() && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-2">
                    <span className="min-w-0 break-all text-[11px] text-[var(--text-secondary)]">
                      {t('firstRun.rimWorldFoundAt', 'RimWorld found at')}{' '}
                      <span className="font-mono">
                        {detectedInstall.gameFolder}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setModsFolderPath(detectedInstall.modsFolderPath)
                      }
                      className="shrink-0 rounded border border-[var(--accent)]/50 px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent)]/20"
                    >
                      {t('firstRun.useThisFolder', 'Use this folder')}
                    </button>
                  </div>
                )}
              {instanceMode && modsFolderCount !== null && modsFolderCount > 0 && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {t('firstRun.modsFound', { count: modsFolderCount })}
                </p>
              )}
            </div>
          )}

          {/* 3c. Where RimWorld.exe is (pre-filled by detection, editable) */}
          <div className="space-y-1.5">
            <label
              htmlFor="first-run-rimworld-exe"
              className="text-[12.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('firstRun.rimWorldInstall', 'RimWorld Install')}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="first-run-rimworld-exe"
                type="text"
                value={rimWorldExePath}
                onChange={(e) => setRimWorldExePath(e.target.value)}
                placeholder="C:\Program Files (x86)\Steam\steamapps\common\RimWorld\RimWorldWin64.exe"
                spellCheck={false}
                className="flex-1 px-3 py-1.5 rounded-lg bg-black/30 border border-white/10 font-mono text-[11.5px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={handleBrowseRimWorldExe}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[12px] text-[var(--text-primary)]"
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                {t('common.browse', 'Browse')}
              </button>
            </div>
            <p className="break-words text-[11px] text-[var(--text-muted)]">
              {rimWorldExePath.trim()
                ? t(
                    'firstRun.exeDetectedHint',
                    'Found automatically. Change it if RimWorld is installed somewhere else.'
                  )
                : t(
                    'firstRun.exeMissingHint',
                    'RimWorld.exe was not found on this machine. Point RIMU at it now, or set it later in Settings.'
                  )}
            </p>
            {exeCheck &&
              !exeCheck.exists &&
              exeCheck.path === rimWorldExePath.trim() && (
                <p
                  role="alert"
                  className="break-words text-[11px] text-[var(--status-err)]"
                >
                  {t('firstRun.exeCheckError', {
                    message:
                      exeCheck.message ??
                      t('firstRun.noFileAtPath', 'No file exists at that path.'),
                  })}
                </p>
              )}
          </div>

          {/* 4. Automation Toggles */}
          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between gap-3 cursor-pointer text-[12px] text-[var(--text-secondary)]">
              <span>
                {t(
                  'firstRun.autoDownloadDeps',
                  'Auto-download missing Workshop dependencies'
                )}
              </span>
              <input
                type="checkbox"
                checked={autoDownloadDependencies}
                onChange={(e) => setAutoDownloadDependencies(e.target.checked)}
                className="accent-[var(--accent)] w-4 h-4"
              />
            </label>
            <div className="space-y-1">
              <label className="flex items-center justify-between gap-3 cursor-pointer text-[12px] text-[var(--text-secondary)]">
                <span>
                  {t(
                    'settings.autoProvision',
                    'Enable and sort new downloads automatically'
                  )}
                </span>
                <input
                  type="checkbox"
                  checked={autoProvisionInstances}
                  onChange={(e) => setAutoProvisionInstances(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
              </label>
              <p className="break-words text-[11px] text-[var(--text-muted)]">
                {t(
                  'firstRun.autoProvisionHint',
                  'After a Workshop download, RIMU creates or updates an instance, switches the new mods on and sorts them into place. Turn it off to leave downloads disabled until you enable them yourself.'
                )}
              </p>
            </div>
            <div className="space-y-1">
              <label className="flex items-center justify-between gap-3 cursor-pointer text-[12px] text-[var(--text-secondary)]">
                <span>
                  {t(
                    'settings.autoUpdateTitle',
                    'Check for mod updates at startup and queue them'
                  )}
                </span>
                <input
                  type="checkbox"
                  checked={autoUpdateMods}
                  onChange={(e) => setAutoUpdateMods(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
              </label>
              <p className="break-words text-[11px] text-[var(--text-muted)]">
                {t(
                  'settings.autoUpdateBody',
                  'Off by default. When on, RIMU asks Steam which installed Workshop mods are behind and adds those updates to the download queue at launch.'
                )}
              </p>
            </div>
          </div>

          {/* 4b. Where the tabs live, and the optional projects and list */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-heading)]">
              <LayoutDashboard
                className="w-3.5 h-3.5 text-[var(--accent)]"
                aria-hidden="true"
              />
              {t('appearance.layoutTitle', 'Layout')}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([
                {
                  id: 'top' as const,
                  label: t('appearance.layout.top.label', 'Top bar'),
                  hint: t(
                    'appearance.layout.top.hint',
                    'Tabs along the top, as before.'
                  ),
                },
                {
                  id: 'sidebar' as const,
                  label: t('appearance.layout.sidebar.label', 'Sidebar'),
                  hint: t(
                    'appearance.layout.sidebar.hint',
                    'Tabs down the left side, with labels.'
                  ),
                },
                {
                  id: 'rail' as const,
                  label: t('appearance.layout.rail.label', 'Rail'),
                  hint: t(
                    'appearance.layout.rail.hint',
                    'Icons only, down the left side.'
                  ),
                },
              ]).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setLayout(option.id)}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                    layout === option.id
                      ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                      : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                  }`}
                >
                  <div className="text-[11.5px] font-semibold">{option.label}</div>
                  <div className="mt-0.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
                    {option.hint}
                  </div>
                </button>
              ))}
            </div>
            <label className="flex items-start gap-2 text-[11.5px]">
              <input
                type="checkbox"
                checked={showCollab}
                onChange={(e) => setShowCollab(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
              />
              <span className="min-w-0">
                <span className="block font-medium text-[var(--text-heading)]">
                  {t(
                    'settings.showCollabProjects',
                    'Show the Git tab (FCP & ESCP projects)'
                  )}
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                  {t(
                    'firstRun.showCollabHint',
                    'Adds a Git tab holding the Fallout and Elder Scrolls collaboration projects. It only lists mods; nothing is installed until you ask for it.'
                  )}
                </span>
              </span>
            </label>
            <div className="space-y-1">
              <label
                htmlFor="first-run-shared-repo"
                className="text-[12.5px] font-semibold text-[var(--text-heading)]"
              >
                {t('settings.sharedPacksRepo', 'Shared modpack list')}
              </label>
              <input
                id="first-run-shared-repo"
                type="text"
                value={sharedRepo}
                onChange={(e) => setSharedRepo(e.target.value)}
                placeholder="owner/repo"
                spellCheck={false}
                className="w-full px-3 py-1.5 rounded-lg bg-black/30 border border-white/10 font-mono text-[11.5px] text-[var(--text-primary)]"
              />
              <p className="break-words text-[11px] text-[var(--text-muted)]">
                {t(
                  'settings.sharedPacksRepoHint',
                  "GitHub owner/repo of a list made from the registry template. Empty uses RIMU's list."
                )}
              </p>
            </div>
          </div>

          {/* 5. Language & Theme */}
          <div className="space-y-2">
            <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
              {t('firstRun.language', 'Language')}
            </div>
            <div className="flex flex-wrap gap-1.5 pb-1">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLanguage(lang.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium transition-colors ${
                    language === lang.id
                      ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                      : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-heading)]">
              <Palette className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              {t('firstRun.theme', 'Theme')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_THEMES.map((quickTheme) => (
                <button
                  key={quickTheme.id}
                  type="button"
                  onClick={() => {
                    setTheme(quickTheme.id);
                    document.documentElement.setAttribute(
                      'data-theme',
                      quickTheme.id
                    );
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium transition-colors ${
                    theme === quickTheme.id
                      ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                      : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                  }`}
                >
                  {quickTheme.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/10 flex items-center justify-end gap-2 bg-black/20">
          <button
            type="button"
            onClick={handleFinish}
            disabled={
              saving ||
              Boolean(
                exeCheck &&
                  !exeCheck.exists &&
                  exeCheck.path === rimWorldExePath.trim()
              )
            }
            title={
              exeCheck &&
              !exeCheck.exists &&
              exeCheck.path === rimWorldExePath.trim()
                ? t(
                    'firstRun.fixExePathTitle',
                    'Fix the RimWorld path before finishing'
                  )
                : undefined
            }
            className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-[12.5px] font-semibold text-[var(--accent-fg)] transition-colors"
          >
            {saving
              ? t('firstRun.saving', 'Saving...')
              : t('firstRun.finish', 'Finish Setup')}
          </button>
        </div>
      </div>
    </div>
  );
};
