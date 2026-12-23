import AppearanceSettings from './AppearanceSettings';
import { ReleaseNotes } from './PatchNotesPanel';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  FileText,
  Folder,
  FolderSearch,
  HardDrive,
  Info,
  KeyRound,
  Layers,
  Monitor,
  Palette,
  PackageCheck,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ConfigUpdatePatch,
  GameInstance,
  InstanceBackendMode,
  RimPyDetectionStatus,
  RimSortDetectionStatus,
  StorageAreaReport,
  StorageUsageReport,
  ThemeId,
} from '../types/mods';
import { formatBytes } from '../utils/downloadBytes';
import { LanguageId, SUPPORTED_LANGUAGES, useTranslation } from '../i18n';
import pkg from '../../package.json';
import { desktopApi } from '../utils/desktopApi';
import {
  currentDesktopPlatform,
  modsConfigDefaultPath,
  rimWorldExeNames,
  rimWorldExePlaceholder,
  steamCmdProgramName,
} from '../utils/platformInfo';
import { GITHUB_TOKEN_URL, normalizeRepoSlug } from '../utils/registryLinks';
import {
  EMPTY_COLORS,
  applyCustomTheme,
  normalizeHex,
  readColorsForTheme,
  themeHasCustomColors,
  writeColorsForTheme,
  type CustomColors,
} from '../utils/customColors';
import {
  tryNativeDirectoryPicker,
  tryNativeModsConfigFilePicker,
  tryNativeRimWorldExePicker,
  tryNativeSteamCmdFilePicker,
} from '../utils/folderPicker';

export type SteamCmdPhase = 'idle' | 'checking' | 'downloading' | 'extracting' | 'ready' | 'error';

/** What each storage area is, in the order the panel lists them. */
const STORAGE_AREA_TEXT: Record<
  string,
  { labelKey: string; label: string; hintKey: string; hint: string }
> = {
  backups: {
    labelKey: 'settings.storageBackups',
    label: 'Mod backups',
    hintKey: 'settings.storageBackupsHint',
    hint: 'A copy of every mod RIMU replaced, so an update can be undone.',
  },
  staging: {
    labelKey: 'settings.storageStaging',
    label: 'SteamCMD download cache',
    hintKey: 'settings.storageStagingHint',
    hint: 'Where each download unpacks before the mod moves into Mods.',
  },
  textureBackups: {
    labelKey: 'settings.storageTextures',
    label: 'Texture backups',
    hintKey: 'settings.storageTexturesHint',
    hint: 'The original PNGs kept by the texture optimizer.',
  },
};

/** The shared size text, with "0 B" for an empty folder. */
function formatStorageSize(bytes: number): string {
  return formatBytes(bytes) || '0 B';
}

type SettingsSectionId =
  | 'general'
  | 'paths'
  | 'storage'
  | 'instances'
  | 'appearance'
  | 'advanced'
  | 'about';

const SETTINGS_SECTIONS: {
  id: SettingsSectionId;
  label: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'general',
    label: 'General',
    labelKey: 'settings.sectionGeneral',
    icon: SlidersHorizontal,
  },
  { id: 'paths', label: 'Paths', labelKey: 'settings.sectionPaths', icon: Folder },
  {
    id: 'storage',
    label: 'Storage',
    labelKey: 'settings.sectionStorage',
    icon: HardDrive,
  },
  {
    id: 'instances',
    label: 'Instances',
    labelKey: 'settings.sectionInstances',
    icon: Layers,
  },
  {
    id: 'appearance',
    label: 'Appearance',
    labelKey: 'settings.sectionAppearance',
    icon: Palette,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    labelKey: 'settings.sectionAdvanced',
    icon: KeyRound,
  },
  { id: 'about', label: 'About', labelKey: 'settings.sectionAbout', icon: Info },
];

/**
 * One color override: a swatch that opens the OS color wheel, a hex box with
 * a number you can type or paste, and a reset back to the theme preset.
 */
