import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DiagnosticCheck,
  DiagnosticStatus,
  DiagnosticsReport,
} from '../types/mods';
import { formatDiagnosticsReport } from '../utils/diagnosticsReport';
import { useTranslation } from '../i18n';

interface TroubleshootingModalProps {
  isOpen: boolean;
  /** Only needed in modal mode; the page variant has nothing to close. */
  onClose?: () => void;
  modsFolderPath: string;
  /** "page" fills a main tab instead of floating over the app. */
  variant?: 'modal' | 'page';
}

const STATUS_STYLES: Record<
  DiagnosticStatus,
  { icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  ok: { icon: CheckCircle2, color: 'text-[var(--status-ok)]' },
  warn: { icon: TriangleAlert, color: 'text-[var(--status-warn)]' },
  fail: { icon: XCircle, color: 'text-[var(--status-err)]' },
};

const CheckRow: React.FC<{ check: DiagnosticCheck }> = ({ check }) => {
  const { icon: Icon, color } = STATUS_STYLES[check.status];
  return (
    <li className="flex items-start gap-2.5 px-3.5 py-2.5">
      <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${color}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-[12px] font-medium text-[var(--text-heading)]">
            {check.label}
          </span>
          {check.status !== 'ok' && (
            <span
              className={`text-[10px] font-semibold uppercase tracking-wide ${color}`}
            >
              {check.status}
            </span>
          )}
        </div>
        <p className="mt-0.5 break-words font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
          {check.detail}
        </p>
        {check.hint && (
          <p className="mt-1 text-[11.5px] leading-snug text-[var(--text-secondary)]">
            {check.hint}
          </p>
        )}
      </div>
    </li>
  );
};

/**
 * Diagnostics as a health check rather than a wall of recovery buttons: it
 * reports what RIMU can see, and offers the one cleanup that only touches
 * folders RIMU itself created.
 */
