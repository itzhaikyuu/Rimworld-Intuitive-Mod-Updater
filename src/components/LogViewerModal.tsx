import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  FolderOpen,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { desktopApi } from '../utils/desktopApi';
import { useTranslation } from '../i18n';

/**
 * Read-only viewer for RimWorld's Player.log.
 *
 * Troubleshooting answers "is my setup configured correctly?" by running
 * checks; this viewer only shows the game's own log lines, with search and
 * error/warning filters.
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
  onClose: () => void;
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
}) => {
  const { t } = useTranslation();
  const [log, setLog] = useState<GameLog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<'all' | 'warn' | 'error'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await desktopApi.readGameLog();
      setLog(result);
      if (result.error) setError(result.error);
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

  return (
    <div
      // Opened from Settings, which is mounted later in the DOM: it needs to sit
      // on top of the dialog that launched it.
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-viewer-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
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
              'Read-only. For path and setup checks use Troubleshooting instead.'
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
