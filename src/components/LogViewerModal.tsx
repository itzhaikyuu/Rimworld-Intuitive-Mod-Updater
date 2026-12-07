import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  Copy,
  FolderOpen,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { desktopApi } from '../utils/desktopApi';
import {
  analyzeLog,
  summarize,
  type LogModRef,
  type LogReport,
} from '../utils/logAnalysis';
import { useTranslation } from '../i18n';

/**
 * Read-only viewer for RimWorld's Player.log.
 *
 * Two views over the same file: "Problems" groups the log into distinct
 * errors and warnings and names the mod each one points at, and "Full log"
 * is the untouched file with the original search and level filters, because
 * an explained log is only useful if the raw one is still reachable.
 */

interface GameLog {
  path: string;
  exists: boolean;
  sizeBytes: number;
  modifiedAt: string;
  lines: string[];
  truncated: boolean;
  error?: string;
}

interface LogViewerModalProps {
  isOpen: boolean;
  /** Only needed in modal mode; the page variant has nothing to close. */
  onClose?: () => void;
  /** 'page' drops the backdrop and footer close, for the Troubleshooting tab. */
  variant?: 'modal' | 'page';
}

const MAX_RENDERED_LINES = 4000;

const isErrorLine = (line: string) =>
  /\b(error|exception|failed|fatal|crash)\b/i.test(line);
const isWarningLine = (line: string) => /\bwarn(ing)?\b/i.test(line);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parentDir(target: string): string {
  return target.replace(/[\\/][^\\/]+$/, '');
}

