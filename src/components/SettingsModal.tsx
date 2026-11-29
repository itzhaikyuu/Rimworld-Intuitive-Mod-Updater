import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  FolderSearch,
  KeyRound,
  Layers,
  Palette,
  PackageCheck,
  RefreshCw,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { AppConfig, ConfigUpdatePatch, GameInstance, InstanceBackendMode, RimSortDetectionStatus, ThemeId } from '../types/mods';
import { LanguageId, SUPPORTED_LANGUAGES, useTranslation } from '../i18n';
import pkg from '../../package.json';
import { desktopApi } from '../utils/desktopApi';
import {
  tryNativeDirectoryPicker,
  tryNativeModsConfigFilePicker,
  tryNativeSteamCmdFilePicker,
} from '../utils/folderPicker';

export type SteamCmdPhase = 'idle' | 'checking' | 'downloading' | 'extracting' | 'ready' | 'error';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: AppConfig;
  rimSortStatus?: RimSortDetectionStatus | null;
  onRefreshRimSort?: () => Promise<RimSortDetectionStatus | null>;
  instances?: GameInstance[];
  onMigrateSingleInstall?: (input: {
    name?: string;
    existingInstanceId?: string;
  }) => Promise<void>;
  onSaveConfig: (patch: ConfigUpdatePatch) => Promise<void>;
  onChangeModsFolder: () => void;
  onOpenModsFolder: () => void;
  steamCmdPhase: SteamCmdPhase;
  steamCmdLabel: string;
  steamCmdLogs: string[];
  onAutoDetectSteamCmd: () => void;
}

