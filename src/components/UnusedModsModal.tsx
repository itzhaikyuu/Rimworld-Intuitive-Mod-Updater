import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { desktopApi } from '../utils/desktopApi';
import type { UnusedModsScan } from '../types/electron';
import { useTranslation } from '../i18n';

/**
 * Reclaims <game>/Mods space without deleting anything: the mods listed here are
 * not in any instance, so they are only taking up room. They are moved into
 * RIMU's removed-mods folder, which the dialog reports so they can be restored.
 */

interface UnusedModsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRemoved: (summary: string) => void;
}

export const UnusedModsModal: React.FC<UnusedModsModalProps> = ({
  isOpen,
  onClose,
  onRemoved,
}) => {
  const { t } = useTranslation();
  const [scan, setScan] = useState<UnusedModsScan | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    trashFolder: string;
    moved: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setResult(null);
    desktopApi
      .listUnusedGameMods()
      .then((value) => {
        if (cancelled) return;
        setScan(value);
        setSelected(new Set(value.mods.map((mod) => mod.path)));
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

  const toggle = (path: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const run = async () => {
    setRemoving(true);
    setError(null);
    try {
      const outcome = await desktopApi.removeUnusedGameMods([...selected]);
      if (outcome.failed.length > 0) {
        setError(outcome.failed.map((f) => `${f.path}: ${f.error}`).join('\n'));
      }
      setResult({ trashFolder: outcome.trashFolder, moved: outcome.moved.length });
      onRemoved(
        outcome.moved.length > 0
          ? t('unusedMods.removedSummary', { count: outcome.moved.length })
          : t('unusedMods.nothingMoved', 'Nothing was moved.')
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unused-mods-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div>
            <h3
              id="unused-mods-title"
              className="text-[14px] font-semibold text-[var(--text-heading)]"
            >
              {t('unusedMods.title', 'Mods no instance uses')}
            </h3>
            <p className="mt-1 break-words text-[11.5px] text-[var(--text-muted)]">
              {t(
                'unusedMods.subtitle',
                "These sit in the game's Mods folder but no instance loads them. They are moved to RIMU's removed-mods folder, not deleted."
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={removing}
            aria-label={t('settings.close', 'Close')}
            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto px-5 py-3">
          {loading ? (
            <p className="flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {t('unusedMods.scanning', 'Scanning the game Mods folder…')}
            </p>
          ) : !scan ? (
            <p className="text-[12px] text-[var(--text-muted)]">
              {t('unusedMods.nothingToShow', 'Nothing to show.')}
            </p>
          ) : scan.mods.length === 0 ? (
            <p className="text-[12px] text-[var(--text-secondary)]">
              {t('unusedMods.nothingToRemove', {
                folder: scan.gameModsFolder,
              })}
            </p>
          ) : (
            <>
              <p className="mb-1.5 break-all font-mono text-[10.5px] text-[var(--text-muted)]">
                {t('unusedMods.folderSummary', {
                  folder: scan.gameModsFolder,
                  count: scan.keptCount,
                })}
              </p>
              <ul className="space-y-1">
                {scan.mods.map((mod) => {
                  const checked = selected.has(mod.path);
                  return (
                    <li key={mod.path}>
                      <label className="flex cursor-pointer items-start gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] hover:border-[var(--border-strong)]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(mod.path)}
                          className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent)]"
                        />
                        <span className="min-w-0">
                          <span className="block truncate">{mod.name}</span>
                          <span className="block truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                            {mod.packageId} · {mod.folder}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {result && (
          <p className="break-all px-5 pb-2 font-mono text-[10.5px] text-[var(--text-muted)]">
            {t('unusedMods.movedTo', {
              count: result.moved,
              folder: result.trashFolder,
            })}
          </p>
        )}
        {error && (
          <p className="flex items-start gap-1.5 whitespace-pre-line break-words px-5 pb-2 text-[11px] text-[var(--status-err)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={removing}
            className="text-[11.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline disabled:opacity-50"
          >
            {t('settings.close', 'Close')}
          </button>
          <button
            type="button"
            onClick={() => void run()}
            disabled={removing || selected.size === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--status-err)]/50 px-3 py-1.5 text-[12.5px] font-semibold text-[var(--status-err)] hover:bg-[var(--status-err)]/10 disabled:opacity-50"
          >
            {removing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t('unusedMods.move', { count: selected.size })}
          </button>
        </div>
      </div>
    </div>
  );
};
