import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  TriangleAlert,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation } from '../i18n';

/**
 * Why the active list will not load cleanly.
 *
 * The sorter decides where a mod sits; this reports what the mods themselves
 * declare — a dependency that is missing or switched off, two mods that call
 * each other incompatible, a folder without a packageId that is still enabled,
 * or a mod that does not claim the installed game version. Read-only: nothing
 * here changes the list.
 */

type ViolationKind =
  | 'missing-dependency'
  | 'inactive-dependency'
  | 'incompatible'
  | 'missing-package-id'
  | 'unsupported-version';

interface LoadOrderViolation {
  kind: ViolationKind;
  severity: 'error' | 'warning';
  packageId: string;
  name: string;
  detail: string;
  relatedPackageId?: string;
}

const KIND_LABELS: Record<ViolationKind, string> = {
  'missing-dependency': 'Missing dependency',
  'inactive-dependency': 'Dependency switched off',
  incompatible: 'Incompatible mods',
  'missing-package-id': 'Broken mod folder',
  'unsupported-version': 'Game version',
};

interface LoadOrderCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Switches an installed mod on; used for one-click missing dependencies. */
  onEnablePackage?: (packageId: string) => void | Promise<void>;
  /** Opens a Workshop search for a dependency that is not installed. */
  onOpenWorkshopSearch?: (url: string) => void;
  /** Opens the "why is this here" explanation for a mod. */
  onWhyHere?: (packageId: string, name: string) => void;
}

