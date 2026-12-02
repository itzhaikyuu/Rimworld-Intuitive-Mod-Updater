import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Loader2,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  SorterImportCandidate,
  SorterImportDetection,
} from '../types/electron';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';

/**
 * The one-time "bring your RimSort setup into RIMU?" question.
 *
 * Shown at most once per install, and only when RimSort actually has an
 * instance to offer. RimSort's own folders are read, never moved: RIMU gets a
 * standalone copy of each selected instance's mods, saves and config.
 */

interface SorterImportModalProps {
  isOpen: boolean;
  onDismiss: () => void;
  onImported: (summary: string) => void;
}

export const SorterImportModal: React.FC<SorterImportModalProps> = ({
  isOpen,
  onDismiss,
  onImported,
}) => {
  const { t } = useTranslation();
  const [detection, setDetection] = useState<SorterImportDetection | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importProgress, setImportProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);

  useEffect(() => {
    if (!importing) {
      setImportProgress(null);
      return;
    }
    return desktopApi.onSorterImportProgress(setImportProgress);
  }, [importing]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    desktopApi
      .detectSorterImport()
      .then((result) => {
        if (cancelled) return;
        setDetection(result);
        setSelected(new Set(result.candidates.map((c) => c.id)));
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const candidates: SorterImportCandidate[] = detection?.candidates ?? [];
  const alreadyImported = detection?.alreadyImported ?? 0;
  const oldInstances = detection?.oldInstances ?? [];
  const deletable = oldInstances.filter((item) => !item.inUseBy);

  const reloadDetection = async () => {
    const next = await desktopApi.detectSorterImport();
    setDetection(next);
    setSelected(new Set(next.candidates.map((c) => c.id)));
  };

  const runDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await desktopApi.deleteSorterInstances(
        deletable.map((item) => item.path)
      );
      if (result.failed.length > 0) {
        setDeleteError(
          result.failed.map((item) => `${item.path}\n${item.error}`).join('\n\n')
        );
      }
      if (result.deleted.length > 0) {
        setNotice(
          t('sorterImport.deletedNotice', {
            count: result.deleted.length,
          })
        );
      }
      setConfirmDelete(false);
      await reloadDetection();
    } catch (err) {
      setDeleteError((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runImport = async () => {
    setImporting(true);
    setError(null);
    try {
      const result = await desktopApi.importSorterSetup([...selected]);
      if (result.failed.length > 0) {
        setError(
          result.failed
            .map(
              (item) =>
                `${item.name}: ${item.error ?? t('sorterImport.importFailed', 'import failed')}`
            )
            .join('\n')
        );
      }
      await reloadDetection();
      if (result.imported.length > 0) {
        const modCount = result.imported.reduce((sum, i) => sum + i.mods, 0);
        onImported(
          t('sorterImport.importedNotice', {
            count: result.imported.length,
            mods: modCount,
          })
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      // Above Settings, which can open this modal and is mounted later in the
      // DOM; equal z-index would hide the import dialog behind it.
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sorter-import-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="min-w-0 border-b border-[var(--border-subtle)] px-5 py-3">
          <h2
            id="sorter-import-title"
            className="break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
          >
            {t('sorterImport.title', 'Bring your RimSort or RimPy setup into RIMU?')}
          </h2>
          <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-muted)]">
            {t(
              'sorterImport.subtitle',
              'RIMU copies each setup — mods, saves, scenarios and load order — into its own managed folder, so you can stop switching apps. Your RimSort and RimPy folders are only read here, never moved or changed.'
            )}
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-auto px-5 py-4">
          {loading && (
            <p className="flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t('sorterImport.loading', 'Looking for RimSort setups…')}
            </p>
          )}

          {!loading && candidates.length === 0 && (
            <p className="break-words text-[12px] text-[var(--text-secondary)]">
              {alreadyImported > 0
                ? t('sorterImport.nothingNew', { count: alreadyImported })
                : t(
                    'sorterImport.nothingFound',
                    'Nothing to import was found, so there is nothing to decide. RIMU will keep managing its own instances.'
                  )}
            </p>
          )}

          {candidates.map((candidate) => {
            const checked = selected.has(candidate.id);
            return (
              <button
                key={candidate.id}
                type="button"
                onClick={() => toggle(candidate.id)}
                aria-pressed={checked}
                className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                  checked
                    ? 'border-[var(--accent)] bg-[var(--bg-selected)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-inset)] hover:border-[var(--border-strong)]'
                }`}
              >
                {checked ? (
                  <CheckSquare
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                ) : (
                  <Square
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0">
                  <span className="block break-words text-[12.5px] font-medium text-[var(--text-primary)]">
                    {candidate.name}
                  </span>
                  <span className="block break-all font-mono text-[11px] text-[var(--text-muted)]">
                    {candidate.instanceRoot}
                  </span>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    {t('sorterImport.modCount', { count: candidate.modCount })}
                    {candidate.hasSaves
                      ? t('sorterImport.hasSaves', ' · saves')
                      : ''}
                    {candidate.hasScenarios
                      ? t('sorterImport.hasScenarios', ' · scenarios')
                      : ''}
                    {candidate.hasConfig
                      ? t('sorterImport.hasConfig', ' · config & load order')
                      : ''}
                  </span>
                </span>
              </button>
            );
          })}

          {oldInstances.length > 0 && (
            <div className="mt-3 space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2">
              <p className="break-words text-[11.5px] text-[var(--text-secondary)]">
                {t(
                  'sorterImport.oldFoldersNote',
                  'Importing copies what RIMU needs; the old sorter folders stay on your disk until you remove them here.'
                )}
              </p>
              <ul className="space-y-0.5">
                {oldInstances.map((item) => (
                  <li
                    key={item.path}
                    className="break-all font-mono text-[10.5px] text-[var(--text-muted)]"
                  >
                    {item.path}
                    {item.inUseBy
                      ? t('sorterImport.inUseBy', { name: item.inUseBy })
                      : ''}
                  </li>
                ))}
              </ul>
              {detection?.rimPyNote && detection.rimPyPresent && (
                <p className="break-words text-[11px] text-[var(--text-muted)]">
                  {detection.rimPyNote}
                </p>
              )}
              <button
                type="button"
                disabled={deletable.length === 0}
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDelete(true);
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--status-err)]/50 px-2.5 py-1 text-[11.5px] font-medium text-[var(--status-err)] hover:bg-[var(--status-err)]/10 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('sorterImport.deleteOld', 'Delete old RimSort instances…')}
              </button>
              {notice && (
                <p className="break-words text-[11px] text-[var(--text-secondary)]">
                  {notice}
                </p>
              )}
            </div>
          )}

          {error && (
            <p className="flex items-start gap-1.5 whitespace-pre-line break-words text-[11.5px] text-[var(--status-err)]">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={onDismiss}
            disabled={importing}
            className="text-[11.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline disabled:opacity-50"
          >
            {t('sorterImport.leaveIt', 'Leave it where it is')}
          </button>
          <button
            type="button"
            onClick={() => void runImport()}
            disabled={importing || selected.size === 0 || candidates.length === 0}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {importing && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            {importing
              ? importProgress
                ? `${importProgress.percent}%`
                : t('sorterImport.importing', 'Importing…')
              : selected.size > 0
                ? t('sorterImport.importN', { count: selected.size })
                : t('sorterImport.importSetups', 'Import setups')}
          </button>
        </div>

        {importing && (
          <div className="border-t border-[var(--border-subtle)] px-5 py-2.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-inset)]">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-200"
                style={{ width: `${Math.max(3, importProgress?.percent ?? 3)}%` }}
              />
            </div>
            <p className="mt-1.5 truncate text-[11px] text-[var(--text-muted)]">
              {importProgress?.label ??
                t('sorterImport.scanningSetup', 'Scanning the setup…')}
            </p>
          </div>
        )}
      </div>

      {confirmDelete && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="sorter-delete-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-[var(--status-err)]/50 bg-[var(--bg-surface)] shadow-2xl">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h3
                id="sorter-delete-title"
                className="break-words text-[14px] font-semibold text-[var(--text-heading)]"
              >
                {t('sorterImport.deleteTitle', 'Delete old RimSort instances?')}
              </h3>
              <p className="mt-1 break-words text-[11.5px] text-[var(--status-err)]">
                {t(
                  'sorterImport.deleteBody',
                  'This permanently deletes these folders from this computer, including their mods, saves and config. RIMU’s own copies are not touched, and this cannot be undone.'
                )}
              </p>
            </div>
            <div className="max-h-52 space-y-1 overflow-auto px-5 py-3">
              {deletable.map((item) => (
                <p
                  key={item.path}
                  className="break-all font-mono text-[10.5px] text-[var(--text-secondary)]"
                >
                  {item.path}
                </p>
              ))}
            </div>
            {deleteError && (
              <p className="whitespace-pre-line break-words px-5 pb-2 text-[11px] text-[var(--status-err)]">
                {deleteError}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
              <button
                type="button"
                autoFocus
                disabled={deleting}
                onClick={() => {
                  setConfirmDelete(false);
                  setDeleteError(null);
                }}
                className="rounded border border-[var(--border-strong)] px-3 py-1.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                {t('sorterImport.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void runDelete()}
                className="inline-flex items-center gap-1.5 rounded bg-[var(--status-err)] px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {deleting && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                {deleting
                  ? t('sorterImport.deleting', 'Deleting…')
                  : t('sorterImport.deletePermanently', 'Delete permanently')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