export const TroubleshootingModal: React.FC<TroubleshootingModalProps> = ({
  isOpen,
  onClose,
  modsFolderPath,
  variant = 'modal',
}) => {
  const asPage = variant === 'page';
  const { t } = useTranslation();
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [confirmClean, setConfirmClean] = useState(false);
  const [confirmQuarantine, setConfirmQuarantine] = useState(false);
  const [quarantining, setQuarantining] = useState(false);

  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  const desktopAvailable = Boolean(api?.runDiagnostics);

  const runChecks = useCallback(async () => {
    if (!api?.runDiagnostics) return;
    setLoading(true);
    setError(null);
    try {
      setReport(await api.runDiagnostics());
    } catch (err) {
      setError(
        (err as Error).message ||
          t('troubleshooting.couldNotRunChecks', 'Could not run the checks.')
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (!isOpen && !asPage) return;
    setNotice(null);
    setReport(null);
    setError(null);
    setConfirmClean(false);
    setConfirmQuarantine(false);
    void runChecks();
  }, [isOpen, asPage, runChecks]);

  if (!isOpen && !asPage) return null;

  const copyReport = async () => {
    if (!report) return;
    const text = formatDiagnosticsReport(report);
    await api?.copyText?.(text);
    setNotice(
      t('troubleshooting.reportCopied', 'Report copied to the clipboard.')
    );
  };

  const cleanStaging = async () => {
    if (!api?.cleanStagingFolders || cleaning) return;
    setCleaning(true);
    setNotice(null);
    setConfirmClean(false);
    try {
      const res = await api.cleanStagingFolders();
      if (res.ok) {
        setNotice(
          t('troubleshooting.stagingRemoved', { count: res.removed.length })
        );
        await runChecks();
      } else {
        setNotice(
          res.error ||
            t(
              'troubleshooting.couldNotRemoveStaging',
              'Could not remove the staging folders.'
            )
        );
      }
    } finally {
      setCleaning(false);
    }
  };

  const openPath = async (target: string) => {
    const res = await api?.openDiagnosticPath?.(target);
    if (res && !res.ok) {
      setNotice(
        res.error ||
          t('troubleshooting.couldNotOpenFolder', 'Could not open that folder.')
      );
    }
  };

  // Leftover config files are only ever moved aside, never deleted, so a mod
  // that is re-subscribed later still finds its old settings.
  const quarantineOrphans = async () => {
    const orphans = report?.orphanConfigs;
    if (!orphans || orphans.files.length === 0 || quarantining) return;
    const bridge = window.electronAPI as unknown as {
      quarantineOrphanConfigs?: (input: {
        configDir: string;
        files: string[];
      }) => Promise<{ ok: boolean; moved: string[]; error?: string }>;
    };
    if (!bridge?.quarantineOrphanConfigs) return;
    setQuarantining(true);
    setNotice(null);
    setConfirmQuarantine(false);
    try {
      const res = await bridge.quarantineOrphanConfigs({
        configDir: orphans.configDir,
        files: orphans.files,
      });
      setNotice(
        res.ok
          ? t(
              'troubleshooting.orphansMoved',
              `Moved ${res.moved.length} settings file(s) to the quarantine folder.`
            )
          : res.error ||
              t(
                'troubleshooting.couldNotQuarantine',
                'Could not move those settings files.'
              )
      );
      if (res.ok) await runChecks();
    } finally {
      setQuarantining(false);
    }
  };

  const stagingCount = report?.stagingFolders.length ?? 0;
  const duplicateGroups = report?.duplicatePackageIdGroups ?? [];
  const orphanFiles = report?.orphanConfigs?.files ?? [];

  return (
    // Opened from Settings, which is mounted later in the DOM: it needs to sit
    // on top of the dialog that launched it.
    <div
      className={
        asPage
          ? 'flex flex-1 flex-col min-h-0 bg-[var(--bg-canvas)]'
          : 'fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-md p-4'
      }
    >
      <div
        className={
          asPage
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
            : 'flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl'
        }
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="flex items-start gap-2.5">
            <Wrench
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-[14.5px] font-semibold text-[var(--text-heading)]">
                {t('troubleshooting.title', 'Troubleshooting')}
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'troubleshooting.subtitle',
                  'Read-only health check. RIMU does not change your mods here.'
                )}
              </p>
            </div>
          </div>
          {!asPage && (
            <button
              type="button"
              onClick={() => onClose?.()}
              aria-label={t('troubleshooting.closeAria', 'Close troubleshooting')}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {!desktopAvailable && (
            <div className="space-y-2 px-5 py-6 text-center">
              <Wrench className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
              <p className="text-[13px] font-medium text-[var(--text-heading)]">
                {t(
                  'troubleshooting.desktopOnlyTitle',
                  'These checks run inside the RIMU desktop app'
                )}
              </p>
              <p className="mx-auto max-w-md text-[12px] text-[var(--text-muted)]">
                {t(
                  'troubleshooting.desktopOnlyBody',
                  'They inspect the mods folder, ModsConfig.xml, SteamCMD, Git and the RimWorld log on this PC, which a browser preview cannot reach.'
                )}
              </p>
              <p className="break-words font-mono text-[11px] text-[var(--text-muted)]">
                {modsFolderPath}
              </p>
            </div>
          )}

          {desktopAvailable && (
            <>
              {report && (
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5 text-[11.5px]">
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--status-ok)]/10 px-2 py-0.5 font-medium text-[var(--status-ok)]">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {t('troubleshooting.okCount', {
                      count: report.summary.ok,
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--status-warn)]/10 px-2 py-0.5 font-medium text-[var(--status-warn)]">
                    <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                    {t('troubleshooting.warnCount', {
                      count: report.summary.warn,
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--status-err)]/10 px-2 py-0.5 font-medium text-[var(--status-err)]">
                    <XCircle className="h-3 w-3" aria-hidden="true" />
                    {t('troubleshooting.failCount', {
                      count: report.summary.fail,
                    })}
                  </span>
                  <span className="ml-auto font-mono text-[10.5px] text-[var(--text-muted)]">
                    {report.env.appVersion} · {report.env.installKind} ·{' '}
                    {report.env.platform}/{report.env.arch}
                  </span>
                </div>
              )}

              {loading && !report && (
                <div className="flex items-center justify-center gap-2 px-5 py-12 text-[12px] text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                  {t('troubleshooting.checking', 'Checking…')}
                </div>
              )}

              {error && (
                <p className="px-5 py-4 text-[12px] text-[var(--status-err)]">
                  {error}
                </p>
              )}

              {report && (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {report.checks.map((entry) => (
                    <CheckRow key={entry.id} check={entry} />
                  ))}
                </ul>
              )}

              {report && (
                <div className="border-t border-[var(--border-subtle)] px-5 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {t(
                      'troubleshooting.duplicatesTitle',
                      'Duplicates and leftover config'
                    )}
                  </div>
                  {duplicateGroups.length === 0 && orphanFiles.length === 0 ? (
                    <p className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
                      {t(
                        'troubleshooting.noDuplicatesOrOrphans',
                        'No packageId is installed twice, and every settings file in Config matches an installed mod.'
                      )}
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2.5">
                      {duplicateGroups.map((group) => (
                        <div
                          key={group.packageId}
                          className="rounded border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/5 px-2.5 py-2"
                        >
                          <div className="flex items-start gap-1.5">
                            <TriangleAlert
                              className="mt-0.5 h-3 w-3 shrink-0 text-[var(--status-warn)]"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="break-all font-mono text-[11.5px] text-[var(--text-heading)]">
                                {group.packageId}
                              </p>
                              <p className="mt-0.5 break-words text-[11.5px] text-[var(--text-secondary)]">
                                {t(
                                  'troubleshooting.duplicateInFolders',
                                  'Installed in more than one folder:'
                                )}{' '}
                                <span className="font-mono">
                                  {group.folders.join(', ')}
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}

                      {orphanFiles.length > 0 && (
                        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2">
                          <p className="text-[11.5px] text-[var(--text-secondary)]">
                            {t(
                              'troubleshooting.orphanConfigs',
                              'Settings files that match no installed mod (they only take space):'
                            )}{' '}
                            <span className="font-mono text-[var(--text-muted)]">
                              {orphanFiles.length}
                            </span>
                          </p>
                          <p className="mt-1 max-h-24 overflow-y-auto break-all font-mono text-[11px] text-[var(--text-muted)]">
                            {orphanFiles.join(', ')}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {report && (
                <div className="border-t border-[var(--border-subtle)] px-5 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {t('troubleshooting.whereThingsAre', 'Where things are')}
                  </div>
                  <dl className="mt-1.5 space-y-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {[
                      [
                        'troubleshooting.labelModsFolder',
                        'Mods folder',
                        report.paths.modsFolder,
                      ],
                      [
                        'troubleshooting.labelModsConfig',
                        'ModsConfig.xml',
                        report.paths.modsConfig,
                      ],
                      [
                        'troubleshooting.labelRimuData',
                        'RIMU data',
                        report.paths.userData,
                      ],
                      [
                        'troubleshooting.labelBackups',
                        'Backups',
                        report.paths.backups,
                      ],
                      [
                        'troubleshooting.labelPlayerLog',
                        'Player.log',
                        report.paths.playerLog,
                      ],
                    ].map(([labelKey, label, value]) => (
                      <div key={labelKey} className="flex gap-2">
                        <dt className="w-28 shrink-0">{t(labelKey, label)}</dt>
                        <dd className="min-w-0 break-all text-[var(--text-secondary)]">
                          {value ||
                            t('troubleshooting.notFound', '(not found)')}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {notice && (
                <p className="border-t border-[var(--border-subtle)] px-5 py-2 text-[11.5px] font-medium text-[var(--status-ok)]">
                  {notice}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          {desktopAvailable && (
            <>
              <button
                type="button"
                onClick={() => void runChecks()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {t('troubleshooting.rerun', 'Re-run')}
              </button>
              <button
                type="button"
                onClick={() => void copyReport()}
                disabled={!report}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t('troubleshooting.copyReport', 'Copy report')}
              </button>
              <button
                type="button"
                onClick={() => void openPath(report?.paths.userData ?? '')}
                disabled={!report}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] px-2.5 py-1.5 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {t('troubleshooting.rimuData', 'RIMU data')}
              </button>
              <button
                type="button"
                onClick={() => void openPath(report?.paths.playerLog ?? '')}
                disabled={!report}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] px-2.5 py-1.5 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {t('troubleshooting.playerLog', 'Player.log')}
              </button>
              {stagingCount > 0 && !confirmClean && (
                <button
                  type="button"
                  onClick={() => setConfirmClean(true)}
                  disabled={cleaning}
                  title={t(
                    'troubleshooting.cleanStagingHint',
                    'Deletes only the hidden staging folders RIMU itself created'
                  )}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--status-warn)]/50 px-2.5 py-1.5 text-[12px] font-medium text-[var(--status-warn)] hover:bg-[var(--status-warn)]/10 disabled:opacity-50"
                >
                  {cleaning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t('troubleshooting.cleanStaging', { count: stagingCount })}
                </button>
              )}
              {orphanFiles.length > 0 && !confirmQuarantine && (
                <button
                  type="button"
                  onClick={() => setConfirmQuarantine(true)}
                  disabled={quarantining}
                  title={t(
                    'troubleshooting.quarantineHint',
                    'Moves the settings files out of Config. Nothing is deleted, so a re-installed mod still finds them.'
                  )}
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                >
                  {quarantining ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t(
                    'troubleshooting.quarantineOrphans',
                    `Move ${orphanFiles.length} settings file(s) aside`
                  )}
                </button>
              )}
              {orphanFiles.length > 0 && confirmQuarantine && (
                <span className="inline-flex flex-wrap items-center gap-1.5 rounded border border-[var(--status-warn)]/60 bg-[var(--status-warn)]/10 px-2 py-1 text-[11.5px] text-[var(--text-secondary)]">
                  {t(
                    'troubleshooting.confirmQuarantine',
                    `Move ${orphanFiles.length} settings file(s) out of Config?`
                  )}
                  <button
                    type="button"
                    onClick={() => void quarantineOrphans()}
                    disabled={quarantining}
                    className="rounded bg-[var(--status-warn)] px-2 py-0.5 text-[11px] font-semibold text-black hover:opacity-90 disabled:opacity-50"
                  >
                    {t('troubleshooting.moveAside', 'Move aside')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmQuarantine(false)}
                    className="rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:underline"
                  >
                    {t('troubleshooting.cancel', 'Cancel')}
                  </button>
                </span>
              )}
              {stagingCount > 0 && confirmClean && (
                <span className="inline-flex flex-wrap items-center gap-1.5 rounded border border-[var(--status-warn)]/60 bg-[var(--status-warn)]/10 px-2 py-1 text-[11.5px] text-[var(--text-secondary)]">
                  {t('troubleshooting.confirmDeleteStaging', {
                    count: stagingCount,
                  })}
                  <button
                    type="button"
                    onClick={() => void cleanStaging()}
                    disabled={cleaning}
                    className="rounded bg-[var(--status-warn)] px-2 py-0.5 text-[11px] font-semibold text-black hover:opacity-90 disabled:opacity-50"
                  >
                    {t('troubleshooting.delete', 'Delete')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClean(false)}
                    className="rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:underline"
                  >
                    {t('troubleshooting.cancel', 'Cancel')}
                  </button>
                </span>
              )}
            </>
          )}
          {!asPage && (
            <button
              type="button"
              onClick={() => onClose?.()}
              className="ml-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              {t('settings.close', 'Close')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
