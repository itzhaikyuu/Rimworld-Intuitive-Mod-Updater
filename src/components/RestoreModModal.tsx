import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, RotateCcw, X } from 'lucide-react';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';
import type { ModBackupRow } from '../types/electron';

/**
 * Undo for a mod update.
 *
 * RIMU copies a mod out of the way before replacing it, but a copy the app
 * cannot find again is not an undo, so this lists the copies for one mod and
 * puts one back. Restoring is itself backed up: the version being replaced
 * ends up in the same backup list.
 */

interface RestoreModModalProps {
  isOpen: boolean;
  /** Folder name inside the active Mods folder. */
  modFolder: string;
  modName: string;
  onClose: () => void;
  /** Called after a successful restore so the caller can rescan and toast. */
  onRestored: (message: string) => void;
}

function formatWhen(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export const RestoreModModal: React.FC<RestoreModModalProps> = ({
  isOpen,
  modFolder,
  modName,
  onClose,
  onRestored,
}) => {
  const { t } = useTranslation();
  const [backups, setBackups] = useState<ModBackupRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [confirmName, setConfirmName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await desktopApi.listModBackups();
      setBackups(all.filter((entry) => entry.modId === modFolder));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [modFolder]);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmName(null);
    setBusyName(null);
    void load();
  }, [isOpen, load]);

  if (!isOpen) return null;

  const restore = async (name: string) => {
    setBusyName(name);
    setError(null);
    try {
      await desktopApi.restoreModBackup(name);
      onRestored(
        t('restoreMod.restored', {
          name: modName,
        })
      );
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyName(null);
      setConfirmName(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-mod-title"
    >
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="restore-mod-title"
              className="truncate text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('restoreMod.title', 'Restore a previous version')}
            </h2>
            <p className="truncate text-[11.5px] text-[var(--text-muted)]" title={modFolder}>
              {modName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.close', 'Close')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
          {error && (
            <p className="mb-2 flex items-start gap-1.5 text-[12px] text-[var(--status-err)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-[12.5px] text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t('restoreMod.loading', 'Looking for backups…')}
            </div>
          ) : backups.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--text-muted)]">
              {t(
                'restoreMod.none',
                'No backup of this mod yet. RIMU only keeps one when an update replaces the folder, and only while backups are enabled in Settings.'
              )}
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] rounded border border-[var(--border-subtle)]">
              {backups.map((entry) => (
                <li
                  key={entry.name}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-[var(--text-heading)]">
                      {formatWhen(entry.takenAt)}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                      {entry.name}
                    </p>
                  </div>
                  {confirmName === entry.name ? (
                    <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-warn)]/60 bg-[var(--status-warn)]/10 px-2 py-1 text-[11.5px] text-[var(--text-secondary)]">
                      {t('restoreMod.confirm', 'Replace the installed copy?')}
                      <button
                        type="button"
                        onClick={() => void restore(entry.name)}
                        disabled={busyName !== null}
                        className="rounded bg-[var(--status-warn)] px-2 py-0.5 text-[11px] font-semibold text-black hover:opacity-90 disabled:opacity-50"
                      >
                        {t('restoreMod.confirmYes', 'Restore')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmName(null)}
                        className="rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:underline"
                      >
                        {t('troubleshooting.cancel', 'Cancel')}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmName(entry.name)}
                      disabled={busyName !== null}
                      className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                    >
                      {busyName === entry.name ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {t('restoreMod.restore', 'Restore')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              'restoreMod.footer',
              'The version being replaced is backed up first, so a restore can be undone too.'
            )}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {t('settings.close', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
};
