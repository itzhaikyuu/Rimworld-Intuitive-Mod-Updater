import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import type { ReplacementSuggestionRow } from '../types/electron';

/**
 * Installed mods that the community "Use This Instead" list marks as replaced.
 *
 * Read-only: a row explains which mod is old, what the list suggests instead,
 * and which game versions the replacement supports. The user can open the
 * replacement's Workshop page or download it; RIMU never switches mods for
 * them, because a continued mod can have a different packageId and swapping it
 * out automatically would change the load order and saved settings.
 */

interface ReplacementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Opens the replacement's Workshop page inside RIMU. */
  onOpenWorkshop?: (workshopId: string) => void;
  /** Starts downloading the replacement right away. */
  onDownload?: (workshopId: string) => void;
}

export const ReplacementsModal: React.FC<ReplacementsModalProps> = ({
  isOpen,
  onClose,
  onOpenWorkshop,
  onDownload,
}) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ReplacementSuggestionRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await desktopApi.findReplacements();
      if (!Array.isArray(result)) {
        setError(t('replacements.failed', 'Could not check the replacement list.'));
        return;
      }
      setRows(result);
    } catch (err) {
      setError(
        (err as Error).message ||
          t('replacements.failed', 'Could not check the replacement list.')
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!isOpen) return;
    setRows(null);
    setNotice(null);
    void load();
  }, [isOpen, load]);

  if (!isOpen) return null;

  const copy = async () => {
    const text = (rows ?? [])
      .map(
        (row) =>
          `${row.installedName} → ${row.replacementName}` +
          (row.replacementAuthor ? ` (${row.replacementAuthor})` : '') +
          (row.alreadyInstalled ? ' [already installed]' : '')
      )
      .join('\n');
    await window.electronAPI?.copyText?.(text);
    setNotice(t('replacements.copied', 'Copied to the clipboard.'));
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="replacements-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div>
            <h2
              id="replacements-title"
              className="text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('replacements.title', 'Newer replacements')}
            </h2>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-muted)]">
              {t(
                'replacements.subtitle',
                'Installed mods that the community replacement list marks as replaced. Nothing changes unless you download a replacement yourself.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('replacements.closeAria', 'Close replacements')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && !rows && (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-[12px] text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              {t('replacements.checking', 'Checking installed mods…')}
            </div>
          )}

          {error && (
            <p className="px-5 py-4 text-[12px] text-[var(--status-err)]">{error}</p>
          )}

          {rows && rows.length === 0 && !error && (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
              <CheckCircle2
                className="h-7 w-7 text-[var(--status-ok)]"
                aria-hidden="true"
              />
              <p className="text-[13px] font-medium text-[var(--text-heading)]">
                {t('replacements.noneTitle', 'No replacements found')}
              </p>
              <p className="max-w-md text-[12px] text-[var(--text-muted)]">
                {t(
                  'replacements.noneBody',
                  'None of your installed mods have a newer replacement on the community list for this game version.'
                )}
              </p>
            </div>
          )}

          {rows && rows.length > 0 && (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {rows.map((row) => (
                <li
                  key={`${row.installedFolder}-${row.replacementWorkshopId}-${row.replacementPackageId}`}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <span>{t('replacements.installedLabel', 'Installed')}</span>
                      {!row.enabled && (
                        <span className="normal-case font-medium">
                          · {t('replacements.switchedOff', 'Switched off')}
                        </span>
                      )}
                    </div>
                    <div
                      className="truncate text-[13px] font-semibold text-[var(--text-heading)]"
                      title={row.installedName}
                    >
                      {row.installedName}
                    </div>
                    <div
                      className="truncate font-mono text-[11px] text-[var(--text-muted)]"
                      title={row.installedPackageId}
                    >
                      {row.installedPackageId || row.installedFolder}
                    </div>
                  </div>

                  <ArrowRight
                    className="hidden h-4 w-4 shrink-0 text-[var(--text-muted)] sm:block"
                    aria-hidden="true"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                      <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                      {t('replacements.replacementLabel', 'Suggested replacement')}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="truncate text-[13px] font-semibold text-[var(--text-heading)]"
                        title={row.replacementName}
                      >
                        {row.replacementName}
                      </span>
                      {row.alreadyInstalled && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--status-ok)]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--status-ok)]">
                          {t('replacements.alreadyInstalled', 'Already installed')}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                      {row.replacementAuthor && (
                        <span>
                          {t('replacements.byAuthor', {
                            author: row.replacementAuthor,
                          })}
                        </span>
                      )}
                      {row.replacementVersions.length > 0 && (
                        <span>
                          {t('replacements.builtFor', {
                            versions: row.replacementVersions.join(', '),
                          })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {row.replacementWorkshopId && onOpenWorkshop && (
                      <button
                        type="button"
                        onClick={() => onOpenWorkshop(row.replacementWorkshopId)}
                        title={t(
                          'replacements.viewPageTitle',
                          'Open the replacement’s Steam Workshop page inside RIMU'
                        )}
                        className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                      >
                        <Compass className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                        {t('replacements.viewPage', 'View page')}
                      </button>
                    )}
                    {row.replacementWorkshopId &&
                      !row.alreadyInstalled &&
                      onDownload && (
                        <button
                          type="button"
                          onClick={() => {
                            onDownload(row.replacementWorkshopId);
                            setNotice(
                              t(
                                'replacements.downloadStarted',
                                'Download started. The mod will show as installed when it arrives in your Mods folder.'
                              )
                            );
                          }}
                          title={t(
                            'replacements.downloadTitle',
                            'Download this replacement now. Your old mod stays installed until you remove it.'
                          )}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('replacements.download', 'Download')}
                        </button>
                      )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {notice && (
            <p className="border-t border-[var(--border-subtle)] px-5 py-2 text-[11.5px] font-medium text-[var(--status-ok)]">
              {notice}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              void load();
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('replacements.refresh', 'Check again')}
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            disabled={!rows || rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {t('replacements.copy', 'Copy list')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {t('settings.close', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReplacementsModal;
