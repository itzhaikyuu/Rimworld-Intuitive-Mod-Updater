import React, { useEffect, useState } from 'react';
import { ArrowUp, Check, Folder, Info, X } from 'lucide-react';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';

interface DirectoryEntry {
  name: string;
  path: string;
}

interface BrowseResponse {
  currentDir: string;
  parentDir: string | null;
  hasRimWorldExe: boolean;
  directories: DirectoryEntry[];
  quickPaths: { label: string; path: string }[];
}

interface DirectoryPickerModalProps {
  isOpen: boolean;
  initialPath: string;
  onClose: () => void;
  onSelectPath: (selectedPath: string) => Promise<void>;
}

export const DirectoryPickerModal: React.FC<DirectoryPickerModalProps> = ({
  isOpen,
  initialPath,
  onClose,
  onSelectPath,
}) => {
  const { t } = useTranslation();
  const [pathInput, setPathInput] = useState(initialPath);
  const [listing, setListing] = useState<BrowseResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadDir = async (dir: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await desktopApi.browseFs(dir);
      setListing(data);
      setPathInput(data.currentDir);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setPathInput(initialPath);
      loadDir(initialPath);
    }
  }, [isOpen, initialPath]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await onSelectPath(pathInput);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('directoryPicker.ariaLabel', 'Select RimWorld Mods Directory')}
    >
      <div className="w-full max-w-2xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-topbar)]">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-[var(--text-heading)]">
              {t('directoryPicker.title', 'Select RimWorld or Mods Folder')}
            </h3>
            <p className="text-[12px] text-[var(--text-muted)]">
              {t(
                'directoryPicker.subtitle',
                'Selecting a folder containing the RimWorld executable automatically resolves to its Mods subdirectory.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('directoryPicker.close', 'Close directory picker')}
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Manual Path Bar */}
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!listing?.parentDir || loading}
              onClick={() => listing?.parentDir && loadDir(listing.parentDir)}
              title={t('directoryPicker.upOneLevel', 'Up one level')}
              className="p-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] disabled:opacity-40"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  loadDir(pathInput);
                }
              }}
              placeholder={t('directoryPicker.pathPlaceholder', 'Enter folder path...')}
              className="flex-1 min-w-0 px-3 py-1.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12.5px] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => loadDir(pathInput)}
              className="px-3 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)]"
            >
              {t('directoryPicker.browse', 'Browse')}
            </button>
          </div>

          {listing?.quickPaths && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] text-[var(--text-muted)] mr-1">
                {t('directoryPicker.quickLocations', 'Quick locations:')}
              </span>
              {listing.quickPaths.map((q) => (
                <button
                  key={q.path}
                  type="button"
                  onClick={() => loadDir(q.path)}
                  className="px-2 py-0.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[11.5px] text-[var(--text-secondary)]"
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}

          {listing?.hasRimWorldExe && (
            <div className="flex items-center gap-2 px-3 py-2 rounded bg-[var(--bg-selected)] border border-[var(--accent)]/40 text-[12px] text-[var(--text-primary)]">
              <Info className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span>
                <strong className="font-semibold">RimWorld.exe</strong> or{' '}
                <strong className="font-semibold">RimWorldWin64.exe</strong>{' '}
                {t(
                  'directoryPicker.exeDetected',
                  'detected here. Selecting this folder will resolve to'
                )}{' '}
                <code className="font-mono text-[11.5px]">
                  {listing.currentDir}/Mods
                </code>
                .
              </span>
            </div>
          )}

          {error && (
            <div className="text-[12px] text-[var(--status-err)]">{error}</div>
          )}
        </div>

        {/* Directory List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] min-h-[220px]">
          {loading ? (
            <div className="p-8 text-center text-[13px] text-[var(--text-muted)]">
              {t('directoryPicker.scanning', 'Scanning directory...')}
            </div>
          ) : !listing || listing.directories.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[var(--text-muted)]">
              {t(
                'directoryPicker.empty',
                'No subdirectories found in this folder.'
              )}
            </div>
          ) : (
            listing.directories.map((dir) => (
              <button
                key={dir.path}
                type="button"
                onClick={() => loadDir(dir.path)}
                className="w-full px-5 py-2.5 flex items-center gap-3 text-left hover:bg-[var(--bg-surface-hover)] transition-colors"
              >
                <Folder
                  className="w-4 h-4 text-[var(--accent)] shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 truncate text-[13px] font-medium text-[var(--text-primary)]">
                  {dir.name}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-topbar)] flex items-center justify-between gap-3">
          <span className="font-mono text-[11.5px] text-[var(--text-muted)] truncate">
            {t('directoryPicker.target', { path: pathInput })}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[12.5px] font-medium text-[var(--text-primary)]"
            >
              {t('directoryPicker.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={submitting || !pathInput.trim()}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[12.5px] font-semibold text-[var(--accent-fg)]"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              {t('directoryPicker.selectFolder', 'Select Folder')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
