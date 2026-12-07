import React, { useMemo, useRef, useState } from 'react';
import { Split, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { DownloadedMod } from '../types/mods';

interface BisectModalProps {
  isOpen: boolean;
  onClose: () => void;
  mods: DownloadedMod[];
  /** Applies a whole round at once; the caller rescans once afterwards. */
  onSetEnabled: (
    changes: Array<{ id: string; enabled: boolean }>
  ) => void | Promise<void>;
}

type Phase = 'idle' | 'testing' | 'found';

/**
 * Finds the mod behind a problem by switching off half of the active mods at a
 * time. RIMU cannot tell whether a mod caused a crash, so the user starts the
 * game after each round and reports what happened. Every change goes through
 * the normal enabled/disabled path, so ModsConfig.xml stays in sync.
 */
export const BisectModal: React.FC<BisectModalProps> = ({
  isOpen,
  onClose,
  mods,
  onSetEnabled,
}) => {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('idle');
  const [suspects, setSuspects] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  // What each mod was before the search started, and what the last call set it
  // to, so a round never asks for a state the mod is already in.
  const originalRef = useRef<Map<string, boolean>>(new Map());
  const stateRef = useRef<Map<string, boolean>>(new Map());

  const candidates = useMemo(
    () => mods.filter((mod) => !mod.isCore && !mod.isDlc),
    [mods]
  );
  const eligibleCount = candidates.filter((mod) => mod.enabled).length;

  const applyRound = async (enabledIds: string[]) => {
    const keep = new Set(enabledIds);
    const changes = candidates
      .map((mod) => ({ id: mod.id, enabled: keep.has(mod.id) }))
      .filter(({ id, enabled }) => stateRef.current.get(id) !== enabled);
    for (const change of changes) stateRef.current.set(change.id, change.enabled);
    setRemaining(keep.size);
    if (changes.length > 0) await onSetEnabled(changes);
  };

  const start = async () => {
    const pool = candidates.filter((mod) => mod.enabled);
    if (pool.length < 2) return;
    const ids = pool.map((mod) => mod.id);
    originalRef.current = new Map(
      candidates.map((mod) => [mod.id, mod.enabled])
    );
    stateRef.current = new Map(originalRef.current);
    setSuspects(ids);
    setPhase('testing');
    setBusy(true);
    setRemaining(Math.ceil(ids.length / 2));
    await applyRound(ids.slice(0, Math.ceil(ids.length / 2)));
    setBusy(false);
  };

  const answer = async (stillHappens: boolean) => {
    if (busy) return;
    const half = Math.ceil(suspects.length / 2);
    const enabledHalf = suspects.slice(0, half);
    const otherHalf = suspects.slice(half);
    const next = stillHappens ? enabledHalf : otherHalf;
    setBusy(true);
    if (next.length <= 1) {
      await applyRound(next);
      setSuspects(next);
      setPhase('found');
      setBusy(false);
      return;
    }
    await applyRound(next.slice(0, Math.ceil(next.length / 2)));
    setSuspects(next);
    setBusy(false);
  };

  const restore = async () => {
    setBusy(true);
    const changes = candidates
      .map((mod) => ({
        id: mod.id,
        enabled: originalRef.current.get(mod.id) ?? mod.enabled,
      }))
      .filter(({ id, enabled }) => stateRef.current.get(id) !== enabled);
    for (const change of changes) stateRef.current.set(change.id, change.enabled);
    if (changes.length > 0) await onSetEnabled(changes);
    setBusy(false);
    setPhase('idle');
    setSuspects([]);
    setRemaining(0);
  };

  const restoreAndClose = async () => {
    if (phase === 'idle') {
      onClose();
      return;
    }
    await restore();
    onClose();
  };

  if (!isOpen) return null;

  const culprit = suspects[0]
    ? mods.find((mod) => mod.id === suspects[0])
    : undefined;
  const culpritName = culprit?.name ?? suspects[0] ?? '';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bisect-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Split
              className="h-4 w-4 text-[var(--accent)]"
              aria-hidden="true"
            />
            <h2
              id="bisect-title"
              className="text-[14px] font-semibold text-[var(--text-heading)]"
            >
              {t('bisect.title', 'Find a problem mod')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void restoreAndClose()}
            aria-label={t('bisect.close', 'Close')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto px-4 py-4 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
          <p>
            {t(
              'bisect.intro',
              'RIMU switches off half of your active mods. Start RimWorld, then tell it whether the problem still happens. Each answer halves the list until one mod is left. Nothing is downloaded, and closing this window puts every mod back the way it was.'
            )}
          </p>

          {phase === 'idle' && (
            <p className="text-[var(--text-muted)]">
              {eligibleCount < 2
                ? t(
                    'bisect.needTwo',
                    'At least two mods must be enabled to search.'
                  )
                : t('bisect.startHint', 'Start RimWorld after each round, then answer.')}
            </p>
          )}

          {phase === 'testing' && (
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2">
              <div className="text-[11.5px] text-[var(--text-muted)]">
                {t('bisect.remaining_other', '{{count}} mods still possible')}
              </div>
              <div className="mt-0.5 font-mono text-[13px] text-[var(--accent)] tabular-nums">
                {remaining} / {suspects.length}
              </div>
            </div>
          )}

          {phase === 'found' && (
            <div className="rounded-md border border-[var(--status-warn)]/50 bg-[var(--status-warn)]/10 px-3 py-2">
              <div className="text-[11.5px] text-[var(--text-muted)]">
                {t('bisect.found', 'Problem mod')}
              </div>
              <div className="mt-0.5 font-semibold text-[var(--text-heading)]">
                {culpritName}
              </div>
              <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'bisect.foundBody',
                  'It is the only mod switched on now. Check that the problem is gone, then restore your original setup or leave this one in place.'
                )}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-4 py-3">
          {phase === 'idle' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                {t('bisect.close', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => void start()}
                disabled={eligibleCount < 2}
                className="rounded bg-[var(--accent)] px-2.5 py-1 text-[12px] font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
              >
                {t('bisect.start', 'Start')}
              </button>
            </>
          )}

          {phase === 'testing' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void restoreAndClose()}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
              >
                {t('bisect.cancelRestore', 'Cancel and restore')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void answer(false)}
                className="rounded border border-[var(--status-ok)]/50 bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--status-ok)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
              >
                {t('bisect.gone', 'Problem is gone')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void answer(true)}
                className="rounded border border-[var(--status-err)]/50 bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--status-err)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
              >
                {t('bisect.stillHappens', 'Problem still happens')}
              </button>
            </>
          )}

          {phase === 'found' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void restore()}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
              >
                {t('bisect.restore', 'Restore original setup')}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-[var(--accent)] px-2.5 py-1 text-[12px] font-semibold text-[var(--bg-surface)] hover:opacity-90"
              >
                {t('bisect.keep', 'Keep this setup')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