export const LoadOrderCheckModal: React.FC<LoadOrderCheckModalProps> = ({
  isOpen,
  onClose,
  onEnablePackage,
  onOpenWorkshopSearch,
  onWhyHere,
}) => {
  const { t } = useTranslation();
  const [violations, setViolations] = useState<LoadOrderViolation[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);

  const runCheck = useCallback(async () => {
    const api = window.electronAPI as unknown as
      | { checkLoadOrder?: () => Promise<LoadOrderViolation[]> }
      | undefined;
    if (!api?.checkLoadOrder) {
      setError(
        t(
          'loadOrderCheck.desktopOnly',
          'The load-order check runs inside the RIMU desktop app.'
        )
      );
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await api.checkLoadOrder();
      // A refused or failed call answers with an object, not a list. Without
      // this the render threw on `.filter` and blanked the whole window.
      if (!Array.isArray(result)) {
        setError(
          (result as { error?: string } | null)?.error ??
            t('loadOrderCheck.failed', 'Could not check the load order.')
        );
        return;
      }
      setViolations(result);
    } catch (err) {
      setError(
        (err as Error).message ||
          t('loadOrderCheck.failed', 'Could not check the load order.')
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!isOpen) return;
    setViolations(null);
    setNotice(null);
    void runCheck();
  }, [isOpen, runCheck]);

  if (!isOpen) return null;

  const errors = (violations ?? []).filter((v) => v.severity === 'error');
  const warnings = (violations ?? []).filter((v) => v.severity === 'warning');
  const inactiveDeps = Array.from(
    new Set(
      (violations ?? [])
        .filter((v) => v.kind === 'inactive-dependency' && v.relatedPackageId)
        .map((v) => v.relatedPackageId as string)
    )
  );

  const enablePackage = async (packageId: string) => {
    if (!onEnablePackage) return;
    setFixing(packageId);
    setError(null);
    try {
      await onEnablePackage(packageId);
      await runCheck();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFixing(null);
    }
  };

  const enableAllDependencies = async () => {
    if (!onEnablePackage || inactiveDeps.length === 0) return;
    setFixing('all');
    setError(null);
    try {
      for (const packageId of inactiveDeps) {
        await onEnablePackage(packageId);
      }
      await runCheck();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFixing(null);
    }
  };

  const copy = async () => {
    const text = (violations ?? [])
      .map((v) => `[${v.severity}] ${KIND_LABELS[v.kind]}: ${v.name} — ${v.detail}`)
      .join('\n');
    await window.electronAPI?.copyText?.(text);
    setNotice(t('loadOrderCheck.copied', 'Copied to the clipboard.'));
  };

  const row = (violation: LoadOrderViolation) => {
    const isError = violation.severity === 'error';
    const Icon = isError ? XCircle : TriangleAlert;
    const color = isError ? 'var(--status-err)' : 'var(--status-warn)';
    return (
      <li
        key={`${violation.kind}-${violation.packageId}-${violation.detail}`}
        className="flex items-start gap-2.5 px-3.5 py-2.5"
      >
        <Icon
          className="mt-0.5 h-3.5 w-3.5 shrink-0"
          style={{ color }}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-[12px] font-medium text-[var(--text-heading)]">
              {violation.name}
            </span>
            <span
              className="text-[10px] font-semibold uppercase tracking-wide"
              style={{ color }}
            >
              {KIND_LABELS[violation.kind]}
            </span>
          </div>
          <p className="mt-0.5 break-words font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
            {violation.packageId}
          </p>
          <p className="mt-1 text-[11.5px] leading-snug text-[var(--text-secondary)]">
            {violation.detail}
          </p>
          {(onEnablePackage || onOpenWorkshopSearch || onWhyHere) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {violation.kind === 'inactive-dependency' &&
                violation.relatedPackageId &&
                onEnablePackage && (
                  <button
                    type="button"
                    disabled={fixing !== null}
                    onClick={() =>
                      void enablePackage(violation.relatedPackageId as string)
                    }
                    className="rounded border border-[var(--accent)] bg-[var(--accent)]/10 px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/20 disabled:opacity-50"
                  >
                    {fixing === violation.relatedPackageId
                      ? t('loadOrderCheck.enabling', 'Enabling…')
                      : t('loadOrderCheck.enableDependency', 'Enable it')}
                  </button>
                )}
              {violation.kind === 'missing-dependency' &&
                onOpenWorkshopSearch && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenWorkshopSearch(
                        `https://steamcommunity.com/workshop/browse/?appid=294100&searchtext=${encodeURIComponent(
                          violation.relatedPackageId || violation.name
                        )}`
                      )
                    }
                    className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    {t('loadOrderCheck.findDependency', 'Find on Workshop')}
                  </button>
                )}
              {onWhyHere && (
                <button
                  type="button"
                  onClick={() => onWhyHere(violation.packageId, violation.name)}
                  className="rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {t('loadOrderCheck.whyHere', 'Why here?')}
                </button>
              )}
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="load-order-check-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div>
            <h2
              id="load-order-check-title"
              className="text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('loadOrderCheck.title', 'Load order check')}
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {t(
                'loadOrderCheck.subtitle',
                'What your active mods declare. Read-only — nothing is changed here.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('loadOrderCheck.closeAria', 'Close load order check')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && !violations && (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-[12px] text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              {t('loadOrderCheck.checking', 'Reading the mod list…')}
            </div>
          )}

          {error && (
            <p className="px-5 py-4 text-[12px] text-[var(--status-err)]">{error}</p>
          )}

          {violations && violations.length === 0 && !error && (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
              <CheckCircle2
                className="h-7 w-7 text-[var(--status-ok)]"
                aria-hidden="true"
              />
              <p className="text-[13px] font-medium text-[var(--text-heading)]">
                {t('loadOrderCheck.noneTitle', 'No problems found')}
              </p>
              <p className="max-w-md text-[12px] text-[var(--text-muted)]">
                {t(
                  'loadOrderCheck.noneBody',
                  'Every declared dependency is installed and active, no two active mods call each other incompatible, and the enabled mods claim the installed game version.'
                )}
              </p>
            </div>
          )}

          {violations && violations.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5 text-[11.5px]">
                <span className="inline-flex items-center gap-1 rounded bg-[var(--status-err)]/10 px-2 py-0.5 font-medium text-[var(--status-err)]">
                  <XCircle className="h-3 w-3" aria-hidden="true" />
                  {t('loadOrderCheck.errorsLabel', 'Errors')}: {errors.length}
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-[var(--status-warn)]/10 px-2 py-0.5 font-medium text-[var(--status-warn)]">
                  <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                  {t('loadOrderCheck.warningsLabel', 'Warnings')}: {warnings.length}
                </span>
              </div>
              {errors.length > 0 && (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {errors.map(row)}
                </ul>
              )}
              {warnings.length > 0 && (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {warnings.map(row)}
                </ul>
              )}
            </>
          )}

          {notice && (
            <p className="border-t border-[var(--border-subtle)] px-5 py-2 text-[11.5px] font-medium text-[var(--status-ok)]">
              {notice}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          {inactiveDeps.length > 0 && onEnablePackage && (
            <button
              type="button"
              onClick={() => void enableAllDependencies()}
              disabled={fixing !== null || loading}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--accent)] bg-[var(--accent)]/10 px-2.5 py-1.5 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/20 disabled:opacity-50"
            >
              {fixing === 'all'
                ? t('loadOrderCheck.enabling', 'Enabling…')
                : t('loadOrderCheck.enableAll', {
                    count: inactiveDeps.length,
                  })}
            </button>
          )}
          <button
            type="button"
            onClick={() => void runCheck()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('loadOrderCheck.rerun', 'Re-run')}
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            disabled={!violations || violations.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {t('loadOrderCheck.copy', 'Copy list')}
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
