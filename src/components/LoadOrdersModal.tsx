import React, { useEffect, useState } from 'react';
import { Bookmark, History, Trash2, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { desktopApi } from '../utils/desktopApi';
import { summarizeOrderDiff } from '../utils/orderDiff';
import type { LoadOrderHistoryEntry, SavedLoadOrder } from '../types/mods';

interface LoadOrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The active list right now, which is what Save snapshots. */
  activeOrder: string[];
  /** Applies a snapshot; the same writer the undo stack uses. */
  onApply: (ids: string[]) => void | Promise<void>;
}

/**
 * Named snapshots of the active load order for this instance. Only the order
 * is stored: mods stay where they are, so applying a snapshot never downloads
 * or deletes anything.
 */
export const LoadOrdersModal: React.FC<LoadOrdersModalProps> = ({
  isOpen,
  onClose,
  activeOrder,
  onApply,
}) => {
  const { t } = useTranslation();
  const [orders, setOrders] = useState<SavedLoadOrder[]>([]);
  const [history, setHistory] = useState<LoadOrderHistoryEntry[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setNotice(null);
    setError(null);
    desktopApi
      .listLoadOrders()
      .then((list) => {
        if (!cancelled) setOrders(list);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    desktopApi
      .listLoadOrderHistory()
      .then((list) => {
        if (!cancelled) setHistory(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const list = await desktopApi.saveLoadOrder({ name, ids: activeOrder });
      setOrders(list);
      setName('');
      setNotice(t('loadOrders.saved', 'Snapshot saved.'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    try {
      setOrders(await desktopApi.deleteLoadOrder(id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const applyIds = async (ids: string[]) => {
    setError(null);
    try {
      await onApply(ids);
      setNotice(t('loadOrders.applied', 'Load order applied.'));
      // Restoring writes ModsConfig.xml, which records a new snapshot.
      desktopApi
        .listLoadOrderHistory()
        .then(setHistory)
        .catch(() => {});
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="load-orders-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="flex items-start gap-2.5">
            <Bookmark
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
            <div>
              <h2
                id="load-orders-title"
                className="text-[14.5px] font-semibold text-[var(--text-heading)]"
              >
                {t('loadOrders.title', 'Saved load orders')}
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                {t(
                  'loadOrders.subtitle',
                  'Snapshots of this instance’s active list. Applying one rewrites ModsConfig.xml.'
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {t('loadOrders.current', { count: activeOrder.length })} ·{' '}
                {t('loadOrders.count', { count: orders.length })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('loadOrders.closeAria', 'Close saved load orders')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('loadOrders.namePlaceholder', 'Name for this snapshot')}
            className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-inset)] px-3 py-1.5 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy || activeOrder.length === 0}
            className="rounded bg-[var(--accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {t('loadOrders.save', 'Save current')}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {error && (
            <p className="px-5 py-3 text-[12px] text-[var(--status-err)]">{error}</p>
          )}
          {notice && (
            <p className="px-5 py-3 text-[12px] text-[var(--status-ok)]">{notice}</p>
          )}

          {orders.length === 0 ? (
            <p className="px-5 py-8 text-center text-[12px] text-[var(--text-muted)]">
              {t('loadOrders.empty', 'No saved orders in this instance yet.')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {orders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center gap-2 px-5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium text-[var(--text-heading)]">
                      {order.name}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {t('loadOrders.mods', { count: order.ids.length })} ·{' '}
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void applyIds(order.ids)}
                    className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                  >
                    {t('loadOrders.apply', 'Apply')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(order.id)}
                    aria-label={t('loadOrders.deleteAria', {
                      name: order.name,
                    })}
                    className="rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--status-err)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-inset)]/40 px-5 py-3">
            <div className="flex items-start gap-2">
              <History
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-[var(--text-heading)]">
                  {t('loadOrders.historyTitle', 'Load order history')}
                </p>
                <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                  {t(
                    'loadOrders.historySubtitle',
                    'Every change to ModsConfig.xml is kept here, the last 30. Restoring writes the order straight to the file.'
                  )}
                </p>
              </div>
            </div>

            {history.length === 0 ? (
              <p className="px-5 py-4 text-center text-[12px] text-[var(--text-muted)]">
                {t(
                  'loadOrders.historyEmpty',
                  'No changes recorded yet. They appear after the next edit.'
                )}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--border-subtle)] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {history.map((entry) => {
                  const diff = summarizeOrderDiff(entry.ids, activeOrder);
                  return (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center gap-2 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] tabular-nums text-[var(--text-heading)]">
                          {new Date(entry.createdAt).toLocaleString()}
                        </p>
                        <p className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-[var(--text-muted)]">
                          <span>
                            {t('loadOrders.historyMods', {
                              count: entry.ids.length,
                            })}
                          </span>
                          {diff.added > 0 && (
                            <span className="text-[var(--status-ok)]">+{diff.added}</span>
                          )}
                          {diff.removed > 0 && (
                            <span className="text-[var(--status-err)]">−{diff.removed}</span>
                          )}
                          {diff.orderChanged && (
                            <span>
                              {t('loadOrders.historyOrderChanged', 'different order')}
                            </span>
                          )}
                          {diff.identical && (
                            <span>
                              {t('loadOrders.historySame', 'same as now')}
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void applyIds(entry.ids)}
                        className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                      >
                        {t('loadOrders.historyRestore', 'Restore')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoadOrdersModal;
