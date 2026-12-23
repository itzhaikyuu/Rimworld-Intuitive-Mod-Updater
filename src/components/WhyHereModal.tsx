import React, { useEffect, useMemo } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, ChevronRight, TriangleAlert, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { explainPlacement, type WhyHereMod } from '../utils/whyHere';

/**
 * Why one mod sits at its current position in the load order.
 *
 * Answers the question with the mods' own declarations: what has to load
 * before it, what depends on it, and whether the current order already puts
 * each of them on the right side. Nothing is changed from here.
 */

interface WhyHereModalProps {
  isOpen: boolean;
  packageId: string;
  modName: string;
  activeOrder: string[];
  mods: WhyHereMod[];
  onClose: () => void;
}

export const WhyHereModal: React.FC<WhyHereModalProps> = ({
  isOpen,
  packageId,
  modName,
  activeOrder,
  mods,
  onClose,
}) => {
  const { t } = useTranslation();
  const result = useMemo(
    () => explainPlacement(packageId, activeOrder, mods),
    [packageId, activeOrder, mods]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const row = (
    entry: { packageId: string; name: string; position: number; ok: boolean },
    direction: 'before' | 'after'
  ) => (
    <li key={entry.packageId} className="flex items-start gap-2 py-1">
      {entry.ok ? (
        <CheckCircle2
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
          aria-hidden="true"
        />
      ) : (
        <TriangleAlert
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
          aria-hidden="true"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="break-words text-[12px] font-medium text-[var(--text-primary)]">
            {entry.name}
          </span>
          <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
            {entry.position > 0
              ? t('whyHere.position', { position: entry.position })
              : t('whyHere.notActive', 'not active')}
          </span>
        </div>
        <p className="break-all font-mono text-[10.5px] text-[var(--text-muted)]">
          {entry.packageId}
        </p>
      </div>
      {!entry.ok && (
        <span className="shrink-0 rounded bg-[var(--status-warn)]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--status-warn)]">
          {direction === 'before'
            ? t('whyHere.moveAbove', 'move above')
            : t('whyHere.moveBelow', 'move below')}
        </span>
      )}
    </li>
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="why-here-title"
    >
      <div className="flex max-h-[86vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="why-here-title"
              className="break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('whyHere.title', 'Why is this mod here?')}
            </h2>
            <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-muted)]">
              {modName}
              {result.position > 0
                ? ` · ${t('whyHere.positionOf', {
                    position: result.position,
                    total: result.total,
                  })}`
                : ` · ${t('whyHere.notActive', 'not active')}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('whyHere.closeAria', 'Close why here')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {result.position === 0 && (
            <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-[11.5px] text-[var(--text-muted)]">
              {t(
                'whyHere.inactiveNote',
                'This mod is switched off, so the game does not load it right now.'
              )}
            </p>
          )}

          {result.problems.length > 0 && (
            <ul className="space-y-1 rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3 py-2 text-[11.5px] text-[var(--text-primary)]">
              {result.problems.map((problem) => (
                <li key={problem} className="flex items-start gap-1.5">
                  <TriangleAlert
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
                    aria-hidden="true"
                  />
                  <span className="break-words">{problem}</span>
                </li>
              ))}
            </ul>
          )}

          <section>
            <h3 className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
              {t('whyHere.requiresHeading', 'Loads after these mods')}
            </h3>
            {result.requires.length === 0 ? (
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'whyHere.requiresEmpty',
                  'It declares no mod dependencies, so its place comes from sort rules or the order you chose.'
                )}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {result.requires.map((entry) => row(entry, 'before'))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
              {t('whyHere.requiredByHeading', 'These mods load after it')}
            </h3>
            {result.requiredBy.length === 0 ? (
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'whyHere.requiredByEmpty',
                  'No installed mod declares it as a dependency.'
                )}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {result.requiredBy.map((entry) => row(entry, 'after'))}
              </ul>
            )}
          </section>

          <p className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-muted)]">
            <ChevronRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            {t(
              'whyHere.sorterNote',
              'Sort Load Order uses each mod’s About.xml rules and the community rule list to pick the final position.'
            )}
          </p>
        </div>

        <div className="flex justify-end border-t border-[var(--border-subtle)] px-5 py-2.5">
          <button
            type="button"
            autoFocus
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