const ColorRow: React.FC<{
  label: string;
  hint: string;
  value: string | null;
  fallback: string;
  onChange: (value: string | null) => void;
}> = ({ label, hint, value, fallback, onChange }) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value ?? '');

  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2">
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
          {label}
        </div>
        <div className="break-words text-[11px] text-[var(--text-muted)]">
          {value ? value : hint}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <input
          type="color"
          value={value ?? fallback}
          onChange={(e) => onChange(normalizeHex(e.target.value))}
          aria-label={t('settings.colorPickerAria', { label })}
          className="h-7 w-9 shrink-0 cursor-pointer rounded border border-[var(--border-strong)] bg-transparent p-0"
        />
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            const normalized = normalizeHex(e.target.value);
            if (normalized) onChange(normalized);
          }}
          onBlur={() => setDraft(value ?? '')}
          placeholder={fallback}
          spellCheck={false}
          aria-label={t('settings.colorHexAria', { label })}
          className="w-[92px] rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onChange(null)}
          disabled={value === null}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
        >
          {t('settings.resetColor', 'Reset')}
        </button>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: AppConfig;
  effectiveModsFolderPath?: string;
  rimSortStatus?: RimSortDetectionStatus | null;
  rimPyStatus?: RimPyDetectionStatus | null;
  onRefreshRimSort?: () => Promise<RimSortDetectionStatus | null>;
  onRefreshRimPy?: () => Promise<RimPyDetectionStatus | null>;
  instances?: GameInstance[];
  onMigrateSingleInstall?: (input: {
    name?: string;
  }) => Promise<void>;
  onSaveConfig: (patch: ConfigUpdatePatch) => Promise<void>;
  onChangeModsFolder: () => void;
  onOpenModsFolder: () => void;
  steamCmdPhase: SteamCmdPhase;
  steamCmdLabel: string;
  steamCmdLogs: string[];
  onAutoDetectSteamCmd: () => void;
  /** Reopens the one-time "copy a RimSort setup" offer. */
  onOpenSorterImport?: () => void;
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
    subtitle: 'Near-black with a burnt orange accent',
    bg: '#040506',
    accent: '#b9530a',
    border: '#1b2126',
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
  {
    id: 'custom',
    name: 'Custom',
    subtitle: 'Your own accent & background',
    // Placeholders for the swatch; the card shows the picked colors.
    bg: '#121821',
    accent: '#e59a38',
    border: '#253040',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  effectiveModsFolderPath,
  rimSortStatus,
  rimPyStatus,
  onRefreshRimPy,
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
  onOpenSorterImport,
}) => {
  const { t } = useTranslation();
  const [steamCmdInput, setSteamCmdInput] = useState(config.steamCmdPath);
  const [rimWorldExeInput, setRimWorldExeInput] = useState(
    config.rimWorldExePath
  );
  const [modsConfigInput, setModsConfigInput] = useState(config.modsConfigPath);
  const [instancesFolderInput, setInstancesFolderInput] = useState(
    config.instancesFolder
  );
  const [sharedPacksRepoInput, setSharedPacksRepoInput] = useState(
    config.sharedPacksRepo ?? ''
  );
  // Linux runtime (Proton/Wine) inputs.
  const [protonPrefixInput, setProtonPrefixInput] = useState(
    config.linuxProtonPrefix ?? ''
  );
  const [winePrefixInput, setWinePrefixInput] = useState(
    config.linuxWinePrefix ?? ''
  );
  const [runtimeCommandInput, setRuntimeCommandInput] = useState(
    config.linuxRuntimeCommand ?? ''
  );
  const [tokenInput, setTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [migrateName, setMigrateName] = useState('RimWorld');
  const [migrating, setMigrating] = useState(false);
  const [migrateProgress, setMigrateProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [appVersion, setAppVersion] = useState(pkg.version);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [installPercent, setInstallPercent] = useState(0);
  const [updateResult, setUpdateResult] = useState<{
    checked: boolean;
    updateAvailable: boolean;
    latestVersion: string;
    downloadUrl: string | null;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  // The three folders RIMU writes to outside Mods. Sizes are read when the
  // section is opened, not on a timer: walking a few GB is real disk work.
  const [storageUsage, setStorageUsage] = useState<StorageUsageReport | null>(
    null
  );
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageClearing, setStorageClearing] = useState<string | null>(null);
  const [storageConfirm, setStorageConfirm] = useState<string | null>(null);
  const [pruningBackups, setPruningBackups] = useState(false);

  const loadStorageUsage = useCallback(async () => {
    setStorageLoading(true);
    try {
      setStorageUsage(await desktopApi.readStorageUsage());
    } catch {
      setStorageUsage(null);
    } finally {
      setStorageLoading(false);
    }
  }, []);

  const clearStorage = useCallback(
    async (key: string) => {
      setStorageConfirm(null);
      setStorageClearing(key);
      const result = await desktopApi.clearStorageArea(key).catch(() => null);
      await loadStorageUsage();
      setStorageClearing(null);
      if (!result) {
        setFeedback(
          t(
            'settings.storageClearFailed',
            'That folder could not be emptied. Close SteamCMD or the game and try again.'
          )
        );
        return;
      }
      setFeedback(
        result.ok
          ? `${t('settings.storageCleared', 'Deleted')} ${formatStorageSize(
              result.freedBytes
            )}`
          : (result.error ??
              t(
                'settings.storageClearFailed',
                'That folder could not be emptied. Close SteamCMD or the game and try again.'
              ))
      );
    },
    [loadStorageUsage, t]
  );

  const cleanOldBackups = useCallback(async () => {
    setPruningBackups(true);
    const keep = config.backupRetention ?? 0;
    const result = await desktopApi.pruneModBackups(keep).catch(() => null);
    await loadStorageUsage();
    setPruningBackups(false);
    setFeedback(
      result
        ? `${t('settings.storagePruned', 'Removed')} ${result.removed} · ${formatStorageSize(
            result.freedBytes
          )}`
        : t('settings.storageClearFailed', 'That folder could not be emptied.')
    );
  }, [config, loadStorageUsage, t]);

  // Same stream the update banner uses, so this Install button is not silent.
  useEffect(() => {
    if (!window.electronAPI?.onAppUpdateProgress) return;
    return window.electronAPI.onAppUpdateProgress((progress) =>
      setInstallPercent(progress.percent)
    );
  }, []);
  // General first: it holds the behaviour toggles most people come here for.
  // Deep links (a broken path, say) pass their own starting section.
  const [activeSection, setActiveSection] =
    useState<SettingsSectionId>('general');
  /** Release notes for this build, read the first time About is opened. */
  const [releaseNotes, setReleaseNotes] = useState<{
    version: string;
    notes: string;
    releaseUrl: string;
    /** The notes describe a version newer than the one running. */
    updateAvailable: boolean;
  } | null>(null);

  // Sizes are read when the section is first opened, and kept until Refresh or
  // a clean changes them; the report already cost a disk walk.
  useEffect(() => {
    if (isOpen && activeSection === 'storage' && !storageUsage) {
      void loadStorageUsage();
    }
  }, [isOpen, activeSection, storageUsage, loadStorageUsage]);
  const [releaseNotesLoading, setReleaseNotesLoading] = useState(false);
  const [releaseNotesError, setReleaseNotesError] = useState<string | null>(
    null
  );

  // Fetched on the first visit to About only: the request goes to GitHub, so it
  // has no business running while the dialog sits on another section.
  useEffect(() => {
    if (
      !isOpen ||
      activeSection !== 'about' ||
      releaseNotes ||
      releaseNotesLoading ||
      // A failed attempt stays failed until the dialog is reopened; without
      // this the guard would retry on every render of the error state.
      releaseNotesError
    )
      return;
    let active = true;
    setReleaseNotesLoading(true);
    setReleaseNotesError(null);
    void desktopApi
      .checkAppUpdate()
      .then((res) => {
        if (!active) return;
        setReleaseNotes({
          version: res.latestVersion || res.currentVersion,
          notes: res.releaseNotes ?? '',
          releaseUrl: res.releaseUrl ?? '',
          updateAvailable: Boolean(res.updateAvailable),
        });
      })
      .catch(() => {
        if (active) {
          setReleaseNotesError(
            t('patchNotes.loadFailed', 'Could not load the release notes.')
          );
        }
      })
      .finally(() => {
        if (active) setReleaseNotesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, activeSection, releaseNotes, releaseNotesLoading, releaseNotesError, t]);

  useEffect(() => {
    // Closing the dialog clears a failure so the next visit asks GitHub again.
    if (!isOpen) setReleaseNotesError(null);
  }, [isOpen]);

  const activeInstance =
    instances.find((i) => i.id === config.activeInstanceId) ??
    instances[0] ??
    null;
  const rimSortManagesInstances =
    Boolean(rimSortStatus?.present) && config.instanceBackend === 'rimsort';
  const displayedInstancesFolder = rimSortManagesInstances
    ? (rimSortStatus?.instancesDir ?? instancesFolderInput)
    : instancesFolderInput;

  useEffect(() => {
    if (isOpen) {
      setSteamCmdInput(config.steamCmdPath);
      setRimWorldExeInput(config.rimWorldExePath);
      setModsConfigInput(config.modsConfigPath);
      setInstancesFolderInput(config.instancesFolder);
      setSharedPacksRepoInput(config.sharedPacksRepo ?? '');
      setProtonPrefixInput(config.linuxProtonPrefix ?? '');
      setWinePrefixInput(config.linuxWinePrefix ?? '');
      setRuntimeCommandInput(config.linuxRuntimeCommand ?? '');
      setTokenInput('');
      setFeedback(null);
    }
  }, [
    isOpen,
    config.steamCmdPath,
    config.rimWorldExePath,
    config.modsConfigPath,
    config.instancesFolder,
    config.linuxProtonPrefix,
    config.linuxWinePrefix,
    config.linuxRuntimeCommand,
  ]);

  // Show the version Electron actually loaded (package.json at build time),
  // instead of trusting the value bundled into the renderer.
  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    desktopApi
      .getAppVersion()
      .then((version) => {
        if (mounted && version) setAppVersion(version);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  // Colors are per theme: each preset can carry its own accent and background,
  // and the editor only exists while it is opened from a theme card.
  const [colorEditorTheme, setColorEditorTheme] = useState<ThemeId | null>(null);
  const [customColors, setCustomColors] = useState<CustomColors>(EMPTY_COLORS);

  useEffect(() => {
    if (!isOpen) return;
    // Selecting Custom does not open its editor; the popup is opened by the
    // gear on a theme card and nowhere else.
    setColorEditorTheme(null);
    setCustomColors(readColorsForTheme(config.theme));
  }, [isOpen, config.theme]);

  const updateCustomColors = (patch: Partial<CustomColors>) => {
    const theme = colorEditorTheme ?? config.theme;
    const next = { ...customColors, ...patch };
    setCustomColors(next);
    writeColorsForTheme(theme, next);
    if (theme === config.theme) applyCustomTheme(next);
  };

  // The color editor is per theme and only exists while one is open.
  const editorTheme: ThemeId | null = colorEditorTheme;
  const editorPreset = THEME_OPTIONS.find((theme) => theme.id === editorTheme);

  // The popup is the top layer, so Escape closes it rather than the settings.
  useEffect(() => {
    if (!colorEditorTheme) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setColorEditorTheme(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [colorEditorTheme]);

  if (!isOpen) return null;

  const handleThemeSelect = async (themeId: ThemeId) => {
    const stored = readColorsForTheme(themeId);
    if (themeId === 'custom' && !stored.accent && !stored.background) {
      // Seed from the colors on screen, so Custom never starts out blank.
      const styles = getComputedStyle(document.documentElement);
      const seeded: CustomColors = {
        accent: normalizeHex(styles.getPropertyValue('--accent')),
        background: normalizeHex(styles.getPropertyValue('--bg-canvas')),
      };
      setCustomColors(seeded);
      writeColorsForTheme('custom', seeded);
    } else {
      setCustomColors(stored);
    }
    await onSaveConfig({ theme: themeId });
  };

  /** Opens one theme's color editor, selecting that theme first. */
  const openColorEditor = (themeId: ThemeId) => {
    setColorEditorTheme(themeId);
    setCustomColors(readColorsForTheme(themeId));
    if (themeId !== config.theme) void handleThemeSelect(themeId);
  };

  const handleSavePathsAndToken = async (e?: React.FormEvent) => {
    e?.preventDefault();
    // Only what actually changed: sending the paths back unchanged makes the
    // app rescan the Mods folder and the load order for nothing.
    const patch: ConfigUpdatePatch = {};
    if (steamCmdInput !== config.steamCmdPath) {
      patch.steamCmdPath = steamCmdInput;
    }
    const exePath = rimWorldExeInput.trim();
    if (exePath !== config.rimWorldExePath) patch.rimWorldExePath = exePath;
    const modsConfigPath = modsConfigInput.trim();
    if (modsConfigPath !== config.modsConfigPath) {
      patch.modsConfigPath = modsConfigPath;
    }
    if (tokenInput.trim()) patch.githubToken = tokenInput.trim();
    if (protonPrefixInput.trim() !== (config.linuxProtonPrefix ?? '')) {
      patch.linuxProtonPrefix = protonPrefixInput.trim();
    }
    if (winePrefixInput.trim() !== (config.linuxWinePrefix ?? '')) {
      patch.linuxWinePrefix = winePrefixInput.trim();
    }
    if (runtimeCommandInput.trim() !== (config.linuxRuntimeCommand ?? '')) {
      patch.linuxRuntimeCommand = runtimeCommandInput.trim();
    }
    if (Object.keys(patch).length === 0) {
      setFeedback(t('settings.noChanges', 'Nothing to save — no paths changed.'));
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await onSaveConfig(patch);
      setTokenInput('');
      setFeedback(t('settings.saved', 'Settings saved to local configuration.'));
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
      setFeedback(
        t('settings.tokenRemoved', 'GitHub Personal Access Token removed.')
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
      aria-label={t('settings.ariaLabel', 'Application Settings')}
    >
      <div className="w-full max-w-3xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-topbar)]">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[var(--text-heading)]">
              {t('settings.title', 'Settings')}
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              {t(
                'settings.subtitle',
                'Behaviour, paths, instances, appearance and advanced tools'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.closeAria', 'Close settings')}
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 flex">
          <nav
            aria-label={t('settings.sectionsAria', 'Settings sections')}
            className="w-44 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-topbar)] p-2 space-y-1 overflow-y-auto"
          >
            {SETTINGS_SECTIONS.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-left text-[12.5px] font-medium transition-colors ${isActive ? 'bg-[var(--bg-selected)] text-[var(--text-heading)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'}`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-[var(--accent)]' : ''}`}
                    aria-hidden="true"
                  />
                  {t(section.labelKey, section.label)}
                </button>
              );
            })}
          </nav>

          <form
            onSubmit={handleSavePathsAndToken}
            className="flex-1 overflow-y-auto p-5 space-y-6"
          >
            {activeSection === 'general' && (
              <>
          {/* Language & Appearance */}
          <section className="space-y-2.5 p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)]">
            <div className="text-[13px] font-semibold text-[var(--text-heading)]">
              {t('settings.languageInterface', 'Language & Interface')}
            </div>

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

            {(config.language ?? 'en') !== 'en' && (
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                {t(
                  'settings.translationDisclaimer',
                  'Translations are community-made and may contain mistakes.'
                )}{' '}
                <a
                  href="https://github.com/itzhaikyuu/Rimworld-Intuitive-Mod-Updater/issues"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2 hover:text-[var(--text-primary)]"
                >
                  {t(
                    'settings.reportTranslation',
                    'Report an error in the issues tab'
                  )}
                </a>
              </p>
            )}

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-[12px] text-[var(--text-secondary)]">
                {t(
                  'settings.showCollabProjects',
                  'Show the Git tab (FCP & ESCP projects)'
                )}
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

            <label
              className="flex items-start justify-between gap-3 cursor-pointer"
              title={t(
                'settings.hideLogErrorBannerHint',
                'Turns off the red bar in Installed Mods that reports errors from the last RimWorld log.'
              )}
            >
              <span className="space-y-0.5">
                <span className="block text-[12px] text-[var(--text-secondary)]">
                  {t(
                    'settings.hideLogErrorBanner',
                    'Hide the RimWorld log error banner'
                  )}
                </span>
                <span className="block text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {t(
                    'settings.hideLogErrorBannerHint',
                    'Turns off the red bar in Installed Mods that reports errors from the last RimWorld log.'
                  )}
                </span>
              </span>
              <input
                type="checkbox"
                checked={Boolean(config.hideLogErrorBanner)}
                onChange={async (e) => {
                  await onSaveConfig({ hideLogErrorBanner: e.target.checked });
                }}
                className="mt-0.5 accent-[var(--accent)] w-4 h-4 shrink-0"
              />
            </label>
          </section>

          {/* 4. Workshop Dependencies Toggle */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]">
                <PackageCheck
                  className="w-3.5 h-3.5 text-[var(--accent)]"
                  aria-hidden="true"
                />
                {t('settings.workshopDeps', 'Workshop Dependency Handling')}
              </div>
              <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
                {config.autoDownloadDependencies
                  ? t('settings.enabled', 'Enabled')
                  : t('settings.disabled', 'Disabled')}
              </span>
            </div>

            <label
              htmlFor="auto-download-deps-toggle"
              className="flex items-start justify-between gap-4 p-3 rounded-lg bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
            >
              <div className="space-y-0.5">
                <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                  {t(
                    'settings.autoDownloadDepsTitle',
                    'Auto-download required Workshop dependencies'
                  )}
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {t(
                    'settings.autoDownloadDepsBody',
                    'Automatically checks missing prerequisite frameworks (such as Harmony and HugsLib) and queues them in order before the selected mod.'
                  )}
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
                        ? t(
                            'settings.autoDepsEnabled',
                            'Auto-download Workshop dependencies enabled.'
                          )
                        : t(
                            'settings.autoDepsDisabled',
                            'Auto-download Workshop dependencies disabled.'
                          )
                    );
                  } catch (err) {
                    setFeedback((err as Error).message);
                  }
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </label>
          </section>

          {/* Downloads: what happens to a mod once it lands on disk. */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]">
                <PackageCheck
                  className="w-3.5 h-3.5 text-[var(--accent)]"
                  aria-hidden="true"
                />
                {t('settings.downloads', 'Downloads')}
              </div>
              <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
                {config.autoProvisionInstances
                  ? t('settings.enabled', 'Enabled')
                  : t('settings.disabled', 'Disabled')}
              </span>
            </div>

            <label
              htmlFor="auto-provision-toggle"
              className="flex items-start justify-between gap-4 p-3 rounded-lg bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
            >
              <div className="space-y-0.5">
                <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                  {t(
                    'settings.autoProvision',
                    'Enable and sort new downloads automatically'
                  )}
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {config.instanceMode
                    ? t(
                        'settings.autoProvisionBodyInstance',
                        'After a Workshop download, RIMU switches the new mods on in the active instance and runs the sorter, so they land where the load-order rules put them instead of at the bottom. Turn this off to leave downloaded mods disabled until you enable them yourself.'
                      )
                    : t(
                        'settings.autoProvisionBodyGame',
                        "After a Workshop download, RIMU switches the new mods on in RimWorld's own load order and runs the sorter, so they land where the rules put them instead of at the bottom. Turn this off to leave downloaded mods disabled until you enable them yourself."
                      )}
                </p>
              </div>
              <input
                id="auto-provision-toggle"
                type="checkbox"
                checked={config.autoProvisionInstances}
                onChange={async (e) => {
                  await onSaveConfig({
                    autoProvisionInstances: e.target.checked,
                  });
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </label>

            <label
              htmlFor="auto-update-toggle"
              className="flex items-start justify-between gap-4 p-3 rounded-lg bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
            >
              <div className="space-y-0.5">
                <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                  {t(
                    'settings.autoUpdateTitle',
                    'Check for mod updates at startup and queue them'
                  )}
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {t(
                    'settings.autoUpdateBody',
                    'Off by default. When on, RIMU asks Steam which installed Workshop mods are behind and adds those updates to the download queue at launch. With "Queue only" on they wait for you; otherwise they download straight away. Version-locked mods are skipped. Takes effect on the next launch.'
                  )}
                </p>
              </div>
              <input
                id="auto-update-toggle"
                type="checkbox"
                checked={config.autoUpdateMods}
                onChange={async (e) => {
                  await onSaveConfig({ autoUpdateMods: e.target.checked });
                }}
                className="mt-0.5 w-4 h-4 rounded accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
              <div className="space-y-0.5">
                <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                  {t('settings.updateCheckInterval', 'Check for mod updates every')}
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {t(
                    'settings.updateCheckIntervalBody',
                    'Only Steam metadata is read, so this never downloads or changes a mod. The update list refreshes on its own while RIMU stays open.'
                  )}
                </p>
              </div>
              <select
                value={String(config.modUpdateCheckMinutes ?? 10)}
                onChange={async (e) => {
                  await onSaveConfig({
                    modUpdateCheckMinutes: Number(e.target.value),
                  });
                }}
                className="shrink-0 px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[12px] text-[var(--text-primary)]"
              >
                <option value="0">{t('settings.updateCheckOff', 'Off')}</option>
                <option value="10">
                  {t('settings.updateCheckEvery10', 'Every 10 minutes')}
                </option>
                <option value="30">
                  {t('settings.updateCheckEvery30', 'Every 30 minutes')}
                </option>
                <option value="60">
                  {t('settings.updateCheckEvery60', 'Every hour')}
                </option>
              </select>
            </label>
          </section>

              </>
            )}
            {activeSection === 'paths' && (
              <>
          <p className="text-[12px] text-[var(--text-muted)]">
            {t(
              'settings.pathsIntroBefore',
              'Every folder RIMU reads or writes, including backup locations, is saved to'
            )}{' '}
            <span className="font-mono">paths.txt</span>{' '}
            {t(
              'settings.pathsIntroAfter',
              'in the app data folder each time the app starts. RIMU never moves or deletes mods.'
            )}
          </p>
          {/* RimWorld Executable Path */}
          <section className="space-y-2">
            <label
              htmlFor="rimworld-exe-input"
              className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]"
            >
              <Monitor className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              {t('settings.rimWorldExe', 'RimWorld Executable Path')}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="rimworld-exe-input"
                type="text"
                value={rimWorldExeInput}
                onChange={(e) => setRimWorldExeInput(e.target.value)}
                placeholder={t('settings.rimWorldExePlaceholder', {
                  path: rimWorldExePlaceholder(
                    currentDesktopPlatform(),
                    config.linuxRuntime ?? 'native'
                  ),
                })}
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await tryNativeRimWorldExePicker();
                  if (res.handled && res.path) {
                    setRimWorldExeInput(res.path);
                    await onSaveConfig({ rimWorldExePath: res.path });
                    setFeedback(
                      t('settings.exeSet', { path: res.path })
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)]"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                {t('settings.browse', 'Browse')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  // Ask for a real lookup instead of just clearing the field: a
                  // GOG/registry install is invisible to the default paths.
                  const found = await desktopApi.detectGameInstall();
                  if (found?.exePath) {
                    setRimWorldExeInput(found.exePath);
                    await onSaveConfig({ rimWorldExePath: found.exePath });
                    setFeedback(
                      t('settings.gameDetected', { path: found.gameFolder })
                    );
                    return;
                  }
                  setRimWorldExeInput('');
                  await onSaveConfig({ rimWorldExePath: '' });
                  setFeedback(
                    t('settings.noGameFound', {
                      exe: rimWorldExeNames(
                        currentDesktopPlatform(),
                        config.linuxRuntime ?? 'native'
                      ),
                    })
                  );
                }}
                className="px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)]"
              >
                {t('settings.resetAutoDetect', 'Reset to Auto-Detect')}
              </button>
            </div>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {t('settings.rimWorldExeHint', {
                exe: rimWorldExeNames(
                  currentDesktopPlatform(),
                  config.linuxRuntime ?? 'native'
                ),
              })}
            </p>
          </section>
          {/* 1. RimWorld Mods Folder */}
          <section className="space-y-2">
            <label className="block text-[13px] font-semibold text-[var(--text-heading)]">
              {t('settings.rimWorldModsFolder', 'RimWorld Mods Folder')}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                value={effectiveModsFolderPath || config.modsFolderPath}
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
            <p className="break-words text-[11.5px] text-[var(--text-muted)]">
              {config.instanceMode && activeInstance
                ? t('settings.modsFolderInstance', { name: activeInstance.name })
                : t(
                    'settings.modsFolderShared',
                    'Shared across Updater, SteamCMD Downloader, Installed Mods, FCP, and ESCP repositories.'
                  )}
            </p>
          </section>

          {/* 1b. ModsConfig.xml Path */}
          {config.instanceMode && activeInstance ? (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[13px] font-semibold text-[var(--text-heading)]">
                  {t('settings.modsConfig', 'ModsConfig.xml Path')}
                </label>
                <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
                  {t('settings.activeInstance', 'Active instance')}
                </span>
              </div>
              <input
                type="text"
                readOnly
                value={activeInstance.modsConfigPath}
                placeholder={t(
                  'settings.noModsConfigPlaceholder',
                  'This instance has no ModsConfig.xml yet'
                )}
                className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none"
              />
              <p className="break-words text-[11.5px] text-[var(--text-muted)]">
                {activeInstance.modsConfigPath
                  ? t(
                      'settings.modsConfigInstanceHint',
                      "Each instance keeps its own load order, so RIMU reads and writes this instance's ModsConfig.xml. Change it per instance in the Instances tab."
                    )
                  : t(
                      'settings.modsConfigMissingInstanceHint',
                      'This instance has no ModsConfig.xml yet, so RIMU falls back to the global RimWorld one. Start the game once with this instance, or set the file in the Instances tab.'
                    )}
              </p>
            </section>
          ) : (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="mods-config-path-input"
                className="block text-[13px] font-semibold text-[var(--text-heading)]"
              >
                {t('settings.modsConfig', 'ModsConfig.xml Path')}
              </label>
              <span className="text-[11.5px] font-mono text-[var(--text-muted)]">
                {config.modsConfigPath
                  ? t('settings.customOverride', 'Custom override')
                  : t('settings.autoDetect', 'Auto-detect')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="mods-config-path-input"
                type="text"
                value={modsConfigInput}
                onChange={(e) => setModsConfigInput(e.target.value)}
                placeholder={t('settings.modsConfigPlaceholder', {
                  path: modsConfigDefaultPath(
                    currentDesktopPlatform(),
                    config.linuxRuntime ?? 'native',
                    config.linuxRuntime === 'proton'
                      ? protonPrefixInput.trim() || undefined
                      : config.linuxRuntime === 'wine'
                        ? winePrefixInput.trim() || undefined
                        : undefined
                  ),
                })}
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await tryNativeModsConfigFilePicker(
                    modsConfigInput.trim() || config.modsConfigPath || undefined
                  );
                  if (res.handled && res.path) {
                    setModsConfigInput(res.path);
                    await onSaveConfig({ modsConfigPath: res.path });
                    setFeedback(
                      t('settings.modsConfigSet', { path: res.path })
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)]"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                {t('settings.browse', 'Browse')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setModsConfigInput('');
                  await onSaveConfig({ modsConfigPath: '' });
                  setFeedback(
                    t(
                      'settings.modsConfigReset',
                      'ModsConfig.xml reset to Windows auto-detect.'
                    )
                  );
                }}
                className="px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)]"
              >
                {t('settings.resetAutoDetect', 'Reset to Auto-Detect')}
              </button>
            </div>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {t(
                'settings.modsConfigHint',
                'Used to detect enabled vs. disabled mods in <activeMods>. Leave blank to auto-detect from the RimWorld Config folder.'
              )}
            </p>
          </section>
          )}

          {/* 2. SteamCMD.exe Path */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="steamcmd-path-input"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]"
              >
                <Terminal className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                {t('settings.steamCmdExe', { name: steamCmdProgramName() })}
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
                placeholder={t(
                  'settings.steamCmdPlaceholder',
                  'Leave empty to detect or install SteamCMD automatically'
                )}
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await tryNativeSteamCmdFilePicker();
                  if (res.handled && res.path) {
                    setSteamCmdInput(res.path);
                    await onSaveConfig({ steamCmdPath: res.path });
                    setFeedback(
                      t('settings.steamCmdSet', { path: res.path })
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)]"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                {t('settings.browse', 'Browse')}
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
                {t('settings.autoDetectBtn', 'Auto-Detect')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSteamCmdInput('');
                  void onSaveConfig({ steamCmdPath: '' });
                  setFeedback(
                    t(
                      'settings.steamCmdAutoFeedback',
                      'SteamCMD will be found or installed automatically.'
                    )
                  );
                }}
                className="px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)]"
              >
                {t('settings.useAppFolder', 'Use App Folder')}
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

          {/* Linux only: run the native game, or the Windows game via Proton/Wine */}
          {currentDesktopPlatform() === 'linux' && (
            <>
              <section className="space-y-2">
                <label
                  htmlFor="linux-runtime-select"
                  className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]"
                >
                  <Layers
                    className="w-3.5 h-3.5 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  {t('settings.linuxRuntime', 'Linux game runtime')}
                </label>
                <select
                  id="linux-runtime-select"
                  value={config.linuxRuntime ?? 'native'}
                  onChange={async (e) => {
                    await onSaveConfig({
                      linuxRuntime: e.target.value as 'native' | 'proton' | 'wine',
                    });
                  }}
                  className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none text-[12px] text-[var(--text-primary)]"
                >
                  <option value="native">
                    {t('settings.linuxRuntimeNative', 'Native Linux (default)')}
                  </option>
                  <option value="proton">
                    {t('settings.linuxRuntimeProton', 'Proton (Windows version)')}
                  </option>
                  <option value="wine">
                    {t('settings.linuxRuntimeWine', 'Wine (Windows version)')}
                  </option>
                </select>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {t(
                    'settings.linuxRuntimeHint',
                    'Pick Proton or Wine when you play the Windows version of RimWorld on Linux. RIMU then finds the Windows .exe, reads ModsConfig.xml and saves from the prefix, and starts the game through Proton or Wine.'
                  )}
                </p>
              </section>
              {(config.linuxRuntime === 'proton' ||
                config.linuxRuntime === 'wine') && (
                <>
                  <section className="space-y-2">
                    <label
                      htmlFor="linux-prefix-input"
                      className="block text-[13px] font-semibold text-[var(--text-heading)]"
                    >
                      {config.linuxRuntime === 'proton'
                        ? t('settings.linuxProtonPrefix', 'Proton prefix folder')
                        : t('settings.linuxWinePrefix', 'Wine prefix folder')}
                    </label>
                    <input
                      id="linux-prefix-input"
                      type="text"
                      value={
                        config.linuxRuntime === 'proton'
                          ? protonPrefixInput
                          : winePrefixInput
                      }
                      onChange={(e) => {
                        if (config.linuxRuntime === 'proton') {
                          setProtonPrefixInput(e.target.value);
                        } else {
                          setWinePrefixInput(e.target.value);
                        }
                      }}
                      placeholder={
                        config.linuxRuntime === 'proton'
                          ? t(
                              'settings.linuxProtonPrefixPlaceholder',
                              'Auto-detect (steamapps/compatdata/294100/pfx in your Steam library)'
                            )
                          : t(
                              'settings.linuxWinePrefixPlaceholder',
                              'Default (~/.wine)'
                            )
                      }
                      className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
                    />
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      {config.linuxRuntime === 'proton'
                        ? t(
                            'settings.linuxProtonPrefixHint',
                            'Leave blank to find the RimWorld Proton prefix (compatdata/294100) in your Steam libraries.'
                          )
                        : t(
                            'settings.linuxWinePrefixHint',
                            'Leave blank to use ~/.wine. The game saves and ModsConfig.xml are read inside this prefix.'
                          )}
                    </p>
                  </section>
                  <section className="space-y-2">
                    <label
                      htmlFor="linux-runtime-command-input"
                      className="block text-[13px] font-semibold text-[var(--text-heading)]"
                    >
                      {t('settings.linuxRuntimeCommand', 'Launcher command (optional)')}
                    </label>
                    <input
                      id="linux-runtime-command-input"
                      type="text"
                      value={runtimeCommandInput}
                      onChange={(e) => setRuntimeCommandInput(e.target.value)}
                      placeholder={
                        config.linuxRuntime === 'proton'
                          ? t(
                              'settings.linuxRuntimeCommandPlaceholderProton',
                              'Auto-detect (Proton in your Steam library)'
                            )
                          : t(
                              'settings.linuxRuntimeCommandPlaceholderWine',
                              'Default (wine)'
                            )
                      }
                      className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
                    />
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      {config.linuxRuntime === 'proton'
                        ? t(
                            'settings.linuxRuntimeCommandHintProton',
                            'Leave blank to find Proton in your Steam library. Set the full path to a Proton script to use another version.'
                          )
                        : t(
                            'settings.linuxRuntimeCommandHintWine',
                            'Leave blank to use wine from PATH. Set another Wine program to use a specific build.'
                          )}
                    </p>
                  </section>
                </>
              )}
            </>
          )}
              </>
            )}
            {activeSection === 'storage' && (
              <>
          <p className="text-[12px] text-[var(--text-muted)]">
            {t(
              'settings.storageIntro',
              'RIMU keeps a few copies outside your Mods folder. These are their sizes; nothing here is deleted unless you ask.'
            )}
          </p>

          <section className="space-y-2.5 p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13px] font-semibold text-[var(--text-heading)]">
                {t('settings.storageTitle', 'Disk use')}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                  {storageUsage
                    ? formatStorageSize(storageUsage.totalBytes)
                    : t('settings.storageLoading', 'Reading…')}
                </span>
                <button
                  type="button"
                  onClick={() => void loadStorageUsage()}
                  disabled={storageLoading}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-1 text-[11.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${storageLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {t('settings.storageRefresh', 'Refresh')}
                </button>
              </div>
            </div>

            {(storageUsage?.areas ?? []).map((area) => {
              const text = STORAGE_AREA_TEXT[area.key];
              const busy = storageClearing === area.key;
              const confirming = storageConfirm === area.key;
              return (
                <div
                  key={area.key}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                        {text ? t(text.labelKey, text.label) : area.key}
                      </div>
                      {text && (
                        <div className="text-[11px] leading-snug text-[var(--text-muted)]">
                          {t(text.hintKey, text.hint)}
                        </div>
                      )}
                      <div className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                        {area.path}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                        {area.bytes > 0
                          ? area.label || formatStorageSize(area.bytes)
                          : '0 B'}
                      </span>
                      {confirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void clearStorage(area.key)}
                            className="rounded border border-[var(--status-danger,#dc2626)] bg-[var(--status-danger,#dc2626)] px-2 py-1 text-[11.5px] font-semibold text-white"
                          >
                            {t('settings.storageConfirm', 'Delete all?')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setStorageConfirm(null)}
                            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)]"
                          >
                            {t('settings.storageCancel', 'Cancel')}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setStorageConfirm(area.key)}
                          disabled={busy || area.bytes <= 0}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {busy
                            ? t('settings.storageClearing', 'Deleting…')
                            : t('settings.storageClear', 'Delete')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="space-y-2.5 p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)]">
            <div className="text-[13px] font-semibold text-[var(--text-heading)]">
              {t('settings.storageBackupTitle', 'How many backups to keep')}
            </div>
            <label className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12px] text-[var(--text-secondary)]">
                {t(
                  'settings.storageBackupHint',
                  'When a mod is updated again, older copies of that mod can be removed. Restoring any backup can bring the mod back.'
                )}
              </span>
              <select
                value={String(config.backupRetention ?? 0)}
                onChange={(event) => {
                  void onSaveConfig({
                    backupRetention: Number(event.target.value),
                  });
                }}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg-inset)] px-2 py-1.5 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="0">
                  {t('settings.storageKeepAll', 'Keep every backup')}
                </option>
                <option value="2">
                  {t('settings.storageKeep2', 'Keep the newest 2 per mod')}
                </option>
                <option value="3">
                  {t('settings.storageKeep3', 'Keep the newest 3 per mod')}
                </option>
                <option value="5">
                  {t('settings.storageKeep5', 'Keep the newest 5 per mod')}
                </option>
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void cleanOldBackups()}
                disabled={pruningBackups || (config.backupRetention ?? 0) <= 0}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                {pruningBackups
                  ? t('settings.storagePruning', 'Cleaning…')
                  : t('settings.storagePrune', 'Clean old backups')}
              </button>
            </div>
          </section>
              </>
            )}

            {activeSection === 'instances' && (
              <>
          {/* 1a. Install Mode (game folder vs instances) */}
          <section className="space-y-2.5 p-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers
                  className="w-4 h-4 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <div>
                  <div className="text-[13px] font-semibold text-[var(--text-heading)]">
                    {t('settings.installMode', 'Install Mode')}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    {t(
                      'settings.installModeBody',
                      "Game Folder edits RimWorld's own Mods folder. Instances keep separate mod sets, configs and saves."
                    )}
                  </div>
                </div>
              </div>

              <div className="inline-flex rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-0.5">
                <button
                  type="button"
                  onClick={async () => {
                    if (config.instanceMode) {
                      await onSaveConfig({ instanceMode: false });
                      setFeedback(
                        t('settings.nowGameFolder', 'Now using the game folder.')
                      );
                    }
                  }}
                  className={`px-3 py-1 rounded text-[12px] font-medium transition-colors ${
                    !config.instanceMode
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t('settings.gameFolder', 'Game Folder')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!config.instanceMode) {
                      await onSaveConfig({ instanceMode: true });
                      setFeedback(
                        t(
                          'settings.switchedToInstances',
                          'Switched to Instances. Use the Instances tab to manage them.'
                        )
                      );
                    }
                  }}
                  className={`px-3 py-1 rounded text-[12px] font-medium transition-colors ${
                    config.instanceMode
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t('nav.instances', 'Instances')}
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
              <label
                htmlFor="shared-packs-repo-input"
                className="block text-[12px] font-medium text-[var(--text-primary)]"
              >
                {t('settings.sharedPacksRepo', 'Shared modpack list')}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="shared-packs-repo-input"
                  type="text"
                  value={sharedPacksRepoInput}
                  onChange={(e) => setSharedPacksRepoInput(e.target.value)}
                  placeholder="owner/repo"
                  spellCheck={false}
                  className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
                />
                {(normalizeRepoSlug(sharedPacksRepoInput) ?? '') !==
                  (config.sharedPacksRepo ?? '') && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onSaveConfig({
                        sharedPacksRepo: normalizeRepoSlug(sharedPacksRepoInput) ?? '',
                      });
                      setFeedback(t('settings.sharedPacksSaved', 'Shared list saved.'));
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[11.5px] font-semibold text-[var(--accent-fg)]"
                  >
                    {t('settings.save', 'Save')}
                  </button>
                )}
              </div>
              <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                {t(
                  'settings.sharedPacksRepoHint',
                  'GitHub owner/repo of a list built from the registry template. Leave it empty to hide Shared modpacks.'
                )}
              </p>
              {sharedPacksRepoInput.trim() &&
                !normalizeRepoSlug(sharedPacksRepoInput) && (
                  <p className="text-[11px] text-[var(--status-err)]">
                    {t(
                      'settings.sharedPacksRepoBad',
                      'Use the form owner/repo, or paste the repository URL.'
                    )}
                  </p>
                )}
            </div>

            {config.instanceMode && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <label
                  htmlFor="instances-folder-input"
                  className="block text-[12px] font-medium text-[var(--text-primary)]"
                >
                  {t('settings.instancesSaveFolder', 'Instances Save Folder')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="instances-folder-input"
                    type="text"
                    value={displayedInstancesFolder}
                    readOnly={rimSortManagesInstances}
                    onChange={(e) => setInstancesFolderInput(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)] read-only:opacity-80"
                  />
                  {!rimSortManagesInstances && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await tryNativeDirectoryPicker(
                          instancesFolderInput.trim() ||
                            config.instancesFolder ||
                            undefined
                        );
                        if (res.handled && res.path) {
                          setInstancesFolderInput(res.path);
                          await onSaveConfig({ instancesFolder: res.path });
                          setFeedback(
                            t('settings.instancesFolderSet', { path: res.path })
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)]"
                    >
                      <FolderSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
                      {t('settings.browse', 'Browse')}
                    </button>
                  )}
                  {!rimSortManagesInstances &&
                    instancesFolderInput.trim() !== config.instancesFolder && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!instancesFolderInput.trim()) return;
                          await onSaveConfig({
                            instancesFolder: instancesFolderInput.trim(),
                          });
                          setFeedback(
                            t('settings.instancesFolderSaved', {
                              path: instancesFolderInput.trim(),
                            })
                          );
                        }}
                        className="px-2.5 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[11.5px] font-semibold text-[var(--accent-fg)]"
                      >
                        {t('settings.save', 'Save')}
                      </button>
                    )}
                </div>
                {rimSortManagesInstances && (
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    {t(
                      'settings.rimSortOwnsInstances',
                      "RimSort owns these instances. New ones are created inside RimSort's instances folder and appear in RimSort as well."
                    )}
                  </p>
                )}
              </div>
            )}

            {/* Everything below is a choice between instance managers, sorter
                integration or instance load orders, so it only applies once
                instance mode is on. */}
            {config.instanceMode && (
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              {onOpenSorterImport && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words text-[12px] font-medium text-[var(--text-primary)]">
                    {t('settings.sorterImport', 'Coming from RimSort or RimPy?')}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenSorterImport}
                    className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    {t('settings.sorterImportAction', 'Import a setup…')}
                  </button>
                </div>
              )}
              {/* RIMU and RimSort own instances; RimPy is offered as a sorter
                  only, with a note that it has no notion of instances. */}
              {rimSortStatus?.present || rimPyStatus?.present ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--text-primary)]">
                      {t(
                        'settings.instanceBackend',
                        'Instance Manager & Mod Sorter'
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          'standalone',
                          ...(rimSortStatus?.present ? (['rimsort'] as const) : []),
                          ...(rimPyStatus?.installed ? (['rimpy'] as const) : []),
                        ] as InstanceBackendMode[]
                      ).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={async () => {
                            await onSaveConfig(
                              mode === 'rimpy'
                                ? { instanceBackend: mode, syncRimPyConfig: true }
                                : { instanceBackend: mode }
                            );
                            setFeedback(
                              mode === 'standalone'
                                ? t(
                                    'settings.managerRimu',
                                    'Instance manager set to RIMU.'
                                  )
                                : mode === 'rimsort'
                                  ? t(
                                      'settings.managerRimSort',
                                      'Instance manager set to RimSort.'
                                    )
                                  : t(
                                      'settings.managerRimPy',
                                      'RimPy will sort the active instance.'
                                    )
                            );
                          }}
                          className={`px-2.5 py-1 rounded text-[11.5px] font-medium border transition-colors ${
                            config.instanceBackend === mode ||
                            (mode === 'standalone' &&
                              config.instanceBackend === 'auto')
                              ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent-bright)]'
                              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {mode === 'standalone'
                            ? 'RIMU'
                            : mode === 'rimsort'
                              ? 'RimSort'
                              : 'RimPy'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {config.instanceBackend === 'rimpy'
                      ? t(
                          'settings.backendRimPyBody',
                          "RimPy doesn't support instances, so RIMU keeps creating them and points RimPy at whichever one is active."
                        )
                      : config.instanceBackend === 'rimsort'
                        ? t(
                            'settings.backendRimSortBody',
                            "Instances are created in RimSort's folder and registered with it."
                          )
                        : t(
                            'settings.backendRimuBody',
                            'RIMU creates and owns the instances in its own instances folder.'
                          )}
                  </p>
                </div>
              ) : (
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  {t(
                    'settings.instancesManagedBody',
                    'Instances are managed by RIMU. Install RimSort or RimPy to use them alongside RIMU.'
                  )}
                </p>
              )}

              {rimPyStatus?.installed && config.instanceBackend !== 'rimpy' && (
                <label
                  htmlFor="sync-rimpy-config"
                  className="flex items-start justify-between gap-4 rounded-lg bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-3 cursor-pointer transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                      {t(
                        'settings.syncRimPyTitle',
                        'Also keep RimPy pointed at the active instance'
                      )}
                    </div>
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      {t(
                        'settings.syncRimPyBody',
                        'RimPy has no instances of its own, so RIMU keeps it pointed at whichever instance is active. Switch instances here and RimPy follows.'
                      )}
                    </p>
                  </div>
                  <input
                    id="sync-rimpy-config"
                    type="checkbox"
                    checked={Boolean(config.syncRimPyConfig)}
                    onChange={async (e) => {
                      const checked = e.target.checked;
                      await onSaveConfig({ syncRimPyConfig: checked });
                      setFeedback(
                        checked
                          ? t(
                              'settings.rimPyFollow',
                              'RimPy will follow the active instance.'
                            )
                          : t(
                              'settings.rimPyLeftAlone',
                              'RimPy settings will be left alone.'
                            )
                      );
                    }}
                    className="mt-0.5 w-4 h-4 shrink-0 rounded accent-[var(--accent)] cursor-pointer"
                  />
                </label>
              )}

              {/* RimPy gets the same treatment as RimSort: detection, where
                  its config lives, and a re-check. */}
              {rimPyStatus && (
                <div className="space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">
                      {t('settings.rimPyLabel', 'RimPy:')}{' '}
                      <strong
                        className={
                          rimPyStatus.installed
                            ? 'text-emerald-400'
                            : rimPyStatus.initialized
                              ? 'text-amber-300'
                              : 'text-[var(--text-primary)]'
                        }
                      >
                        {rimPyStatus.installed
                          ? t('settings.statusDetected', 'Detected')
                          : rimPyStatus.initialized
                            ? t('settings.statusNotInstalled', 'Not installed')
                            : t('settings.statusNotDetected', 'Not detected')}
                      </strong>
                      {rimPyStatus.installed && rimPyStatus.isRunning
                        ? t('settings.statusRunning', ' · running')
                        : ''}
                      {rimPyStatus.installed && !rimPyStatus.initialized
                        ? t('settings.statusNoSetup', ' · no setup saved yet')
                        : ''}
                      {!rimPyStatus.installed && rimPyStatus.initialized
                        ? t(
                            'settings.statusSettingsLeft',
                            ' · settings left over'
                          )
                        : ''}
                    </span>
                    {onRefreshRimPy && (
                      <button
                        type="button"
                        onClick={() => void onRefreshRimPy()}
                        className="text-[10.5px] underline text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {t('settings.recheck', 'Re-check')}
                      </button>
                    )}
                  </div>
                  {rimPyStatus.present && (
                    <p className="break-all font-mono text-[10.5px] text-[var(--text-muted)]">
                      {rimPyStatus.initialized
                        ? rimPyStatus.configIniPath
                        : rimPyStatus.dataDir}
                    </p>
                  )}
                  {!rimPyStatus.installed && rimPyStatus.initialized && (
                    <p className="text-[10.5px] text-[var(--text-muted)]">
                      {t(
                        'settings.rimPyGoneBody',
                        'The RimPy program is gone, but its settings are still in this folder. Reinstall RimPy to sort with it — RIMU will write these paths again.'
                      )}
                    </p>
                  )}
                  {!rimPyStatus.present && (
                    <p className="text-[10.5px] text-[var(--text-muted)]">
                      {t(
                        'settings.rimPyMissingBody',
                        'Install RimPy to sort with it; RIMU keeps managing the instances either way.'
                      )}
                    </p>
                  )}
                  {rimPyStatus.isRunning && (
                    <p className="text-[10.5px] text-amber-300/90">
                      {t(
                        'settings.rimPyRunningBody',
                        'RimPy is running, so its config is written when it closes.'
                      )}
                    </p>
                  )}
                </div>
              )}

              {/* RimSort's state lives here rather than in a banner over the
                  instances list: it is a fact about the setting, not the data. */}
              {rimSortStatus && (
                <div className="space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[var(--text-muted)]">
                      {t('settings.rimSortLabel', 'RimSort:')}{' '}
                      <strong
                        className={
                          rimSortStatus.present
                            ? 'text-emerald-400'
                            : 'text-[var(--text-primary)]'
                        }
                      >
                        {rimSortStatus.present
                          ? t('settings.statusDetected', 'Detected')
                          : t('settings.statusNotDetected', 'Not detected')}
                      </strong>
                      {rimSortStatus.isRunning
                        ? t('settings.statusRunning', ' · running')
                        : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {rimSortStatus.isRunning && (
                        <button
                          type="button"
                          onClick={async () => {
                            await desktopApi.closeRimSort();
                            if (onRefreshRimSort) await onRefreshRimSort();
                          }}
                          className="rounded border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-[10.5px] font-medium text-amber-300 hover:bg-amber-500/30"
                        >
                          {t('instances.closeRimSort', 'Close RimSort')}
                        </button>
                      )}
                      {onRefreshRimSort && (
                        <button
                          type="button"
                          onClick={() => void onRefreshRimSort()}
                          className="text-[10.5px] underline text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {t('settings.recheck', 'Re-check')}
                        </button>
                      )}
                    </div>
                  </div>
                  {rimSortStatus.present && (
                    <p className="break-all font-mono text-[10.5px] text-[var(--text-muted)]">
                      {rimSortStatus.dataDir}
                    </p>
                  )}
                  {rimSortStatus.isRunning && (
                    <p className="text-[10.5px] text-amber-300/90">
                      {t(
                        'settings.rimSortRunningBody',
                        'RimSort is running, so instance changes are written to its settings once it closes.'
                      )}
                    </p>
                  )}
                </div>
              )}

            </div>
            )}

            {/* Only offered while the game folder is in use: it copies the
                game's own Mods, Config, Saves and Scenarios into a new instance
                for someone who has never had one. */}
            {!config.instanceMode && onMigrateSingleInstall && (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-[var(--text-primary)]">
                    {t(
                      'settings.migrateTitle',
                      'Copy your game folder into a new instance'
                    )}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {t('settings.migrateContents', 'Mods, Config, Saves & Scenarios')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={migrateName}
                    onChange={(e) => setMigrateName(e.target.value)}
                    placeholder={t(
                      'settings.instanceNamePlaceholder',
                      'Instance name...'
                    )}
                    className="flex-1 min-w-[160px] px-2.5 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
                  />

                  <button
                    type="button"
                    disabled={migrating || !migrateName.trim()}
                    onClick={async () => {
                      setMigrating(true);
                      setMigrateProgress({
                        percent: 5,
                        label: t(
                          'settings.migrateStarting',
                          'Starting migration...'
                        ),
                      });
                      const unsub = desktopApi.onMigrateProgress((ev) => {
                        setMigrateProgress(ev);
                      });
                      try {
                        await onMigrateSingleInstall({
                          name: migrateName.trim(),
                        });
                        setFeedback(
                          t(
                            'settings.migrateDone',
                            'Copied the game folder into a new instance.'
                          )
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
                    {migrating
                      ? t('settings.migrating', 'Copying...')
                      : t('settings.createInstance', 'Create instance')}
                  </button>
                </div>

                <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                  {t(
                    'settings.migrateBody',
                    "Reads RimWorld's own Mods folder, Config, Saves and Scenarios and copies them into a new instance. Nothing in your game folder is moved or deleted, and RIMU switches to Instances when it finishes."
                  )}
                </p>

                {migrateProgress && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span>{migrateProgress.label}</span>
                      <span className="tabular-nums">
                        {migrateProgress.percent}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-200"
                        style={{ width: `${migrateProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
              </>
            )}
            {activeSection === 'appearance' && (
              <>
          {/* 5. Theme Selector */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]">
              <Palette className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              {t('settings.theme', 'Theme Colors')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_OPTIONS.map((theme) => {
                const isActive = config.theme === theme.id;
                const themeColors = readColorsForTheme(theme.id);
                return (
                  <div
                    key={theme.id}
                    className={`rounded-lg border transition-colors ${
                      isActive
                        ? 'bg-[var(--bg-selected)] border-[var(--accent)]'
                        : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {/* Two siblings, not nested controls: the card selects the
                        theme, the gear opens its colors. */}
                    <div className="flex items-center justify-between gap-2 p-3">
                      <button
                        type="button"
                        onClick={() => handleThemeSelect(theme.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-md"
                      >
                        <span
                          className="w-8 h-8 rounded-md border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: themeColors.background ?? theme.bg,
                            borderColor: theme.border,
                          }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{
                              backgroundColor: themeColors.accent ?? theme.accent,
                            }}
                          />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-[var(--text-heading)]">
                            {t(`settings.themePreset.${theme.id}.name`, theme.name)}
                          </span>
                          <span className="block truncate text-[11.5px] text-[var(--text-muted)]">
                            {t(
                              `settings.themePreset.${theme.id}.subtitle`,
                              theme.subtitle
                            )}
                          </span>
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {isActive && (
                          <Check
                            className="w-4 h-4 text-[var(--accent)]"
                            aria-hidden="true"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => openColorEditor(theme.id)}
                          aria-label={t('settings.themeColorsAria', {
                            name: theme.name,
                          })}
                          title={t(
                            'settings.themeColorsTitle',
                            "Change this theme's colors"
                          )}
                          className={`rounded p-1 transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-heading)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                            themeHasCustomColors(theme.id)
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 5b. Layout, corners and density (device-local) */}
          <AppearanceSettings />

              </>
            )}
            {activeSection === 'advanced' && (
              <>
          {/* 3. GitHub Personal Access Token */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="github-pat-input"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]"
              >
                <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                {t(
                  'settings.githubTokenTitle',
                  'GitHub Personal Access Token (Optional)'
                )}
              </label>
              <span className="text-[11.5px] font-mono tabular-nums text-[var(--text-muted)]">
                {config.hasGithubToken
                  ? t('settings.rateLimitAuth', '5,000 req/hr limit')
                  : t('settings.rateLimitAnon', '60 req/hr unauthenticated')}
              </span>
            </div>

            {config.hasGithubToken && (
              <div className="flex items-center justify-between px-3 py-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[12px]">
                <span className="font-mono text-[var(--status-ok)]">
                  {t('settings.savedToken', {
                    token: config.githubTokenMasked ?? '',
                  })}
                </span>
                <button
                  type="button"
                  onClick={handleClearToken}
                  className="inline-flex items-center gap-1 text-[11.5px] text-[var(--status-err)] hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  {t('settings.clearToken', 'Clear Token')}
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
                  ? t(
                      'settings.tokenPlaceholderReplace',
                      'Enter new token to replace saved PAT...'
                    )
                  : t(
                      'settings.tokenPlaceholder',
                      'ghp_... (saved locally to config.json)'
                    )
              }
              autoComplete="off"
              className="w-full px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'settings.tokenHint',
                  'Saved locally on disk. Raises the FCP tab\u2019s GitHub limit from 60 to 5,000 requests/hour, and lets you vote and post to the shared list.'
                )}
              </p>
              <button
                type="button"
                onClick={() =>
                  window.open(GITHUB_TOKEN_URL, '_blank', 'noopener')
                }
                className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                {t('settings.tokenCreate', 'Create a token')}
              </button>
            </div>
          </section>

              </>
            )}
            {activeSection === 'about' && (
              <>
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
                    ? t('settings.updateAvailableVersion', {
                        version: updateResult.latestVersion,
                      })
                    : t('settings.upToDate', 'Up to date')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {updateResult?.updateAvailable && updateResult.downloadUrl && (
                <button
                  type="button"
                  disabled={installingUpdate}
                  onClick={async () => {
                    const url = updateResult.downloadUrl;
                    if (!url) return;
                    setInstallingUpdate(true);
                    setInstallPercent(0);
                    const res = await desktopApi.installAppUpdate(url);
                    if (!res.ok) {
                      setInstallingUpdate(false);
                      setFeedback(
                        res.error || t('settings.updateFailed', 'Failed to install update.')
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-70 text-[11.5px] font-semibold text-[var(--accent-fg)]"
                >
                  {installingUpdate && (
                    <span
                      className="inline-block h-3 w-3 rounded-full border-2 border-[var(--accent-fg)]/40 border-t-[var(--accent-fg)] animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  {installingUpdate
                    ? installPercent > 0
                      ? t('settings.downloadingPercent', {
                          percent: installPercent,
                        })
                      : t('settings.downloading', 'Downloading…')
                    : t('settings.installUpdate', 'Install Update')}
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
                {checkingUpdate
                  ? t('settings.checking', 'Checking...')
                  : t('settings.checkUpdates', 'Check for Updates')}
              </button>
            </div>
          </section>

          {/* What changed in this build, the same notes the version label
              opens elsewhere, so About answers "what did I just install?". */}
          <section className="space-y-1.5 pt-3 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold text-[var(--text-heading)]">
              <FileText
                className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              />
              {releaseNotes?.version
                ? t('patchNotes.titleWithVersion', {
                    version: releaseNotes.version.replace(/^v/i, ''),
                  })
                : t('patchNotes.title', 'Patch notes')}
              {releaseNotes?.updateAvailable && (
                <span className="text-[10.5px] font-medium text-[var(--accent)]">
                  {t('patchNotes.updateAvailable', 'update available')}
                </span>
              )}
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2">
              {releaseNotesLoading && (
                <p className="text-[12px] text-[var(--text-muted)]">
                  {t('patchNotes.loading', 'Loading notes…')}
                </p>
              )}
              {!releaseNotesLoading && releaseNotesError && (
                <p className="text-[12px] text-[var(--status-warn)]">
                  {releaseNotesError}
                </p>
              )}
              {!releaseNotesLoading && !releaseNotesError && (
                <ReleaseNotes notes={releaseNotes?.notes ?? ''} />
              )}
              {!releaseNotesLoading &&
                !releaseNotesError &&
                !releaseNotes?.notes.trim() && (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    {t(
                      'patchNotes.empty',
                      'No release notes were published for this version.'
                    )}
                  </p>
                )}
            </div>
            {releaseNotes?.releaseUrl &&
              /^https:\/\//i.test(releaseNotes.releaseUrl) && (
                <a
                  href={releaseNotes.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--accent)]"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  {t('patchNotes.openRelease', 'Open release on GitHub')}
                </a>
              )}
          </section>
              </>
            )}
          </form>
        </div>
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
              {t('settings.close', 'Close')}
            </button>
            <button
              type="button"
              onClick={() => void handleSavePathsAndToken()}
              disabled={saving}
              className="px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[12.5px] font-semibold text-[var(--accent-fg)]"
            >
              {saving
                ? t('settings.saving', 'Saving...')
                : t('settings.saveSettings', 'Save Settings')}
            </button>
          </div>
      </div>

      {/* Color popup. It floats over the settings pane instead of sitting at the
          bottom of it, so the swatches are reachable without scrolling. */}
      {editorTheme && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('settings.themeColorsFor', {
            name: editorPreset?.name ?? t('settings.themeName', 'Theme'),
          })}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setColorEditorTheme(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-topbar)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-[var(--text-heading)]">
                <Palette
                  className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {t('settings.themeColorsFor', {
                    name:
                      editorPreset?.name ?? t('settings.themeName', 'Theme'),
                  })}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setColorEditorTheme(null)}
                aria-label={t('settings.close', 'Close')}
                className="rounded p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <p className="break-words text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'settings.colorOverridesHint',
                  'Overrides saved with this theme only; the other themes keep their own. Reset a color to go back to the preset.'
                )}
              </p>

              <div
                className="flex h-12 items-center justify-center rounded-md border border-[var(--border-subtle)]"
                style={{
                  backgroundColor:
                    customColors.background ?? editorPreset?.bg ?? '#040506',
                }}
              >
                <span
                  className="h-4 w-16 rounded-sm"
                  style={{
                    backgroundColor:
                      customColors.accent ?? editorPreset?.accent ?? '#b9530a',
                  }}
                />
              </div>

              <div className="space-y-2">
                <ColorRow
                  label={t('settings.customAccent', 'Buttons & accent')}
                  hint={t(
                    'settings.customAccentHint',
                    'Using the preset accent'
                  )}
                  value={customColors.accent}
                  fallback={editorPreset?.accent ?? '#b9530a'}
                  onChange={(accent) => updateCustomColors({ accent })}
                />
                <ColorRow
                  label={t('settings.customBackground', 'Background')}
                  hint={t(
                    'settings.customBackgroundHint',
                    'Using the preset background'
                  )}
                  value={customColors.background}
                  fallback={editorPreset?.bg ?? '#040506'}
                  onChange={(background) => updateCustomColors({ background })}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {themeHasCustomColors(editorTheme) ? (
                  <button
                    type="button"
                    onClick={() =>
                      updateCustomColors({ accent: null, background: null })
                    }
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
                  >
                    {t('settings.usePresetColors', 'Use preset colors')}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setColorEditorTheme(null)}
                  className="rounded bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
                >
                  {t('settings.close', 'Close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
