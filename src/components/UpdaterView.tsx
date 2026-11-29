import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  CheckCircle2,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  TriangleAlert,
  X,
} from 'lucide-react';
import { UpdaterMod } from '../types/mods';
import { useTranslation } from '../i18n';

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
  onReset: () => void;
  statusMessage: string;
  isUpdating: boolean;
  steamCmdPhase: 'idle' | 'checking' | 'downloading' | 'extracting' | 'ready' | 'error';
  steamCmdLabel: string;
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
  onReset,
  statusMessage,
  isUpdating,
  steamCmdPhase,
  steamCmdLabel,
}) => {
  const { t } = useTranslation();
  const [filterText, setFilterText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'outdated' | 'current'>(
    'all'
  );
  const [sortKey, setSortKey] = useState<SortKey>('modName');
  const [sortAsc, setSortAsc] = useState(true);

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

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-canvas)]">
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
              aria-label="Filter mods"
              className="w-full pl-9 pr-8 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
            {(
              [
                { id: 'all', label: `All (${mods.length})` },
                { id: 'outdated', label: `Updates (${outdatedCount})` },
                { id: 'current', label: `Current (${mods.length - outdatedCount})` },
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
            disabled={isUpdating}
            onClick={() =>
              onManualUpdate(
                selectedIds.length > 0
                  ? selectedIds
                  : mods.filter((m) => m.needsUpdate).map((m) => m.id)
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[12.5px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('updater.manualUpdate', 'Manual Update')}
            {selectedIds.length > 0 && (
              <span className="tabular-nums">({selectedIds.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={handleResetClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-secondary)] whitespace-nowrap transition-colors"
            title="Refresh and rescan Mods folder"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            {t('updater.refresh', 'Refresh')}
          </button>
        </div>
      </div>

      {/* Updater Data Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead className="sticky top-0 z-10 bg-[var(--bg-topbar)] border-b border-[var(--border-subtle)] text-[12px] font-semibold text-[var(--text-muted)]">
            <tr>
              <th className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={() => onToggleSelectAll(visibleIds)}
                  aria-label="Select all visible mods"
                  className="w-3.5 h-3.5 accent-[var(--accent)] rounded cursor-pointer"
                />
              </th>
              {(
                [
                  { key: 'folder', label: 'Folder', align: 'left' },
                  { key: 'modName', label: 'Mod Name', align: 'left' },
                  { key: 'localVersion', label: t('updater.localVersion', 'Local Version'), align: 'left' },
                  { key: 'steamVersion', label: t('updater.steamVersion', 'Steam Version'), align: 'left' },
                  { key: 'sizeMb', label: t('updater.downloadSize', 'Download Size'), align: 'right' },
                  { key: 'updated', label: 'Updated', align: 'right' },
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
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] text-[13px]">
            {filteredMods.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-16 text-center text-[var(--text-muted)]"
                >
                  No mods found in <span className="font-mono">{rimWorldFolder}</span>.
                </td>
              </tr>
            ) : (
              filteredMods.map((mod) => {
                const isSelected = selectedIds.includes(mod.id);
                return (
                  <tr
                    key={mod.id}
                    onClick={() => onToggleSelect(mod.id)}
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
                        aria-label={`Select ${mod.modName}`}
                        className="w-3.5 h-3.5 accent-[var(--accent)] rounded cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12.5px] tabular-nums text-[var(--text-muted)]">
                      {mod.folder}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="font-medium text-[var(--text-heading)]">
                            {mod.modName}
                          </span>
                          <span className="ml-2 text-[12px] text-[var(--text-muted)]">
                            · {mod.author}
                          </span>
                        </div>
                        {mod.needsUpdate ? (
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
                    </td>
                    <td
                      className={`px-4 py-2.5 font-mono text-[12.5px] tabular-nums ${
                        mod.needsUpdate
                          ? 'text-[var(--status-warn)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {mod.localVersion}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-mono text-[12.5px] tabular-nums ${
                        mod.needsUpdate
                          ? 'text-[var(--status-info)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {mod.steamVersion}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                      {mod.downloadSize}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                      {mod.updated}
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
            · SteamCMD: {steamCmdLabel}
          </span>
          {backupEnabled && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[var(--text-muted)] whitespace-nowrap">
              <ShieldCheck
                className="w-3.5 h-3.5 text-[var(--status-ok)]"
                aria-hidden="true"
              />
              Backups enabled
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
            {selectedIds.length} selected · {outdatedCount} outdated
          </span>
        </div>
      </footer>
    </div>
  );
};
