import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckSquare, Loader2, Search, Square, X } from 'lucide-react';
import type { GameInstance } from '../types/mods';
import type {
  CopyableInstanceMod,
  CopyInstanceModsResult,
  InstanceTransferProgress,
} from '../types/electron';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';

/**
 * Copies selected mods from another instance (or the game's own Mods folder)
 * into one instance. Additive only: mods already in the target are skipped, and
 * nothing in either instance is deleted or overwritten.
 */

interface CopyModsModalProps {
  isOpen: boolean;
  target: GameInstance | null;
  instances: GameInstance[];
  onClose: () => void;
  onCopied: (result: CopyInstanceModsResult, target: GameInstance) => void;
}

export const CopyModsModal: React.FC<CopyModsModalProps> = ({
  isOpen,
  target,
  instances,
  onClose,
  onCopied,
}) => {
  const { t } = useTranslation();
  const [sourceId, setSourceId] = useState<string>('');
  const [mods, setMods] = useState<CopyableInstanceMod[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [copying, setCopying] = useState(false);
  const [enableInConfig, setEnableInConfig] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CopyInstanceModsResult | null>(null);
  const [progress, setProgress] = useState<InstanceTransferProgress | null>(null);

  const sources = instances.filter((inst) => inst.id !== target?.id);

  const load = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      setResult(null);
      setSelected(new Set());
      try {
        const res = await desktopApi.listInstanceMods(id || undefined);
        setMods(res.mods);
        if (!res.ok) {
          setError(res.error || t('copyMods.readError', 'Could not read that mods folder.'));
        }
      } catch (err) {
        setMods([]);
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    if (!isOpen) return;
    // Default to the game's own Mods folder: it is never the target instance.
    setSourceId('');
    setQuery('');
    setResult(null);
    setEnableInConfig(true);
    setProgress(null);
    void load('');
  }, [isOpen, load]);

  // Byte-level progress for the copy, reported by the main process.
  useEffect(() => {
    if (!isOpen || !target) return;
    const key = `copy:${target.id}`;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void desktopApi
      .onInstanceTransferProgress((event) => {
        if (event.key !== key) return;
        setProgress(event.phase === 'done' ? null : event);
      })
      .then((off) => {
        if (cancelled) off();
        else dispose = off;
      });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [isOpen, target?.id]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return mods;
    return mods.filter(
      (mod) =>
        mod.name.toLowerCase().includes(needle) ||
        mod.folder.toLowerCase().includes(needle) ||
        mod.packageId.toLowerCase().includes(needle)
    );
  }, [mods, query]);

  // Every hook above this point: returning early any sooner would change the
  // hook order between the closed and open states (React error #310).
  if (!isOpen || !target) return null;

  const toggle = (folder: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  };

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((mod) => selected.has(mod.folder));

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const mod of filtered) next.delete(mod.folder);
      } else {
        for (const mod of filtered) next.add(mod.folder);
      }
      return next;
    });
  };

  const handleCopy = async () => {
    if (copying || selected.size === 0) return;
    setCopying(true);
    setError(null);
    setResult(null);
    setProgress(null);
    try {
      const res = await desktopApi.copyModsToInstance({
        targetInstanceId: target.id,
        sourceInstanceId: sourceId || undefined,
        folders: [...selected],
        enableInConfig,
      });
      setResult(res);
      if (res.error) setError(res.error);
      if (res.copied.length > 0) onCopied(res, target);
      setSelected(new Set());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCopying(false);
      setProgress(null);
    }
  };

  const copyLabel = copying
    ? progress && progress.percent >= 0
      ? t('copyMods.copying', { percent: progress.percent })
      : t('copyMods.copyingPending', 'Copying…')
    : selected.size === 0
      ? t('copyMods.copy', 'Copy mods')
      : selected.size === 1
        ? t('copyMods.copyOne', { count: selected.size })
        : t('copyMods.copyMany', { count: selected.size });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="copy-mods-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="copy-mods-title"
              className="break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('copyMods.title', { name: target.name })}
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {t(
                'copyMods.subtitle',
                'Mods already in the instance are skipped. Nothing is deleted or overwritten.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('copyMods.closeAria', 'Close copy mods')}
            className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
          <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
            {t('copyMods.copyFrom', 'Copy from')}
            <select
              value={sourceId}
              onChange={(e) => {
                setSourceId(e.target.value);
                void load(e.target.value);
              }}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-1 text-[12px] text-[var(--text-primary)]"
            >
              <option value="">
                {t('copyMods.rimWorldModsFolder', 'RimWorld Mods folder')}
              </option>
              {sources.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          </label>

          <div className="relative min-w-[160px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('copyMods.filterPlaceholder', 'Filter mods…')}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] py-1 pl-8 pr-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={toggleAllVisible}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-1 text-[11.5px] text-[var(--text-primary)] disabled:opacity-50"
          >
            {allVisibleSelected ? (
              <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {allVisibleSelected
              ? t('copyMods.clearShown', 'Clear shown')
              : t('copyMods.selectShown', 'Select shown')}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-[var(--bg-inset)] px-3 py-2">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t('copyMods.readingMods', 'Reading mods…')}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
              {mods.length === 0
                ? t('copyMods.noModsFound', 'No mods found in that mods folder.')
                : t('copyMods.noModsMatch', 'No mods match the filter.')}
            </div>
          ) : (
            <ul className="space-y-0.5">
              {filtered.map((mod) => {
                const checked = selected.has(mod.folder);
                return (
                  <li key={mod.folder}>
                    <button
                      type="button"
                      onClick={() => toggle(mod.folder)}
                      aria-pressed={checked}
                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left transition-colors ${
                        checked
                          ? 'bg-[var(--bg-surface-elevated)]'
                          : 'hover:bg-[var(--bg-surface-elevated)]'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare
                          className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Square
                          className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--text-primary)]">
                        {mod.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-muted)]">
                        {mod.packageId || mod.folder}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-2 border-t border-[var(--border-subtle)] px-5 py-3">
          {copying && progress && (
            <div>
              <div className="h-1 overflow-hidden rounded bg-[var(--bg-inset)]">
                <div
                  className={`h-full bg-[var(--accent)] transition-[width] duration-200 ${
                    progress.percent < 0 ? 'w-1/3 animate-pulse' : ''
                  }`}
                  style={
                    progress.percent >= 0
                      ? { width: `${progress.percent}%` }
                      : undefined
                  }
                />
              </div>
              <p className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>{progress.detail}</span>
                <span>
                  {progress.percent >= 0
                    ? `${progress.percent}%`
                    : t('copyMods.working', 'Working…')}
                </span>
              </p>
            </div>
          )}
          {error && (
            <p className="flex items-start gap-1.5 text-[12px] text-[var(--status-err)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          {result && !error && (
            <div className="space-y-1 break-words text-[12px] text-[var(--text-secondary)]">
              <p>
                {[
                  t('copyMods.copied', { count: result.copied.length }),
                  result.activated.length > 0
                    ? t('copyMods.enabledInConfig', {
                        count: result.activated.length,
                      })
                    : '',
                  result.skipped.length > 0
                    ? t('copyMods.skippedInstalled', {
                        count: result.skipped.length,
                      })
                    : '',
                  result.failed.length > 0
                    ? t('copyMods.copyFailed', { count: result.failed.length })
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                .
              </p>
              {result.failed.map((item) => (
                <p key={item.folder} className="break-words text-[11.5px] text-[var(--status-err)]">
                  {item.folder}: {item.error}
                </p>
              ))}
              {result.activationError && (
                <p className="text-[11.5px] text-[var(--status-warn)]">
                  {result.activationError}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {t('copyMods.selectedOf', {
                selected: selected.size,
                total: mods.length,
              })}
            </span>
            <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={enableInConfig}
                onChange={(e) => setEnableInConfig(e.target.checked)}
              />
              {t('copyMods.enableInInstance', 'Enable copied mods in this instance')}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                {result ? t('copyMods.done', 'Done') : t('copyMods.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={copying || selected.size === 0}
                className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {copying && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                {copyLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
