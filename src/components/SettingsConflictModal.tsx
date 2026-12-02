import React, { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { SettingsConflictInfo } from '../types/electron';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';

/**
 * Two settings folders from different RIMU versions, each with its own
 * `config.json`. The user picks which one survives; the other folder is removed
 * so the app never keeps two copies of the same settings.
 */

interface SettingsConflictModalProps {
  info: SettingsConflictInfo | null;
  onDismiss: () => void;
  onResolved: (kept: 'older' | 'current') => void;
}

export const SettingsConflictModal: React.FC<SettingsConflictModalProps> = ({
  info,
  onDismiss,
  onResolved,
}) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'source' | 'target' | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!info?.active) return null;

  const choose = async (choice: 'source' | 'target') => {
    setBusy(choice);
    setError(null);
    try {
      const result = await desktopApi.resolveSettingsConflict(choice);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.restarting) {
        setRestarting(true);
        return;
      }
      onResolved(result.kept);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-conflict-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="min-w-0 border-b border-[var(--border-subtle)] px-5 py-3">
          <h2
            id="settings-conflict-title"
            className="break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
          >
            {t('settingsConflict.title', 'Two settings folders found')}
          </h2>
          <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-muted)]">
            {t(
              'settingsConflict.subtitle',
              'An older RIMU install left its settings behind, and the current install already has its own. Pick the one you want to keep.'
            )}
          </p>
        </div>

        <div className="space-y-3 px-5 py-4 text-[12px] text-[var(--text-secondary)]">
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              {t('settingsConflict.olderSettings', 'Older settings')}
            </p>
            <p className="break-all font-mono text-[11.5px] text-[var(--text-primary)]">
              {info.from}
            </p>
          </div>
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              {t('settingsConflict.currentSettings', 'Current settings')}
            </p>
            <p className="break-all font-mono text-[11.5px] text-[var(--text-primary)]">
              {info.to}
            </p>
          </div>

          <p className="break-words">
            {t(
              'settingsConflict.onlyOneKept',
              'Only one folder is kept. The other is deleted, so RIMU never leaves two copies of your settings on the drive.'
            )}
          </p>

          {error && (
            <p className="flex items-start gap-1.5 break-words text-[11.5px] text-[var(--status-err)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          {restarting && (
            <p className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t(
                'settingsConflict.restartingOlder',
                'Restarting with your older settings…'
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={onDismiss}
            disabled={busy !== null || restarting}
            className="text-[11.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline disabled:opacity-50"
          >
            {t('settingsConflict.askNextTime', 'Ask me next time')}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void choose('target')}
              disabled={busy !== null || restarting}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
            >
              {busy === 'target' && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              {t('settingsConflict.keepCurrent', 'Keep current settings')}
            </button>
            <button
              type="button"
              onClick={() => void choose('source')}
              disabled={busy !== null || restarting}
              className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {busy === 'source' && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              {t('settingsConflict.useOlder', 'Use older settings')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
