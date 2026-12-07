import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Copy,
  FileSearch,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';
import type {
  SaveComparisonResult,
  SaveFileRow,
} from '../types/electron';

/**
 * Which mods a colony was played with, and how that list differs from the one
 * that is active now.
 *
 * RimWorld writes the mod list into every save, so this is the only reliable
 * answer to "what did this colony run with?" once the load order has changed.
 * Nothing is written until the user presses the apply button.
 */

interface SaveCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called after the active list was rewritten, so the caller can rescan. */
  onApplied: (message: string) => void;
  /** Instance whose Mods folder and load order the saves are compared to. */
  instanceLabel?: string;
  /** packageId (lowercase) -> display name, so differences read as mod names. */
  modNames?: Record<string, string>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const IdList: React.FC<{
  title: string;
  hint: string;
  ids: string[];
  tone: 'error' | 'warn' | 'muted' | 'info';
  modNames: Record<string, string>;
}> = ({ title, hint, ids, tone, modNames }) => {
  const { t } = useTranslation();
  const toneClass =
    tone === 'error'
      ? 'text-[var(--status-err)]'
      : tone === 'warn'
        ? 'text-[var(--status-warn)]'
        : tone === 'info'
          ? 'text-[var(--accent)]'
          : 'text-[var(--text-muted)]';
  return (
    <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
      <p className={`text-[12px] font-semibold ${toneClass}`}>
        {title} <span className="tabular-nums">({ids.length})</span>
      </p>
      <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-muted)]">{hint}</p>
      {ids.length === 0 ? (
        <p className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
          {t('saveCompare.none', 'None')}
        </p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1">
          {ids.map((id) => (
            <li
              key={id}
              title={id}
              className="rounded bg-[var(--bg-inset)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)]"
            >
              {modNames[id] ?? id}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const SaveCompareModal: React.FC<SaveCompareModalProps> = ({
  isOpen,
  onClose,
  onApplied,
  instanceLabel,
  modNames = {},
}) => {
  const { t } = useTranslation();
  const [savesDir, setSavesDir] = useState('');
  const [saves, setSaves] = useState<SaveFileRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [result, setResult] = useState<SaveComparisonResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [confirmApply, setConfirmApply] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSaves = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const listing = await desktopApi.listSaves();
      setSavesDir(listing.savesDir);
      setSaves(listing.saves);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSelected(null);
    setResult(null);
    setConfirmApply(false);
    void loadSaves();
  }, [isOpen, loadSaves]);

  const compare = useCallback(
    async (name: string) => {
      setSelected(name);
      setResult(null);
      setConfirmApply(false);
      setComparing(true);
      setError(null);
      try {
        setResult(await desktopApi.compareSave(name));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setComparing(false);
      }
    },
    []
  );

  // First save that actually has a mod list, so the modal is useful on open.
  useEffect(() => {
    if (!isOpen || selected || saves.length === 0) return;
    void compare(saves[0].name);
  }, [isOpen, selected, saves, compare]);

  const problemCount = useMemo(() => {
    if (!result) return 0;
    const c = result.comparison;
    return c.missing.length + c.inactive.length;
  }, [result]);

  if (!isOpen) return null;

  const apply = async () => {
    if (!result) return;
    setApplying(true);
    setError(null);
    try {
      const response = await desktopApi.applySaveModList(result.save.packageIds);
      const skipped = response.skipped.length;
      onApplied(
        skipped > 0
          ? t('saveCompare.appliedWithSkips', {
              applied: response.applied.length,
              skipped,
            })
          : t('saveCompare.applied', {
              count: response.applied.length,
            })
      );
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setApplying(false);
      setConfirmApply(false);
    }
  };

  const copyList = async () => {
    if (!result) return;
    await window.electronAPI?.copyText?.(result.save.packageIds.join('\n'));
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-compare-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="save-compare-title"
              className="text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('saveCompare.title', 'Compare with a save')}
            </h2>
            <p className="truncate font-mono text-[11px] text-[var(--text-muted)]" title={savesDir}>
              {instanceLabel
                ? t('saveCompare.comparingAgainst', { name: instanceLabel })
                : savesDir || t('saveCompare.locating', 'Locating the Saves folder…')}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadSaves()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t('updater.refresh', 'Refresh')}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('settings.close', 'Close')}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="w-64 shrink-0 overflow-auto border-r border-[var(--border-subtle)]">
            {saves.length === 0 && !loading ? (
              <p className="p-3 text-[12px] leading-snug text-[var(--text-muted)]">
                {t(
                  'saveCompare.noSaves',
                  'No saves in this instance yet. In Instances, each setup keeps its own Saves folder.'
                )}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {saves.map((save) => (
                  <li key={save.name}>
                    <button
                      type="button"
                      onClick={() => void compare(save.name)}
                      className={`w-full px-3 py-2 text-left transition-colors ${
                        selected === save.name
                          ? 'bg-[var(--bg-surface-hover)]'
                          : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <span className="block truncate text-[12.5px] text-[var(--text-heading)]">
                        {save.name.replace(/\.rws$/i, '')}
                      </span>
                      <span className="block text-[11px] text-[var(--text-muted)] tabular-nums">
                        {new Date(save.modifiedAt).toLocaleDateString()} ·{' '}
                        {formatBytes(save.sizeBytes)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="min-w-0 flex-1 overflow-auto p-4">
            {error && (
              <p className="mb-3 flex items-start gap-1.5 text-[12px] text-[var(--status-err)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}
            {comparing ? (
              <div className="flex items-center gap-2 py-10 text-[12.5px] text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {t('saveCompare.reading', 'Reading the save’s mod list…')}
              </div>
            ) : !result ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-[12.5px] text-[var(--text-muted)]">
                <FileSearch className="h-5 w-5" aria-hidden="true" />
                {t('saveCompare.pick', 'Pick a save to see the mods it was played with.')}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2">
                  <p className="text-[13px] font-semibold text-[var(--text-heading)]">
                    {result.save.colonyName || selected?.replace(/\.rws$/i, '')}
                  </p>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    {t('saveCompare.summary', {
                      count: result.save.packageIds.length,
                      version: result.save.gameVersion || '?',
                    })}
                    {problemCount === 0
                      ? t('saveCompare.matches', ' · this save’s list is fully available')
                      : t('saveCompare.needsAttention', {
                          count: problemCount,
                        })}
                  </p>
                  <p className="mt-0.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                    {t('saveCompare.counts', {
                      save: result.save.packageIds.length,
                      active:
                        result.save.packageIds.length -
                        result.comparison.missing.length -
                        result.comparison.inactive.length +
                        result.comparison.extraActive.length,
                    })}
                  </p>
                </div>

                <IdList
                  modNames={modNames}
                  title={t('saveCompare.missingTitle', 'Installed nowhere')}
                  hint={t(
                    'saveCompare.missingHint',
                    'The colony used these, and they are not in this Mods folder. Subscribe them before loading the save.'
                  )}
                  ids={result.comparison.missing}
                  tone="error"
                />
                <IdList
                  modNames={modNames}
                  title={t('saveCompare.inactiveTitle', 'Installed but switched off')}
                  hint={t(
                    'saveCompare.inactiveHint',
                    'These will load with the colony once the list below is applied.'
                  )}
                  ids={result.comparison.inactive}
                  tone="warn"
                />
                <IdList
                  modNames={modNames}
                  title={t('saveCompare.extraTitle', 'On now, unused by this save')}
                  hint={t(
                    'saveCompare.extraHint',
                    'Safe to leave on, but the colony never ran with them.'
                  )}
                  ids={result.comparison.extraActive}
                  tone="muted"
                />
                <IdList
                  modNames={modNames}
                  title={t('saveCompare.orderTitle', 'In a different order')}
                  hint={t(
                    'saveCompare.orderHint',
                    'Order changes can alter which patch wins, so apply the list if the colony behaved differently.'
                  )}
                  ids={result.comparison.orderChanged}
                  tone="info"
                />

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {confirmApply ? (
                    <>
                      <span className="text-[11.5px] text-[var(--text-secondary)]">
                        {t(
                          'saveCompare.confirmApply',
                          'Replace the active load order with this save’s list?'
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => void apply()}
                        disabled={applying}
                        className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
                      >
                        {applying ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : null}
                        {t('saveCompare.apply', 'Use this list')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmApply(false)}
                        className="rounded px-2 py-1 text-[11.5px] text-[var(--text-primary)] hover:underline"
                      >
                        {t('troubleshooting.cancel', 'Cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmApply(true)}
                      className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('saveCompare.apply', 'Use this list')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void copyList()}
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('saveCompare.copy', 'Copy list')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              'saveCompare.readOnlyNote',
              'Read-only until you apply a list. Only mods installed in this instance are written.'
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
