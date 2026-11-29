import React, { useState } from 'react';
import { FolderOpen, Layers, Palette, Sparkles } from 'lucide-react';
import type {
  AppConfig,
  ConfigUpdatePatch,
  InstanceBackendMode,
  RimPyDetectionStatus,
  RimSortDetectionStatus,
  ThemeId,
} from '../types/mods';
import { LanguageId, SUPPORTED_LANGUAGES } from '../i18n';
import { tryNativeDirectoryPicker } from '../utils/folderPicker';

interface FirstRunSetupModalProps {
  isOpen: boolean;
  config: AppConfig;
  rimSortStatus: RimSortDetectionStatus | null;
  rimPyStatus: RimPyDetectionStatus | null;
  onComplete: (patch: ConfigUpdatePatch) => Promise<void>;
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
  onComplete,
}) => {
  const [instanceMode, setInstanceMode] = useState(config.instanceMode);
  const [instanceBackend, setInstanceBackend] = useState<InstanceBackendMode>(
    config.instanceBackend
  );
  const [modsFolderPath, setModsFolderPath] = useState(config.modsFolderPath);
  const [autoDownloadDependencies, setAutoDownloadDependencies] = useState(
    config.autoDownloadDependencies
  );
  const [autoProvisionInstances, setAutoProvisionInstances] = useState(
    config.autoProvisionInstances
  );
  const [theme, setTheme] = useState<ThemeId>(config.theme);
  const [language, setLanguage] = useState<LanguageId>(config.language ?? 'en');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleBrowseMods = async () => {
    const res = await tryNativeDirectoryPicker();
    if (res.handled && res.path) {
      setModsFolderPath(res.path);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onComplete({
        instanceMode,
        instanceBackend,
        modsFolderPath: modsFolderPath.trim() || config.modsFolderPath,
        autoDownloadDependencies,
        autoProvisionInstances,
        theme,
        language,
        hasCompletedSetup: true,
      });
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
              Welcome to RIMU
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              Quick first-time setup — you can change any of these later in Settings.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* 1. Mode */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-heading)]">
              <Layers className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              Storage Mode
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
                <div className="text-[12.5px] font-semibold">Single Install</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Manage one global RimWorld Mods folder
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
                <div className="text-[12.5px] font-semibold">Instance Mode</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Isolated modpacks, configs &amp; saves
                </div>
              </button>
            </div>
          </div>

          {/* 2. Mod Manager Backend */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12.5px] font-semibold text-[var(--text-heading)]">
              <span>Mod Manager Integration</span>
              <span className="text-[11px] font-normal text-[var(--text-muted)]">
                {rimSortStatus?.present && rimPyStatus?.present
                  ? 'RimSort & RimPy detected'
                  : rimSortStatus?.present
                    ? 'RimSort detected'
                    : rimPyStatus?.present
                      ? 'RimPy detected'
                      : 'Standalone'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(['auto', 'rimsort', 'rimpy', 'standalone'] as InstanceBackendMode[]).map(
                (mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setInstanceBackend(mode)}
                    className={`px-2.5 py-2 rounded-lg border text-[11.5px] font-medium capitalize transition-colors ${
                      instanceBackend === mode
                        ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                        : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                    }`}
                  >
                    {mode}
                  </button>
                )
              )}
            </div>
          </div>

          {/* 3. Mods Folder */}
          <div className="space-y-1.5">
            <label className="text-[12.5px] font-semibold text-[var(--text-heading)]">
              RimWorld Mods Folder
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
                Browse
              </button>
            </div>
          </div>

          {/* 4. Automation Toggles */}
          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between gap-3 cursor-pointer text-[12px] text-[var(--text-secondary)]">
              <span>Auto-download missing Workshop dependencies</span>
              <input
                type="checkbox"
                checked={autoDownloadDependencies}
                onChange={(e) => setAutoDownloadDependencies(e.target.checked)}
                className="accent-[var(--accent)] w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer text-[12px] text-[var(--text-secondary)]">
              <span>Auto-provision instances &amp; ModsConfig.xml after downloads</span>
              <input
                type="checkbox"
                checked={autoProvisionInstances}
                onChange={(e) => setAutoProvisionInstances(e.target.checked)}
                className="accent-[var(--accent)] w-4 h-4"
              />
            </label>
          </div>

          {/* 5. Language & Theme */}
          <div className="space-y-2">
            <div className="text-[12.5px] font-semibold text-[var(--text-heading)]">
              Language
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
              Theme
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTheme(t.id);
                    document.documentElement.setAttribute('data-theme', t.id);
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium transition-colors ${
                    theme === t.id
                      ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text-heading)]'
                      : 'bg-black/20 border-white/10 text-[var(--text-secondary)] hover:border-white/25'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/10 flex items-center justify-end gap-2 bg-black/20">
          <button
            type="button"
            disabled={saving}
            onClick={handleFinish}
            className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[12.5px] font-semibold text-[var(--accent-fg)] transition-colors"
          >
            {saving ? 'Saving...' : 'Finish Setup'}
          </button>
        </div>
      </div>
    </div>
  );
};
