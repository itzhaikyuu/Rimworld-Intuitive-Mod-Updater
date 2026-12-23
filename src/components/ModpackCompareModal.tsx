import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, FilePlus2, Save, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import type { ModpackSummary } from '../types/electron';
import { compareModpacks, mergeModpacks } from '../utils/modpackCompare';

/**
 * Compares two `.rimu-modpack` files and can save their merge.
 *
 * The first pack keeps its name and load order; mods only the second pack lists
 * are added after them. Nothing is installed or changed until the user imports
 * the saved file.
 */

interface ModpackCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ModpackCompareModal: React.FC<ModpackCompareModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const [base, setBase] = useState<ModpackSummary | null>(null);
  const [other, setOther] = useState<ModpackSummary | null>(null);
  const [busy, setBusy] = useState<'base' | 'other' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const comparison = useMemo(
    () => (base && other ? compareModpacks(base, other) : null),
    [base, other]
  );

  if (!isOpen) return null;

  const pick = async (which: 'base' | 'other') => {
    setBusy(which);
    setError(null);
    setNotice(null);
    try {
      const picked = await desktopApi.pickModpackFile();
      if (picked.canceled) return;
      if (!picked.ok || !picked.pack) {
        setError(picked.error ?? t('modpackCompare.pickFailed', 'Could not read that modpack.'));
        return;
      }
      if (which === 'base') setBase(picked.pack);
      else setOther(picked.pack);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const saveMerged = async () => {
    if (!base || !other) return;
    setBusy('save');
    setError(null);
    setNotice(null);
    try {
      const merged = mergeModpacks(base, other);
      const res = await desktopApi.saveMergedModpack(merged);
      if (res.canceled) return;
      if (!res.ok) {
        setError(res.error ?? t('modpackCompare.saveFailed', 'Could not save the merged modpack.'));
        return;
      }
      setNotice(
        t('modpackCompare.saved', {
          path: res.path ?? '',
        })
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const packButton = (
    pack: ModpackSummary | null,
    which: 'base' | 'other',
    label: string
  ) => (
    <button
      type="button"
      onClick={() => void pick(which)}
      disabled={busy !== null}
      className="flex w-full items-center justify-between gap-2 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-left text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
    >
      <span className="min-w-0">
        <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {label}
        </span>
        <span className="block truncate">
          {pack
            ? `${pack.name}${pack.version ? ` v${pack.version}` : ''}`
            : t('modpackCompare.choose', 'Choose a modpack…')}
        </span>
      </span>
      <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modpack-compare-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div>
            <h2
              id="modpack-compare-title"
              className="flex items-center gap-2 text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              <ArrowLeftRight className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              {t('modpackCompare.title', 'Compare modpacks')}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
              {t(
                'modpackCompare.subtitle',
                'See what one modpack has that the other lacks, and save a merged list. Nothing is installed here.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('modpackCompare.closeAria', 'Close modpack compare')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {packButton(base, 'base', t('modpackCompare.baseLabel', 'Base pack'))}
            {packButton(other, 'other', t('modpackCompare.otherLabel', 'Compare with'))}
          </div>

          {error && (
            <p className="rounded border border-[var(--status-err)]/40 bg-[var(--status-err)]/10 px-3 py-2 text-[11.5px] text-[var(--status-err)]">
              {error}
            </p>
          )}
          {notice && (
            <p className="flex items-start gap-1.5 rounded border border-[var(--status-ok)]/40 bg-[var(--status-ok)]/10 px-3 py-2 text-[11.5px] text-[var(--text-primary)]">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]" aria-hidden="true" />
              {notice}
            </p>
          )}

          {!comparison ? (
            <p className="py-6 text-center text-[12px] text-[var(--text-muted)]">
              {t('modpackCompare.hint', 'Pick two modpack files to compare their mod lists.')}
            </p>
          ) : (
            <div className="space-y-3 text-[12px]">
              <div className="flex flex-wrap gap-2 text-[11.5px] text-[var(--text-secondary)]">
                <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-0.5 tabular-nums">
                  {t('modpackCompare.sharedCount', {
                    count: comparison.shared.length,
                  })}
                </span>
                {comparison.orderChanged && (
                  <span className="rounded border border-[var(--status-warn)]/50 bg-[var(--status-warn)]/10 px-2 py-0.5 text-[var(--status-warn)]">
                    {t('modpackCompare.orderChanged', 'Shared mods are in a different order')}
                  </span>
                )}
              </div>

              <section>
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--status-ok)]">
                  {t('modpackCompare.addedHeading', {
                    count: comparison.added.length,
                  })}
                </h3>
                {comparison.added.length === 0 ? (
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    {t('modpackCompare.none', 'None.')}
                  </p>
                ) : (
                  <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {comparison.added.map((mod) => (
                      <li key={mod.packageId} className="break-all">
                        {mod.name || mod.packageId}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--status-err)]">
                  {t('modpackCompare.removedHeading', {
                    count: comparison.removed.length,
                  })}
                </h3>
                {comparison.removed.length === 0 ? (
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    {t('modpackCompare.none', 'None.')}
                  </p>
                ) : (
                  <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {comparison.removed.map((mod) => (
                      <li key={mod.packageId} className="break-all">
                        {mod.name || mod.packageId}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {(comparison.settingsOnlyInOther.length > 0 ||
                comparison.settingsChanged.length > 0 ||
                comparison.settingsOnlyInBase.length > 0) && (
                <section>
                  <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {t('modpackCompare.settingsHeading', 'Mod settings')}
                  </h3>
                  <p className="text-[11.5px] text-[var(--text-secondary)]">
                    {t('modpackCompare.settingsLine', {
                      baseOnly: comparison.settingsOnlyInBase.length,
                      otherOnly: comparison.settingsOnlyInOther.length,
                      changed: comparison.settingsChanged.length,
                      defaultValue:
                        '{{baseOnly}} only in the base pack, {{otherOnly}} only in the second pack, {{changed}} different.',
                    })}
                  </p>
                </section>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="text-[11.5px] text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
          >
            {t('modpackCompare.close', 'Close')}
          </button>
          <button
            type="button"
            disabled={!base || !other || busy !== null}
            onClick={() => void saveMerged()}
            title={t(
              'modpackCompare.saveTitle',
              'Save a new file with the base pack’s mods plus the mods only the second pack lists'
            )}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {busy === 'save'
              ? t('modpackCompare.saving', 'Saving…')
              : t('modpackCompare.saveMerged', 'Save merged modpack…')}
          </button>
        </div>
      </div>
    </div>
  );
};
