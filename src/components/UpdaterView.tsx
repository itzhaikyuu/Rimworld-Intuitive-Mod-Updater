import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  CheckCircle2,
  FolderOpen,
  ListChecks,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { UpdaterMod } from '../types/mods';
import { useTranslation } from '../i18n';
import { gameVersionLine, modCompat } from '../utils/modCompat';
import { readUiPrefs, writeUiPrefs } from '../utils/uiPrefs';
import { desktopApi } from '../utils/desktopApi';
import { ModContextMenu, ModContextTarget } from './ModContextMenu';
import { RestoreModModal } from './RestoreModModal';
import { LoadOrderCheckModal } from './LoadOrderCheckModal';

interface UpdaterViewProps {
  mods: UpdaterMod[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (visibleIds: string[]) => void;
  backupEnabled: boolean;
  onToggleBackup: (checked: boolean) => void;
  rimWorldFolder: string;
  onOpenRimWorldFolder: () => void;
  onManualUpdate: (ids: string[]) => void;
  /** packageId (lowercase) -> pinned version; those mods are never updated. */
  versionLocks: Record<string, string>;
  onDeleteMod: (mod: UpdaterMod) => Promise<void> | void;
  onReset: () => void;
  statusMessage: string;
  isUpdating: boolean;
  /** RimWorld version from Version.txt, e.g. "1.6.2610 rev1". */
  gameVersion: string;
  steamCmdPhase: 'idle' | 'checking' | 'downloading' | 'extracting' | 'ready' | 'error';
  steamCmdLabel: string;
  /** Right-click action: open the mod's Workshop page inside RIMU. */
  onOpenWorkshopInRimu?: (workshopId: string) => void;
  /** Right-click action: add the mod's update to the download queue. */
  onQueueWorkshopDownload?: (workshopId: string) => void;
  /** Right-click action: download the mod's update right now. */
  onDownloadWorkshopNow?: (workshopId: string) => void;
}

type SortKey =
  | 'folder'
  | 'modName'
  | 'localVersion'
  | 'steamVersion'
  | 'sizeMb'
  | 'updated';

export const UpdaterView: React.FC<UpdaterViewProps> = ({
  mods,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  backupEnabled,
  onToggleBackup,
  rimWorldFolder,
  onOpenRimWorldFolder,
  onManualUpdate,
  versionLocks,
  onDeleteMod,
  onReset,
  statusMessage,
  isUpdating,
  gameVersion,
  steamCmdPhase,
  steamCmdLabel,
  onOpenWorkshopInRimu,
  onQueueWorkshopDownload,
  onDownloadWorkshopNow,
}) => {
  const { t } = useTranslation();
  const gameLine = gameVersionLine(gameVersion);
  const [filterText, setFilterText] = useState('');
  // Sort and filter state is restored from the last session, so reopening RIMU
  // lands on the same view the user was working in.
  const [statusFilter, setStatusFilter] = useState<'all' | 'outdated' | 'current'>(
    () => readUiPrefs().updaterStatusFilter
  );
  const [sortKey, setSortKey] = useState<SortKey>(
    () => readUiPrefs().updaterSortKey
  );
  const [sortAsc, setSortAsc] = useState(() => readUiPrefs().updaterSortAsc);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ModContextTarget | null>(null);
  const [confirmUpdateAllOpen, setConfirmUpdateAllOpen] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<{
    folder: string;
    name: string;
  } | null>(null);
  const [loadOrderOpen, setLoadOrderOpen] = useState(false);

  useEffect(() => {
    writeUiPrefs({ updaterSortKey: sortKey, updaterSortAsc: sortAsc });
  }, [sortKey, sortAsc]);

  useEffect(() => {
    writeUiPrefs({ updaterStatusFilter: statusFilter });
  }, [statusFilter]);

  const filteredMods = useMemo(() => {
    const query = filterText.trim().toLowerCase();
    return mods
      .filter((mod) => {
        if (statusFilter === 'outdated' && !mod.needsUpdate) return false;
        if (statusFilter === 'current' && mod.needsUpdate) return false;
        if (!query) return true;
        return (
          mod.modName.toLowerCase().includes(query) ||
          mod.folder.toLowerCase().includes(query) ||
          mod.author.toLowerCase().includes(query) ||
          mod.packageId.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        let comparison = 0;
        if (sortKey === 'sizeMb') {
          comparison = a.sizeMb - b.sizeMb;
        } else {
          comparison = String(a[sortKey]).localeCompare(String(b[sortKey]));
        }
        return sortAsc ? comparison : -comparison;
      });
  }, [mods, filterText, statusFilter, sortKey, sortAsc]);

  const outdatedCount = mods.filter((m) => m.needsUpdate).length;
  const brokenCount = mods.filter((m) => m.brokenReason).length;
  // Version-locked mods are skipped by the update run, so they are not part of
  // the "update everything" count either.
  const updatableIds = mods
    .filter(
      (m) =>
        m.needsUpdate && !versionLocks[m.packageId.trim().toLowerCase()]
    )
    .map((m) => m.id);
  const visibleIds = filteredMods.map((m) => m.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const handleResetClick = () => {
    setFilterText('');
    setStatusFilter('all');
    onReset();
  };

  const handleUpdateClick = () => {
    // A selection means "update these"; an empty selection asks first, because
    // it would update every mod with an available update.
    if (selectedIds.length > 0) {
      onManualUpdate(selectedIds);
      return;
    }
    if (updatableIds.length > 0) setConfirmUpdateAllOpen(true);
  };

  const handleConfirmUpdateAll = () => {
    setConfirmUpdateAllOpen(false);
    onManualUpdate(updatableIds);
  };

  const handleConfirmDelete = async (mod: UpdaterMod) => {
    setDeletingId(mod.id);
    try {
      await onDeleteMod(mod);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  // Mods published for 1.7 are a common trap on a 1.6 install: warn, never
  // block. The user can still install anything they want.
  const olderGameWarning =
    gameLine === '1.6'
      ? t(
          'updater.olderGameWarning',
          'RimWorld 1.6 detected. Mods that do not declare 1.6 are marked in the list — RIMU still installs them if you choose to.'
        )
      : '';

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-canvas)]">
      {olderGameWarning && (
        <div className="px-4 lg:px-6 py-2 bg-[var(--status-warn)]/15 border-b border-[var(--status-warn)]/35 flex items-start gap-2 text-[12px] text-[var(--text-primary)]">
          <TriangleAlert
            className="w-4 h-4 shrink-0 text-[var(--status-warn)] mt-0.5"
            aria-hidden="true"
          />
          <span className="break-words">{olderGameWarning}</span>
        </div>
      )}
      {brokenCount > 0 && (
        <div className="px-4 lg:px-6 py-2 bg-[var(--status-err)]/12 border-b border-[var(--status-err)]/35 flex items-start gap-2 text-[12px] text-[var(--text-primary)]">
          <TriangleAlert
            className="w-4 h-4 shrink-0 text-[var(--status-err)] mt-0.5"
            aria-hidden="true"
          />
          <span className="break-words">
            {t('updater.brokenBanner', { count: brokenCount })}
          </span>
        </div>
      )}
      {/* Toolbar */}
      <div className="px-4 lg:px-6 py-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm min-w-[220px]">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={t('updater.filterPlaceholder', 'Filter by mod name, folder ID, or author...')}
              aria-label={t('updater.filterAria', 'Filter mods')}
              className="w-full pl-9 pr-8 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label={t('updater.clearFilterAria', 'Clear filter')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
            {(
              [
                { id: 'all', label: t('updater.allCount', { count: mods.length }) },
                {
                  id: 'outdated',
                  label: t('updater.updatesCount', { count: outdatedCount }),
                },
                {
                  id: 'current',
                  label: t('updater.currentCount', {
                    count: mods.length - outdatedCount,
                  }),
                },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setStatusFilter(btn.id)}
                className={`px-2.5 py-1 rounded text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                  statusFilter === btn.id
                    ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-secondary)] cursor-pointer select-none hover:border-[var(--border-strong)] transition-colors">
            <input
              type="checkbox"
              checked={backupEnabled}
              onChange={(e) => onToggleBackup(e.target.checked)}
              className="w-3.5 h-3.5 accent-[var(--accent)] rounded cursor-pointer"
            />
            <span className="whitespace-nowrap">{t('updater.backupUpdatedMods', 'Backup updated mods')}</span>
          </label>

          <button
            type="button"
            onClick={onOpenRimWorldFolder}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            {t('updater.openRimWorldFolder', 'Open RimWorld Folder')}
          </button>

          <button
            type="button"
            disabled={
              isUpdating || (selectedIds.length === 0 && updatableIds.length === 0)
            }
            onClick={handleUpdateClick}
            title={
              selectedIds.length > 0
                ? t('updater.updateSelected', { count: selectedIds.length })
                : t('updater.updateAllHint', { count: updatableIds.length })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[12.5px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('updater.update', 'Update')}
            {selectedIds.length > 0 && (
              <span className="tabular-nums">({selectedIds.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setLoadOrderOpen(true)}
            title={t(
              'updater.checkLoadOrderHint',
              'Find missing or switched-off dependencies, incompatible mods and version mismatches'
            )}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-secondary)] whitespace-nowrap transition-colors"
          >
            <ListChecks className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            {t('updater.checkLoadOrder', 'Check list')}
          </button>

          <button
            type="button"
            onClick={handleResetClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-secondary)] whitespace-nowrap transition-colors"
            title={t('updater.refreshHint', 'Refresh and rescan Mods folder')}
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            {t('updater.refresh', 'Refresh')}
          </button>
        </div>
      </div>

      {/* Updater Data Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse min-w-[900px]">
          <thead className="sticky top-0 z-10 bg-[var(--bg-topbar)] border-b border-[var(--border-subtle)] text-[12px] font-semibold text-[var(--text-muted)]">
            <tr>
              <th className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={() => onToggleSelectAll(visibleIds)}
                  aria-label={t(
                    'updater.selectAllAria',
                    'Select all visible mods'
                  )}
                  className="w-3.5 h-3.5 accent-[var(--accent)] rounded cursor-pointer"
                />
              </th>
              {(
                [
                  {
                    key: 'folder',
                    label: t('updater.folder', 'Folder'),
                    align: 'left',
                  },
                  {
                    key: 'modName',
                    label: t('updater.modName', 'Mod Name'),
                    align: 'left',
                  },
                  { key: 'localVersion', label: t('updater.localVersion', 'Local Version'), align: 'left' },
                  // Steam publishes an update time, not a version, so this
                  // column is a date and never the mod's own About.xml version.
                  { key: 'steamVersion', label: t('updater.steamUpdated', 'Steam Updated'), align: 'left' },
                  { key: 'sizeMb', label: t('updater.size', 'Size'), align: 'right' },
                  {
                    key: 'updated',
                    label: t('updater.updated', 'Updated'),
                    align: 'right',
                  },
                ] as const
              ).map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-2.5 whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(col.key)}
                    className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors"
                  >
                    <span>{col.label}</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" aria-hidden="true" />
                  </button>
                </th>
              ))}
              <th className="w-[104px] px-3 py-2.5 text-right whitespace-nowrap">
                {t('updater.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] text-[13px]">
            {filteredMods.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-6 py-16 text-center text-[var(--text-muted)]"
                >
                  {t('updater.noModsFound', { folder: rimWorldFolder })}
                </td>
              </tr>
            ) : (
              filteredMods.map((mod) => {
                const isSelected = selectedIds.includes(mod.id);
                const lockedAt = versionLocks[mod.packageId.trim().toLowerCase()];
                // A mod that does not declare the running game line can still
                // work, so this is a visible warning rather than a block.
                const compat = gameLine
                  ? modCompat(mod.supportedVersions, gameLine)
                  : null;
                const unsupportedOnThisGame =
                  compat && (compat.level === 'behind' || compat.level === 'newer')
                    ? compat
                    : null;
                return (
                  <tr
                    key={mod.id}
                    onClick={() => onToggleSelect(mod.id)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setContextMenu({
                        x: event.clientX,
                        y: event.clientY,
                        label: mod.modName,
                        folder: mod.folder,
                        workshopId: mod.workshopId,
                      });
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--bg-selected)]'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <td
                      className="px-4 py-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(mod.id)}
                        aria-label={t('updater.selectModAria', {
                          name: mod.modName,
                        })}
                        className="w-3.5 h-3.5 accent-[var(--accent)] rounded cursor-pointer"
                      />
                    </td>
                    <td className="max-w-[200px] px-4 py-2.5">
                      <div
                        className="truncate font-mono text-[12.5px] tabular-nums text-[var(--text-muted)]"
                        title={mod.folder}
                      >
                        {mod.folder}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="break-words font-medium text-[var(--text-heading)]">
                            {mod.modName}
                          </span>
                          <span className="ml-2 break-words text-[12px] text-[var(--text-muted)]">
                            · {mod.author}
                          </span>
                        </div>
                        {lockedAt ? (
                          <span
                            title={t('updater.pinnedHint', {
                              version: lockedAt,
                            })}
                            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--status-warn)] whitespace-nowrap shrink-0"
                          >
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            {t('updater.locked', { version: lockedAt })}
                          </span>
                        ) : mod.needsUpdate ? (
                          <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--status-warn)] whitespace-nowrap shrink-0">
                            <TriangleAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            {t('updater.updateAvailable', 'Update Available')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--status-ok)] whitespace-nowrap shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            {t('updater.upToDate', 'Up to Date')}
                          </span>
                        )}
                      </div>
                      {mod.brokenReason && (
                        <span
                          title={mod.brokenReason}
                          className="mt-1 flex items-start gap-1 text-[11px] font-medium text-[var(--status-err)]"
                        >
                          <TriangleAlert
                            className="w-3 h-3 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span className="break-words">
                            {t('updater.brokenWith', {
                              reason: mod.brokenReason,
                            })}
                          </span>
                        </span>
                      )}
                      {unsupportedOnThisGame && (
                        <span
                          title={unsupportedOnThisGame.warning}
                          className="mt-1 inline-flex items-start gap-1 text-[11px] font-medium text-[var(--status-warn)]"
                        >
                          <TriangleAlert
                            className="w-3 h-3 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span className="break-words">
                            {t('updater.notBuiltFor', {
                              version: gameLine,
                              declared: unsupportedOnThisGame.declared.join(
                                ', '
                              ),
                            })}
                          </span>
                        </span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-mono text-[12.5px] tabular-nums ${
                        mod.needsUpdate
                          ? 'text-[var(--status-warn)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {mod.localVersion || '—'}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-mono text-[12.5px] tabular-nums ${
                        mod.needsUpdate
                          ? 'text-[var(--status-info)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <span
                        title={
                          mod.steamVersion
                            ? t('updater.steamUpdatedHint', {
                                date: mod.steamVersion,
                              })
                            : t(
                                'updater.noSteamDate',
                                'No Steam Workshop update date for this mod yet.'
                              )
                        }
                      >
                        {mod.steamVersion || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                      {mod.downloadSize || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                      {mod.updated}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {confirmDeleteId === mod.id ? (
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="mr-1 max-w-[190px] text-right text-[10.5px] leading-snug text-[var(--status-warn)]"
                            title={t(
                              'updater.deleteHint',
                              'The folder is deleted from disk and its packageId is removed from ModsConfig.xml'
                            )}
                          >
                            {t('updater.deleteConfirm', {
                              folder: mod.folder,
                            })}
                          </span>
                          <button
                            type="button"
                            disabled={deletingId === mod.id}
                            onClick={() => void handleConfirmDelete(mod)}
                            title={t('updater.deleteWithLoadOrderHint', {
                              folder: mod.folder,
                            })}
                            className="px-2 py-1 rounded bg-[var(--danger)] hover:opacity-90 disabled:opacity-50 text-[11.5px] font-semibold text-white"
                          >
                            {deletingId === mod.id
                              ? t('updater.deleting', 'Deleting…')
                              : t('updater.delete', 'Delete')}
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === mod.id}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11.5px] font-medium text-[var(--text-primary)] disabled:opacity-50"
                          >
                            {t('common.cancel', 'Cancel')}
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(mod.id)}
                          title={t('updater.deleteRowHint', {
                            folder: mod.folder,
                          })}
                          aria-label={t('updater.deleteAria', {
                            name: mod.modName,
                          })}
                          className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void desktopApi.openModFolder(mod.folder)}
                        title={t('updater.openFolderHint', {
                          folder: mod.folder,
                        })}
                        aria-label={t('updater.openFolderAria', {
                          name: mod.modName,
                        })}
                        className="ml-1 p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Status Bar */}
      <footer className="px-4 lg:px-6 h-9 bg-[var(--bg-topbar)] border-t border-[var(--border-subtle)] flex items-center justify-between gap-4 text-[12px] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`font-medium truncate ${
              isUpdating ||
              steamCmdPhase === 'downloading' ||
              steamCmdPhase === 'extracting'
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {steamCmdPhase === 'checking' ||
            steamCmdPhase === 'downloading' ||
            steamCmdPhase === 'extracting'
              ? steamCmdLabel
              : statusMessage}
          </span>
          <span
            className={`hidden sm:inline-flex items-center gap-1 text-[11.5px] font-mono whitespace-nowrap ${
              steamCmdPhase === 'ready'
                ? 'text-[var(--status-ok)]'
                : steamCmdPhase === 'error'
                  ? 'text-[var(--status-err)]'
                  : 'text-[var(--text-muted)]'
            }`}
          >
            {t('updater.steamCmdStatus', { label: steamCmdLabel })}
          </span>
          {backupEnabled && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[var(--text-muted)] whitespace-nowrap">
              <ShieldCheck
                className="w-3.5 h-3.5 text-[var(--status-ok)]"
                aria-hidden="true"
              />
              {t('updater.backupsEnabled', 'Backups enabled')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-[var(--text-muted)] font-mono text-[11.5px] tabular-nums shrink-0">
          <span className="hidden md:inline truncate max-w-[340px]">
            {rimWorldFolder}
          </span>
          <span className="hidden md:inline" aria-hidden="true">
            ·
          </span>
          <span>
            {t('updater.footerCounts', {
              selected: selectedIds.length,
              outdated: outdatedCount,
            })}
          </span>
        </div>
      </footer>

      {confirmUpdateAllOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-all-title"
            className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl"
          >
            <h3
              id="update-all-title"
              className="break-words text-[14.5px] font-semibold text-[var(--text-heading)]"
            >
              {t('updater.confirmAllTitle', { count: updatableIds.length })}
            </h3>
            <p className="mt-1.5 text-[12.5px] text-[var(--text-muted)]">
              {t(
                'updater.confirmAllBody',
                'No mods are selected, so RIMU will update every mod that has a newer version. Mods pinned to a version stay as they are.'
              )}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmUpdateAllOpen(false)}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmUpdateAll}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                {t('updater.updateCount', { count: updatableIds.length })}
              </button>
            </div>
          </div>
        </div>
      )}

      <ModContextMenu
        target={contextMenu}
        onClose={() => setContextMenu(null)}
        onOpenFolder={(folder) => void desktopApi.openModFolder(folder)}
        onOpenWorkshop={onOpenWorkshopInRimu}
        onQueueDownload={onQueueWorkshopDownload}
        onDownloadNow={onDownloadWorkshopNow}
        onRestoreBackup={(folder) => {
          const mod = mods.find((entry) => entry.folder === folder);
          setRestoreTarget({ folder, name: mod?.modName ?? folder });
        }}
      />

      <RestoreModModal
        isOpen={restoreTarget !== null}
        modFolder={restoreTarget?.folder ?? ''}
        modName={restoreTarget?.name ?? ''}
        onClose={() => setRestoreTarget(null)}
        onRestored={() => {
          setRestoreTarget(null);
          onReset();
        }}
      />

      <LoadOrderCheckModal
        isOpen={loadOrderOpen}
        onClose={() => setLoadOrderOpen(false)}
      />
    </div>
  );
};