const THEME_OPTIONS: {
  id: ThemeId;
  name: string;
  subtitle: string;
  bg: string;
  accent: string;
  border: string;
}[] = [
  {
    id: 'dark',
    name: 'Dark Mode',
    subtitle: 'Modern dark obsidian slate',
    bg: '#0b0f14',
    accent: '#e59a38',
    border: '#253040',
  },
  {
    id: 'light',
    name: 'Light Mode',
    subtitle: 'Clean high-contrast light',
    bg: '#f5f7fa',
    accent: '#b45309',
    border: '#d8e0ea',
  },
  {
    id: 'fallout-pipboy',
    name: 'Fallout Pip-Boy Green',
    subtitle: 'CRT charcoal & phosphor green',
    bg: '#0b120d',
    accent: '#2ee66b',
    border: '#1e3d28',
  },
  {
    id: 'fallout-vaulttec',
    name: 'Fallout Vault-Tec',
    subtitle: 'Vault navy, blue & gold trim',
    bg: '#0e1726',
    accent: '#facc15',
    border: '#1d4ed8',
  },
  {
    id: 'fallout-mojave',
    name: 'Fallout Mojave Amber',
    subtitle: 'Espresso charcoal & New Vegas amber',
    bg: '#14100c',
    accent: '#f59e0b',
    border: '#3a2d20',
  },
  {
    id: 'skyrim-nord',
    name: 'Skyrim Nord',
    subtitle: 'Nordic steel & gold',
    bg: '#0d1117',
    accent: '#d4a853',
    border: '#374a63',
  },
  {
    id: 'skyrim-daedric',
    name: 'Skyrim Daedric',
    subtitle: 'Obsidian & crimson',
    bg: '#0b090c',
    accent: '#dc3545',
    border: '#4d3054',
  },
  {
    id: 'rimworld-rim',
    name: 'RimWorld Rim',
    subtitle: 'Colony slate & amber',
    bg: '#111519',
    accent: '#d9822b',
    border: '#3e4c5c',
  },
  {
    id: 'rimworld-archotech',
    name: 'RimWorld Archotech',
    subtitle: 'Jade & archotech cyan',
    bg: '#081210',
    accent: '#2dd4bf',
    border: '#28574e',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  rimSortStatus,
  onRefreshRimSort,
  instances = [],
  onMigrateSingleInstall,
  onSaveConfig,
  onChangeModsFolder,
  onOpenModsFolder,
  steamCmdPhase,
  steamCmdLabel,
  steamCmdLogs,
  onAutoDetectSteamCmd,
}) => {
  const { t } = useTranslation();
  const [steamCmdInput, setSteamCmdInput] = useState(config.steamCmdPath);
  const [modsConfigInput, setModsConfigInput] = useState(config.modsConfigPath);
  const [instancesFolderInput, setInstancesFolderInput] = useState(
    config.instancesFolder
  );
  const [tokenInput, setTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [migrateMode, setMigrateMode] = useState<'new' | 'existing'>('new');
  const [migrateName, setMigrateName] = useState('Migrated RimWorld');
  const [migrateExistingId, setMigrateExistingId] = useState('');
  const [migrating, setMigrating] = useState(false);
  const [migrateProgress, setMigrateProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [appVersion, setAppVersion] = useState(pkg.version);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<{
    checked: boolean;
    updateAvailable: boolean;
    latestVersion: string;
    downloadUrl: string | null;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSteamCmdInput(config.steamCmdPath);
      setModsConfigInput(config.modsConfigPath);
      setInstancesFolderInput(config.instancesFolder);
      setTokenInput('');
      setFeedback(null);
    }
  }, [
    isOpen,
    config.steamCmdPath,
    config.modsConfigPath,
    config.instancesFolder,
  ]);

  if (!isOpen) return null;

  const handleThemeSelect = async (themeId: ThemeId) => {
    await onSaveConfig({ theme: themeId });
  };

  const handleSavePathsAndToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveConfig({
        steamCmdPath: steamCmdInput,
        modsConfigPath: modsConfigInput.trim(),
        ...(tokenInput.trim() ? { githubToken: tokenInput.trim() } : {}),
      });
      setTokenInput('');
      setFeedback('Settings saved to local configuration.');
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleClearToken = async () => {
    setSaving(true);
    try {
      await onSaveConfig({ clearGithubToken: true });
      setFeedback('GitHub Personal Access Token removed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Application Settings"
    >
      <div className="w-full max-w-2xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-topbar)]">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[var(--text-heading)]">
              Settings
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              Paths, GitHub API authentication, and interface theme presets
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <form
          onSubmit={handleSavePathsAndToken}
          className="flex-1 overflow-y-auto p-5 space-y-6"
        >
          {/* 1. RimWorld Mods Folder */}
          <section className="space-y-2">
            <label className="block text-[13px] font-semibold text-[var(--text-heading)]">
              RimWorld Mods Folder
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                value={config.modsFolderPath}
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onChangeModsFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)]"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                {t('folderBar.changeFolder', 'Change Folder')}
              </button>
              <button
                type="button"
                onClick={onOpenModsFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)]"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                {t('folderBar.openFolder', 'Open Folder')}
              </button>
            </div>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Shared across Updater, SteamCMD Downloader, Downloaded Mods, FCP,
              and ESCP repositories.
            </p>
          </section>

          {/* Language & Appearance */}
          <section className="space-y-2.5 p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)]">
            <div className="text-[13px] font-semibold text-[var(--text-heading)]">Language &amp; Appearance</div>

            <label className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-[var(--text-secondary)]">
                {t('settings.language', 'Language')}
              </span>
              <select
                value={config.language ?? 'en'}
                onChange={async (e) => {
                  await onSaveConfig({ language: e.target.value as LanguageId });
                }}
                className="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-[12px] text-[var(--text-secondary)]">
                {t('settings.showCollabProjects', 'Show FCP & ESCP collaboration mod tabs')}
              </span>
              <input
                type="checkbox"
                checked={Boolean(config.showCollabProjects)}
                onChange={async (e) => {
                  await onSaveConfig({ showCollabProjects: e.target.checked });
                }}
                className="accent-[var(--accent)] w-4 h-4"
              />
            </label>
          </section>

          {/* 1a. Install Mode (Single Install vs Instance Mode) */}
          <section className="space-y-2.5 p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers
                  className="w-4 h-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <div>
                  <div className="text-[13px] font-semibold text-[var(--text-heading)]">
                    Install Mode
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    Single Install uses one Mods folder. Instance Mode adds an
                    Instances tab to manage multiple game setups.
                  </div>
                </div>
              </div>

              <div className="inline-flex rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-0.5">
                <button
                  type="button"
                  onClick={async () => {
                    if (config.instanceMode) {
                      await onSaveConfig({ instanceMode: false });
                      setFeedback('Switched to Single Install Mode.');
                    }
                  }}
                  className={`px-3 py-1 rounded text-[12px] font-medium transition-colors ${
                    !config.instanceMode
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Single Install
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!config.instanceMode) {
                      await onSaveConfig({ instanceMode: true });
                      setFeedback(
                        'Switched to Instance Mode. Use the Instances tab to manage instances.'
                      );
                    }
                  }}
                  className={`px-3 py-1 rounded text-[12px] font-medium transition-colors ${
                    config.instanceMode
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Instance Mode
                </button>
              </div>
            </div>

            {config.instanceMode && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <label
                  htmlFor="instances-folder-input"
                  className="block text-[12px] font-medium text-[var(--text-primary)]"
                >
                  Instances Save Folder
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="instances-folder-input"
                    type="text"
                    value={
                  rimSortStatus?.present &&
                  (config.instanceBackend === 'rimsort' ||
                    config.instanceBackend === 'auto')
                    ? rimSortStatus.instancesDir
                    : instancesFolderInput
                }
                    onChange={(e) => setInstancesFolderInput(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await tryNativeDirectoryPicker();
                      if (res.handled && res.path) {
                        setInstancesFolderInput(res.path);
                        await onSaveConfig({ instancesFolder: res.path });
                        setFeedback(`Instances folder set to ${res.path}`);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)]"
                  >
                    <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                    Browse
                  </button>
                  {instancesFolderInput.trim() !== config.instancesFolder && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!instancesFolderInput.trim()) return;
                        await onSaveConfig({
                          instancesFolder: instancesFolderInput.trim(),
                        });
                        setFeedback(
                          `Instances folder saved: ${instancesFolderInput.trim()}`
                        );
                      }}
                      className="px-2.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[11.5px] font-semibold text-[var(--accent-fg)]"
                    >
                      Save
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[var(--text-primary)]">
                  {t('settings.instanceBackend', 'Instance Backend')}
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    ['auto', 'rimsort', 'rimpy', 'standalone'] as InstanceBackendMode[]
                  ).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={async () => {
                          await onSaveConfig({ instanceBackend: mode });
                          setFeedback(`Instance backend set to ${mode}.`);
                        }}
                        className={`px-2.5 py-1 rounded text-[11.5px] font-medium border transition-colors ${
                          config.instanceBackend === mode
                            ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent-bright)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {mode === 'auto'
                          ? 'Auto (RimSort if detected)'
                          : mode === 'rimsort'
                            ? 'RimSort'
                            : mode === 'rimpy'
                              ? 'RimPy'
                              : 'Standalone'}
                      </button>
                    ))}
                </div>
              </div>

              {rimSortStatus && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span>
                    RimSort:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {rimSortStatus.present ? 'Detected' : 'Not detected'}
                    </strong>
                    {rimSortStatus.isRunning ? ' (Currently running)' : ''}
                  </span>
                  {onRefreshRimSort && (
                    <button
                      type="button"
                      onClick={() => void onRefreshRimSort()}
                      className="underline hover:text-[var(--text-primary)]"
                    >
                      Re-check
                    </button>
                  )}
                </div>
              )}

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[12px] text-[var(--text-secondary)]">
                  {t('settings.autoProvision', 'Auto-provision instance & ModsConfig.xml after Workshop downloads')}
                </span>
                <input
                  type="checkbox"
                  checked={config.autoProvisionInstances}
                  onChange={async (e) => {
                    await onSaveConfig({
                      autoProvisionInstances: e.target.checked,
                    });
                  }}
                  className="accent-[var(--accent)] w-4 h-4"
                />
              </label>

              {onMigrateSingleInstall && (
                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-[var(--text-primary)]">
                      Migrate Single Install (Mods, Config &amp; Saves)
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setMigrateMode('new')}
                        className={`px-2 py-0.5 rounded border ${
                          migrateMode === 'new'
                            ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        New Instance
                      </button>
                      {instances.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setMigrateMode('existing');
                            if (!migrateExistingId && instances[0]) {
                              setMigrateExistingId(instances[0].id);
                            }
                          }}
                          className={`px-2 py-0.5 rounded border ${
                            migrateMode === 'existing'
                              ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          Existing Instance
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {migrateMode === 'new' ? (
                      <input
                        type="text"
                        value={migrateName}
                        onChange={(e) => setMigrateName(e.target.value)}
                        placeholder="New instance name..."
                        className="flex-1 min-w-[160px] px-2.5 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
                      />
                    ) : (
                      <select
                        value={migrateExistingId}
                        onChange={(e) => setMigrateExistingId(e.target.value)}
                        className="flex-1 min-w-[160px] px-2.5 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
                      >
                        {instances.map((inst) => (
                          <option key={inst.id} value={inst.id}>
                            {inst.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={
                        migrating ||
                        (migrateMode === 'new' && !migrateName.trim()) ||
                        (migrateMode === 'existing' && !migrateExistingId)
                      }
                      onClick={async () => {
                        setMigrating(true);
                        setMigrateProgress({
                          percent: 5,
                          label: 'Starting migration...',
                        });
                        const unsub = desktopApi.onMigrateProgress((ev) => {
                          setMigrateProgress(ev);
                        });
                        try {
                          await onMigrateSingleInstall(
                            migrateMode === 'new'
                              ? { name: migrateName.trim() }
                              : { existingInstanceId: migrateExistingId }
                          );
                          setFeedback(
                            'Migrated mods, config, and saves into active instance.'
                          );
                        } catch (err) {
                          setFeedback((err as Error).message);
                        } finally {
                          unsub();
                          setMigrating(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[11.5px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
                    >
                      {migrating ? 'Migrating...' : 'Migrate'}
                    </button>
                  </div>

                  {migrateProgress && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                        <span>{migrateProgress.label}</span>
                        <span className="tabular-nums">{migrateProgress.percent}%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--bg-inset)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)] transition-all duration-200"
                          style={{ width: `${migrateProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* 1b. ModsConfig.xml Path */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="mods-config-path-input"
                className="block text-[13px] font-semibold text-[var(--text-heading)]"
              >
                ModsConfig.xml Path
              </label>
              <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
                {config.modsConfigPath ? 'Custom override' : 'Auto-detect'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="mods-config-path-input"
                type="text"
                value={modsConfigInput}
                onChange={(e) => setModsConfigInput(e.target.value)}
                placeholder="Auto-detect (%USERPROFILE%\AppData\LocalLow\Ludeon Studios\RimWorld by Ludeon Studios\Config\ModsConfig.xml)"
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await tryNativeModsConfigFilePicker();
                  if (res.handled && res.path) {
                    setModsConfigInput(res.path);
                    await onSaveConfig({ modsConfigPath: res.path });
                    setFeedback(`ModsConfig.xml path set to ${res.path}`);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)]"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                Browse
              </button>
              <button
                type="button"
                onClick={async () => {
                  setModsConfigInput('');
                  await onSaveConfig({ modsConfigPath: '' });
                  setFeedback('ModsConfig.xml reset to Windows auto-detect.');
                }}
                className="px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)]"
              >
                Reset to Auto-Detect
              </button>
            </div>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Used to detect enabled vs. disabled mods in &lt;activeMods&gt;. Leave blank to auto-detect from the current Windows user&apos;s LocalLow RimWorld Config folder.
            </p>
          </section>

          {/* 2. SteamCMD.exe Path */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="steamcmd-path-input"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]"
              >
                <Terminal className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                {t('settings.steamCmd', 'SteamCMD.exe Path')}
              </label>
              <span
                className={`text-[11.5px] font-mono ${
                  steamCmdPhase === 'ready'
                    ? 'text-[var(--status-ok)]'
                    : steamCmdPhase === 'error'
                      ? 'text-[var(--status-err)]'
                      : 'text-[var(--accent)]'
                }`}
              >
                {steamCmdLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="steamcmd-path-input"
                type="text"
                value={steamCmdInput}
                onChange={(e) => setSteamCmdInput(e.target.value)}
                placeholder="C:\steamcmd\steamcmd.exe"
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await tryNativeSteamCmdFilePicker();
                  if (res.handled && res.path) {
                    setSteamCmdInput(res.path);
                    await onSaveConfig({ steamCmdPath: res.path });
                    setFeedback(`SteamCMD path set to ${res.path}`);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)]"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                Browse
              </button>
              <button
                type="button"
                disabled={
                  steamCmdPhase === 'checking' ||
                  steamCmdPhase === 'downloading' ||
                  steamCmdPhase === 'extracting'
                }
                onClick={onAutoDetectSteamCmd}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[12px] font-semibold text-[var(--accent-fg)] whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    steamCmdPhase === 'checking' ||
                    steamCmdPhase === 'downloading' ||
                    steamCmdPhase === 'extracting'
                      ? 'animate-spin'
                      : ''
                  }`}
                  aria-hidden="true"
                />
                Auto-Detect
              </button>
              <button
                type="button"
                onClick={() => setSteamCmdInput('C:\\steamcmd\\steamcmd.exe')}
                className="px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)]"
              >
                Windows Default
              </button>
            </div>
            {steamCmdLogs.length > 0 && (
              <div className="max-h-24 overflow-y-auto px-3 py-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
                {steamCmdLogs.map((line, i) => (
                  <div key={i} className="truncate">
                    {line}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. GitHub Personal Access Token */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="github-pat-input"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]"
              >
                <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                GitHub Personal Access Token (Optional)
              </label>
              <span className="text-[11.5px] font-mono tabular-nums text-[var(--text-muted)]">
                {config.hasGithubToken ? '5,000 req/hr limit' : '60 req/hr unauthenticated'}
              </span>
            </div>

            {config.hasGithubToken && (
              <div className="flex items-center justify-between px-3 py-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[12px]">
                <span className="font-mono text-[var(--status-ok)]">
                  Saved token: {config.githubTokenMasked}
                </span>
                <button
                  type="button"
                  onClick={handleClearToken}
                  className="inline-flex items-center gap-1 text-[11.5px] text-[var(--status-err)] hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear Token
                </button>
              </div>
            )}

            <input
              id="github-pat-input"
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder={
                config.hasGithubToken
                  ? 'Enter new token to replace saved PAT...'
                  : 'ghp_... (saved locally to config.json)'
              }
              autoComplete="off"
              className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
            />
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Saved locally on disk to raise the GitHub API rate limit for the
              FCP tab from 60 to 5,000 requests/hour.
            </p>
          </section>

          {/* 4. Workshop Dependencies Toggle */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]">
                <PackageCheck
                  className="w-3.5 h-3.5 text-[var(--accent)]"
                  aria-hidden="true"
                />
                Workshop Dependency Handling
              </div>
              <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
                {config.autoDownloadDependencies ? 'Enabled' : 'Disabled'}
              </span>
            </div>

            <label
              htmlFor="auto-download-deps-toggle"
              className="flex items-start justify-between gap-4 p-3 rounded-lg bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
            >
              <div className="space-y-0.5">
                <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                  Auto-download required Workshop dependencies
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  Automatically checks missing prerequisite frameworks (such as
                  Harmony and HugsLib) and queues them in order before the
                  selected mod.
                </p>
              </div>
              <input
                id="auto-download-deps-toggle"
                type="checkbox"
                checked={config.autoDownloadDependencies}
                onChange={async (e) => {
                  const checked = e.target.checked;
                  try {
                    await onSaveConfig({ autoDownloadDependencies: checked });
                    setFeedback(
                      checked
                        ? 'Auto-download Workshop dependencies enabled.'
                        : 'Auto-download Workshop dependencies disabled.'
                    );
                  } catch (err) {
                    setFeedback((err as Error).message);
                  }
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </label>
          </section>

          {/* 5. Theme Selector */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]">
              <Palette className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              {t('settings.theme', 'Theme Preset')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_OPTIONS.map((theme) => {
                const isActive = config.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => handleThemeSelect(theme.id)}
                    className={`p-3 rounded-lg border text-left flex items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-[var(--bg-selected)] border-[var(--accent)]'
                        : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-8 h-8 rounded-md border flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: theme.bg,
                          borderColor: theme.border,
                        }}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm"
                          style={{ backgroundColor: theme.accent }}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--text-heading)] truncate">
                          {theme.name}
                        </div>
                        <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                          {theme.subtitle}
                        </div>
                      </div>
                    </div>
                    {isActive && (
                      <Check
                        className="w-4 h-4 text-[var(--accent)] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* App Version & GitHub Update Check */}
          <section className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <span>
                RIMU <strong className="text-[var(--text-primary)]">v{appVersion}</strong>
              </span>
              {updateResult?.checked && (
                <span
                  className={
                    updateResult.updateAvailable
                      ? 'text-[var(--accent)] font-medium'
                      : 'text-[var(--status-ok)]'
                  }
                >
                  {updateResult.updateAvailable
                    ? `Update available: ${updateResult.latestVersion}`
                    : 'Up to date'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {updateResult?.updateAvailable && updateResult.downloadUrl && (
                <button
                  type="button"
                  onClick={() =>
                    void desktopApi.installAppUpdate(updateResult.downloadUrl!)
                  }
                  className="px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[11.5px] font-semibold text-[var(--accent-fg)]"
                >
                  Install Update
                </button>
              )}
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={async () => {
                  setCheckingUpdate(true);
                  try {
                    const res = await desktopApi.checkAppUpdate();
                    setAppVersion(res.currentVersion);
                    setUpdateResult({
                      checked: true,
                      updateAvailable: res.updateAvailable,
                      latestVersion: res.latestVersion,
                      downloadUrl: res.downloadUrl,
                    });
                  } finally {
                    setCheckingUpdate(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-inset)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] text-[var(--text-primary)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3 h-3 ${checkingUpdate ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {checkingUpdate ? 'Checking...' : t('settings.checkUpdates', 'Check for Updates')}
              </button>
            </div>
          </section>

          {feedback && (
            <div className="text-[12.5px] font-medium text-[var(--status-ok)]">
              {feedback}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[12.5px] font-medium text-[var(--text-primary)]"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[12.5px] font-semibold text-[var(--accent-fg)]"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
