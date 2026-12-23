import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FolderOutput,
  Pause,
  Play,
  RotateCcw,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { QueueItem, QueueLogEntry, QueueStatus } from '../types/mods';
import {
  estimateRemainingSeconds,
  formatBytes,
  itemTotalBytes,
  summarizeDownloads,
} from '../utils/downloadBytes';
import { useTranslation } from '../i18n';

/** Filter tab -> translation key, so labels stay literal for the key checker. */
const FILTER_LABELS: Record<'All' | QueueStatus, string> = {
  All: 'queue.statusAll',
  Queued: 'queue.statusQueued',
  Downloading: 'queue.statusDownloading',
  Extracted: 'queue.statusExtracted',
  Error: 'queue.statusError',
};

interface DownloadQueueDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  queue: QueueItem[];
  activeDownloadId: string | null;
  isPaused: boolean;
  onTogglePause: () => void;
  targetFolder: string;
  onChangeTargetFolder: (path: string) => void;
  onStartItem: (id: string) => void;
  onRetryItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onRetryAllErrors: () => void;
  onClearCompleted: () => void;
  queueLogs: QueueLogEntry[];
  onClearLogs: () => void;
  onProvisionInstance?: (name: string) => Promise<void>;
}

export const DownloadQueueDrawer: React.FC<DownloadQueueDrawerProps> = ({
  isOpen,
  onClose,
  queue,
  activeDownloadId,
  isPaused,
  onTogglePause,
  targetFolder,
  onChangeTargetFolder,
  onStartItem,
  onRetryItem,
  onRemoveItem,
  onRetryAllErrors,
  onClearCompleted,
  queueLogs,
  onClearLogs,
  onProvisionInstance,
}) => {
  const { t } = useTranslation();
  const [statusFilter, setStatusFilter] = useState<'All' | QueueStatus>('All');

  /**
   * Minutes left for one row, rounded up so the label does not flicker between
   * two values on every progress event. 0 means there is nothing to show yet.
   */
  const etaMinutes = (item: QueueItem): number => {
    const seconds = estimateRemainingSeconds(item);
    return seconds === null ? 0 : Math.max(1, Math.round(seconds / 60));
  };
  const [instanceNameDraft, setInstanceNameDraft] = useState('');
  const [provisioning, setProvisioning] = useState(false);

  if (!isOpen) return null;

  const filteredQueue =
    statusFilter === 'All'
      ? queue
      : queue.filter((item) => item.status === statusFilter);

  const counts = {
    Queued: queue.filter((i) => i.status === 'Queued').length,
    Downloading: queue.filter((i) => i.status === 'Downloading').length,
    Extracted: queue.filter((i) => i.status === 'Extracted').length,
    Error: queue.filter((i) => i.status === 'Error').length,
  };

  const batch = summarizeDownloads(queue);
  const activeItem = queue.find((item) => item.status === 'Downloading');

  const renderStatusLabel = (status: QueueStatus) => {
    switch (status) {
      case 'Downloading':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--status-info)]">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {t('queue.statusDownloading')}
          </span>
        );
      case 'Queued':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--status-warn)]">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            {t('queue.statusQueued')}
          </span>
        );
      case 'Extracted':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--status-ok)]">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {t('queue.statusExtracted')}
          </span>
        );
      case 'Error':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--status-err)]">
            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
            {t('queue.statusError')}
          </span>
        );
    }
  };

  const getBarColor = (status: QueueStatus) => {
    switch (status) {
      case 'Downloading':
        return 'bg-[var(--status-info)]';
      case 'Extracted':
        return 'bg-[var(--status-ok)]';
      case 'Error':
        return 'bg-[var(--status-err)]';
      default:
        return 'bg-[var(--status-warn)]';
    }
  };

  return (
    <div
      className="rimu-queue-drawer fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={t('queue.title')}
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside className="w-full max-w-[520px] h-full bg-[var(--bg-topbar)] border-l border-[var(--border-subtle)] flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[var(--text-heading)]">
              {t('queue.title')}
            </h2>
            <p className="text-[12px] text-[var(--text-muted)] tabular-nums mt-0.5">
              {t('queue.summary', {
                downloading: counts.Downloading,
                queued: counts.Queued,
                extracted: counts.Extracted,
                errors: counts.Error,
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('queue.closeAria')}
            className="p-2 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Target Folder Input */}
        <div className="px-5 py-3.5 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)]">
          <label
            htmlFor="queue-target-folder"
            className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
          >
            <FolderOutput
              className="w-3.5 h-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            {t('queue.targetFolder')}
          </label>
          <input
            id="queue-target-folder"
            type="text"
            value={targetFolder}
            onChange={(e) => onChangeTargetFolder(e.target.value)}
            placeholder={t('queue.targetFolderPlaceholder')}
            className="w-full px-3 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
          />
          {onProvisionInstance && (
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="text"
                value={instanceNameDraft}
                onChange={(e) => setInstanceNameDraft(e.target.value)}
                placeholder={t('queue.instanceNamePlaceholder')}
                className="flex-1 px-2.5 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none text-[12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                disabled={provisioning || !instanceNameDraft.trim()}
                onClick={async () => {
                  const name = instanceNameDraft.trim();
                  if (!name) return;
                  setProvisioning(true);
                  try {
                    await onProvisionInstance(name);
                    setInstanceNameDraft('');
                  } finally {
                    setProvisioning(false);
                  }
                }}
                className="px-3 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[12px] font-medium text-white whitespace-nowrap transition-colors"
              >
                {provisioning
                  ? t('queue.provisioning')
                  : t('queue.provisionInstance')}
              </button>
            </div>
          )}
        </div>

        {/* Toolbar & Status Filter */}
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface)]">
          <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
            {(['All', 'Queued', 'Downloading', 'Extracted', 'Error'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 rounded text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    statusFilter === tab
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t(FILTER_LABELS[tab])}
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePause}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
            >
              {isPaused ? (
                <>
                  <Play
                    className="w-3.5 h-3.5 text-[var(--status-ok)]"
                    aria-hidden="true"
                  />
                  {t('queue.resume')}
                </>
              ) : (
                <>
                  <Pause
                    className="w-3.5 h-3.5 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  {t('queue.pause')}
                </>
              )}
            </button>
            {counts.Error > 0 && (
              <button
                type="button"
                onClick={onRetryAllErrors}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--status-err)] whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                {t('queue.retryErrors')}
              </button>
            )}
            {counts.Extracted > 0 && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] whitespace-nowrap transition-colors"
              >
                {t('queue.clearExtracted')}
              </button>
            )}
          </div>
        </div>

        {/* Running batch: overall bar, size so far and total size */}
        {batch.activeCount > 0 && (
          <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[11.5px]">
              <span className="font-medium text-[var(--text-heading)]">
                {activeItem
                  ? t('queue.downloadingName', { name: activeItem.name })
                  : t('queue.waitingToStart')}
                {batch.activeCount > 1 && (
                  <span className="text-[var(--text-muted)] font-normal">
                    {' '}
                    {t('queue.batchCount', { count: batch.activeCount })}
                  </span>
                )}
              </span>
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                {formatBytes(batch.downloadedBytes)} /{' '}
                {formatBytes(batch.totalBytes)}
                {batch.totalBytes > 0 ? ` · ${batch.percent}%` : ''}
              </span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
              <div
                className="h-full bg-[var(--status-info)] transition-all duration-200"
                style={{ width: `${Math.max(2, batch.percent)}%` }}
              />
            </div>
            {batch.unknownSizeCount > 0 && (
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {t('queue.unknownSize', { count: batch.unknownSizeCount })}
              </p>
            )}
          </div>
        )}

        {/* Queue Items List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {filteredQueue.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-[14px] font-medium text-[var(--text-secondary)]">
                {t('queue.noItems')}
              </p>
              <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
                {t('queue.noItemsHintPrefix')}{' '}
                <span className="font-mono break-all">{targetFolder}</span>.
              </p>
            </div>
          ) : (
            filteredQueue.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3.5 hover:bg-[var(--bg-surface-hover)] transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 truncate text-[13.5px] font-semibold text-[var(--text-heading)]">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] font-mono tabular-nums mt-0.5">
                      <span>{item.workshopId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.sizeLabel}</span>
                      {item.status === 'Downloading' &&
                        itemTotalBytes(item) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatBytes(item.downloadedBytes ?? 0)} /{' '}
                              {formatBytes(itemTotalBytes(item))}
                            </span>
                          </>
                        )}
                      {item.status === 'Downloading' &&
                        etaMinutes(item) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {t('queue.etaMinutes', {
                                count: etaMinutes(item),
                              })}
                            </span>
                          </>
                        )}
                      {item.status === 'Downloading' && item.speedMbps && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--status-info)]">
                            {item.speedMbps}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {renderStatusLabel(item.status)}
                    {item.status === 'Queued' && (
                      <button
                        type="button"
                        disabled={Boolean(activeDownloadId)}
                        onClick={() => onStartItem(item.id)}
                        title={
                          activeDownloadId
                            ? t('queue.waitingForActive')
                            : t('queue.startNow')
                        }
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-elevated)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {item.status === 'Error' && (
                      <button
                        type="button"
                        onClick={() => onRetryItem(item.id)}
                        title={t('queue.retryDownload')}
                        className="p-1.5 rounded text-[var(--status-err)] hover:bg-[var(--bg-surface-elevated)] transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      title={
                        item.status === 'Downloading'
                          ? t('queue.cancelDownload')
                          : t('queue.removeFromQueue')
                      }
                      className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-surface-elevated)] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${getBarColor(
                        item.status
                      )}`}
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                    {item.progress}%
                  </span>
                </div>

                {item.status === 'Error' && item.errorMessage && (
                  <p className="mt-1.5 text-[11.5px] text-[var(--status-err)]">
                    {item.errorMessage}
                  </p>
                )}

                <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)] truncate">
                  → {item.targetFolder}
                </p>
              </div>
            ))
          )}
        </div>

        {/* Queue & Dependency Activity Log */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0">
          <div className="px-5 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--bg-surface)]">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-heading)]">
              <Terminal
                className="w-3.5 h-3.5 text-[var(--accent)]"
                aria-hidden="true"
              />
              {t('queue.logTitle')}
            </span>
            {queueLogs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {t('queue.clear')}
              </button>
            )}
          </div>
          <div className="max-h-32 overflow-y-auto px-5 py-2.5 space-y-1.5 font-mono text-[11px]">
            {queueLogs.length === 0 ? (
              <div className="text-[var(--text-muted)]">
                {t('queue.noLogEvents')}
              </div>
            ) : (
              queueLogs.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.level === 'warn'
                      ? 'text-[var(--status-warn)] leading-snug'
                      : 'text-[var(--text-secondary)] leading-snug'
                  }
                >
                  <span className="text-[var(--text-muted)] mr-2 tabular-nums">
                    [{entry.timestamp}]
                  </span>
                  <span>{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