export const LogViewerModal: React.FC<LogViewerModalProps> = ({
  isOpen,
  onClose,
  variant = 'modal',
}) => {
  const { t } = useTranslation();
  const asPage = variant === 'page';
  const [log, setLog] = useState<GameLog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<'all' | 'warn' | 'error'>('all');
  const [view, setView] = useState<'problems' | 'raw'>('problems');
  const [modRefs, setModRefs] = useState<LogModRef[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await desktopApi.readGameLog();
      setLog(result);
      if (result.error) setError(result.error);
      // Attribution needs the installed mods; a failure here just means the
      // problems are grouped without saying which mod they belong to.
      const scanned = await desktopApi.scanMods().catch(() => null);
      if (scanned?.mods) {
        setModRefs(
          scanned.mods.map((mod) => ({
            packageId: mod.packageId,
            folder: mod.folder,
            name: mod.name,
          }))
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setLevel('all');
    setView('problems');
    void load();
  }, [isOpen, load]);

  const lines = log?.lines ?? [];
  const errorCount = useMemo(
    () => lines.filter((line) => isErrorLine(line)).length,
    [lines]
  );
  const warnCount = useMemo(
    () => lines.filter((line) => isWarningLine(line) && !isErrorLine(line)).length,
    [lines]
  );

  const report: LogReport | null = useMemo(
    () => (lines.length > 0 ? analyzeLog(lines, modRefs) : null),
    [lines, modRefs]
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let result = lines;
    if (level === 'error') result = result.filter(isErrorLine);
    if (level === 'warn') {
      result = result.filter((line) => isErrorLine(line) || isWarningLine(line));
    }
    if (needle) {
      result = result.filter((line) => line.toLowerCase().includes(needle));
    }
    return result.length > MAX_RENDERED_LINES
      ? result.slice(-MAX_RENDERED_LINES)
      : result;
  }, [lines, level, query]);

  if (!isOpen) return null;

  const openFolder = async () => {
    if (!log?.path) return;
    const res = await window.electronAPI?.openDiagnosticPath?.(
      parentDir(log.path)
    );
    if (res && !res.ok) {
      setError(
        res.error ||
          t('logViewer.couldNotOpenFolder', 'Could not open that folder.')
      );
    }
  };

  const showInFullLog = (needle: string) => {
    // A short, distinctive slice of the message finds the line again without
    // needing to keep the whole grouping model in the raw view.
    setQuery(needle.slice(0, 60).trim());
    setLevel('all');
    setView('raw');
  };

  const copySummary = async () => {
    if (!report) return;
    await window.electronAPI?.copyText?.(summarize(report));
  };

  const issueCount = report ? report.errors.length + report.warnings.length : 0;

  return (
    <div
      // As a modal it sits on top of the dialog that opened it; as a page it
      // fills the Troubleshooting tab instead.
      className={
        asPage
          ? 'flex flex-1 flex-col min-h-0 bg-[var(--bg-canvas)]'
          : 'fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-md p-4'
      }
      role={asPage ? undefined : 'dialog'}
      aria-modal={asPage ? undefined : true}
      aria-labelledby="log-viewer-title"
    >
      <div
        className={
          asPage
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
            : 'flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl'
        }
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="log-viewer-title"
              className="text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('logViewer.title', 'RimWorld log')}
            </h2>
            <p className="truncate font-mono text-[11px] text-[var(--text-muted)]" title={log?.path}>
              {log?.path || t('logViewer.locating', 'Locating Player.log…')}
            </p>
            {log?.exists && (
              <p className="text-[11px] text-[var(--text-muted)]">
                {t('logViewer.meta', {
                  count: lines.length,
                  size: formatBytes(log.sizeBytes),
                  date: new Date(log.modifiedAt).toLocaleString(),
                })}
                {log.truncated
                  ? t(
                      'logViewer.truncatedSuffix',
                      ' (showing the most recent part)'
                    )
                  : ''}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              title={t('logViewer.reloadTitle', 'Reload the log')}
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
              onClick={() => void openFolder()}
              disabled={!log?.exists}
              title={t(
                'logViewer.openFolderTitle',
                'Open the folder that contains Player.log'
              )}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-50"
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t('logViewer.openFolder', 'Open folder')}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('logViewer.closeAria', 'Close log viewer')}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-2">
          <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5">
            <button
              type="button"
              onClick={() => setView('problems')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                view === 'problems'
                  ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bug className="h-3.5 w-3.5" aria-hidden="true" />
              {t('logViewer.problemsTab', 'Problems')}
              <span className="tabular-nums">({issueCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setView('raw')}
              className={`whitespace-nowrap rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                view === 'raw'
                  ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('logViewer.fullLogTab', 'Full log')}
              <span className="ml-1.5 tabular-nums">({lines.length})</span>
            </button>
          </div>

          {view === 'raw' && (
            <>
              <div className="relative min-w-[200px] flex-1 max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('logViewer.filterPlaceholder', 'Filter log lines…')}
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] py-1 pl-8 pr-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5">
                {(
                  [
                    {
                      id: 'all',
                      label: t('logViewer.filterAll', { count: lines.length }),
                    },
                    {
                      id: 'warn',
                      label: t('logViewer.filterWarnings', { count: warnCount }),
                    },
                    {
                      id: 'error',
                      label: t('logViewer.filterErrors', { count: errorCount }),
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLevel(item.id)}
                    className={`whitespace-nowrap rounded px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors ${
                      level === item.id
                        ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {t('logViewer.shown', { count: filtered.length })}
              </span>
            </>
          )}

          {view === 'problems' && report && issueCount > 0 && (
            <button
              type="button"
              onClick={() => void copySummary()}
              className="ml-auto inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {t('logViewer.copySummary', 'Copy summary')}
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-[var(--bg-inset)] px-4 py-3">
          {error && (
            <p className="mb-2 flex items-start gap-1.5 text-[12px] text-[var(--status-err)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          {!log?.exists && !error ? (
            <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
              {t(
                'logViewer.noLog',
                'No Player.log yet. Start RimWorld once, then reopen this viewer.'
              )}
            </div>
          ) : view === 'problems' ? (
            !report || issueCount === 0 ? (
              <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
                {report
                  ? t(
                      'logViewer.noProblems',
                      'No errors or warnings found in this log.'
                    )
                  : t('logViewer.reading', 'Reading the log…')}
              </div>
            ) : (
              <div className="space-y-4">
                {(
                  [
                    { key: 'errors', label: t('logViewer.errorsHeading', 'Errors'), issues: report.errors },
                    { key: 'warnings', label: t('logViewer.warningsHeading', 'Warnings'), issues: report.warnings },
                  ] as const
                ).map((section) =>
                  section.issues.length === 0 ? null : (
                    <div key={section.key}>
                      <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        {section.label} ({section.issues.length})
                      </h3>
                      <ul className="space-y-1.5">
                        {section.issues.map((issue, index) => (
                          <li
                            key={`${issue.firstLine}-${index}`}
                            className={`rounded border bg-[var(--bg-surface)] px-3 py-2 ${
                              issue.level === 'error'
                                ? 'border-[var(--status-err)]/40'
                                : 'border-[var(--border-subtle)]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[10px] font-semibold uppercase tracking-wide ${
                                  issue.level === 'error'
                                    ? 'text-[var(--status-err)]'
                                    : 'text-[var(--status-warn)]'
                                }`}
                              >
                                {issue.kind}
                              </span>
                              {issue.count > 1 && (
                                <span className="rounded bg-[var(--bg-inset)] px-1.5 py-0.5 text-[10px] tabular-nums text-[var(--text-muted)]">
                                  ×{issue.count}
                                </span>
                              )}
                              <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                                {t('logViewer.lineRange', {
                                  first: issue.firstLine,
                                  last: issue.lastLine,
                                  count: issue.count,
                                })}
                              </span>
                              <div className="ml-auto flex flex-wrap items-center gap-1">
                                {issue.mods.map((mod) => (
                                  <span
                                    key={mod.packageId}
                                    className="rounded bg-[var(--accent)]/12 px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--accent)]"
                                    title={mod.packageId}
                                  >
                                    {mod.name}
                                  </span>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => showInFullLog(issue.message)}
                                  className="rounded px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                                >
                                  {t('logViewer.showInLog', 'Show in log')}
                                </button>
                              </div>
                            </div>
                            <p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {issue.message}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                )}
              </div>
            )
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
              {t('logViewer.noMatches', 'No lines match the current filter.')}
            </div>
          ) : (
            <pre className="whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
              {filtered.map((line, index) => (
                <div
                  key={index}
                  className={
                    isErrorLine(line)
                      ? 'text-[var(--status-err)]'
                      : isWarningLine(line)
                        ? 'text-[var(--status-warn)]'
                        : undefined
                  }
                >
                  {line}
                </div>
              ))}
            </pre>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-2.5">
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              'logViewer.readOnlyNote',
              'Read-only. The full log is always under its own tab.'
            )}
          </p>
          {!asPage && (
            <button
              type="button"
              onClick={() => onClose?.()}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              {t('settings.close', 'Close')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
