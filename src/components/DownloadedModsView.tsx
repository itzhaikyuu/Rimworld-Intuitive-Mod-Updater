import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  CheckCircle2,
  FileArchive,
  Folder,
  FolderOpen,
  GitBranch,
  ListChecks,
  ListOrdered,
  PanelRight,
  Power,
  RefreshCw,
  Check,
  Search,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { DownloadedMod } from '../types/mods';
import { LoadOrderCheckModal } from './LoadOrderCheckModal';
import { ModContextMenu, ModContextTarget } from './ModContextMenu';
import { RestoreModModal } from './RestoreModModal';
import { useTranslation } from '../i18n';
import { gameVersionLine, modCompat } from '../utils/modCompat';
import {
  INSTALLED_SORT_FIELDS,
  InstalledSortKey,
  loadOrderRanks,
  sortModsByKey,
  sortModsForDisplay,
} from '../utils/sortInstalledMods';
import { readUiPrefs, writeUiPrefs } from '../utils/uiPrefs';
import { desktopApi } from '../utils/desktopApi';

interface DownloadedModsViewProps {
  mods: DownloadedMod[];
  activeOrder: string[];
  targetFolder: string;
  onRefresh: () => void | Promise<void>;
  onToggleEnabled: (id: string) => void;
  onRemoveMod: (id: string) => void | Promise<void>;
  onSortMods: () => void | Promise<void>;
  onOpenInstall: (tab: 'github' | 'file') => void;
  /** RimWorld version from Version.txt, e.g. "1.7.2610 rev1". */
  gameVersion: string;
  /** packageId (lowercase) -> version the user pinned. */
  versionLocks: Record<string, string>;
  hideOlderWarnings: boolean;
  onToggleHideOlderWarnings: (hide: boolean) => void;
  onSetVersionLock: (packageId: string, version: string) => void | Promise<void>;
  /** Right-click action: open the mod's Workshop page inside RIMU. */
  onOpenWorkshopInRimu?: (workshopId: string) => void;
  /** Right-click action: add the mod to the download queue. */
  onQueueWorkshopDownload?: (workshopId: string) => void;
  /** Right-click action: download the mod right now, queue or not. */
  onDownloadWorkshopNow?: (workshopId: string) => void;
}

export const DownloadedModsView: React.FC<DownloadedModsViewProps> = ({
  mods,
  activeOrder,
  targetFolder,
  onRefresh,
  onToggleEnabled,
  onRemoveMod,
  onSortMods,
  onOpenInstall,
  gameVersion,
  versionLocks,
  hideOlderWarnings,
  onToggleHideOlderWarnings,
  onSetVersionLock,
  onOpenWorkshopInRimu,
  onQueueWorkshopDownload,
  onDownloadWorkshopNow,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [selectedModId, setSelectedModId] = useState<string>(mods[0]?.id ?? '');
  const [showInspector, setShowInspector] = useState(false);
  const [filterMode, setFilterMode] = useState<
    'all' | 'enabled' | 'disabled' | 'warnings'
  >('all');
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ModContextTarget | null>(null);
  const [loadOrderOpen, setLoadOrderOpen] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<{
    folder: string;
    name: string;
  } | null>(null);
  // Restored from the last session so the table opens with the same ordering.
  const [sortKey, setSortKey] = useState<InstalledSortKey>(
    () => readUiPrefs().installedSortKey
  );
  const [sortAsc, setSortAsc] = useState(
    () => readUiPrefs().installedSortAsc
  );
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  useEffect(() => {
    writeUiPrefs({ installedSortKey: sortKey, installedSortAsc: sortAsc });
  }, [sortKey, sortAsc]);

  const orderedMods = useMemo(
    () => sortModsForDisplay(mods, activeOrder),
    [mods, activeOrder]
  );
  const loadOrderNumber = useMemo(
    () => loadOrderRanks(activeOrder),
    [activeOrder]
  );

  const gameLine = gameVersionLine(gameVersion);
  const compatByModId = useMemo(() => {
    const map = new Map(
      mods.map((mod) => [
        mod.id,
        // Core ships with the game itself, so its About.xml says nothing about
        // versions and it never needs a badge or a compatibility warning.
        mod.isCore
          ? modCompat([], gameLine || undefined)
          : modCompat(mod.supportedVersions, gameLine || undefined),
      ])
    );
    return map;
  }, [mods, gameLine]);

  // A one-line-behind mod is only "warned about" while the user wants that.
  const isWarned = (mod: DownloadedMod) => {
    const compat = compatByModId.get(mod.id);
    if (!compat) return false;
    if (compat.level === 'newer') return true;
    return compat.level === 'behind' && !hideOlderWarnings;
  };
  const warnedCount = orderedMods.filter(isWarned).length;
  const brokenCount = orderedMods.filter((mod) => mod.brokenReason).length;
  const hasOlderMods = orderedMods.some(
    (mod) => compatByModId.get(mod.id)?.level === 'behind'
  );

  const filteredMods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedMods.filter((mod) => {
      if (filterMode === 'enabled' && !mod.enabled) return false;
      if (filterMode === 'disabled' && mod.enabled) return false;
      if (filterMode === 'warnings' && !isWarned(mod)) return false;
      if (!q) return true;
      return (
        mod.name.toLowerCase().includes(q) ||
        mod.packageId.toLowerCase().includes(q) ||
        mod.folder.toLowerCase().includes(q) ||
        mod.author.toLowerCase().includes(q)
      );
    });
  }, [orderedMods, search, filterMode, hideOlderWarnings, compatByModId]);

  const visibleMods = useMemo(
    () => sortModsByKey(filteredMods, sortKey, sortAsc),
    [filteredMods, sortKey, sortAsc]
  );
  const sortLabel =
    INSTALLED_SORT_FIELDS.find((f) => f.key === sortKey)?.label ?? 'Load order';

  const activeMod =
    mods.find((m) => m.id === selectedModId) ?? visibleMods[0] ?? null;

  const enabledCount = mods.filter((m) => m.enabled).length;

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-canvas)]">
      {/* Toolbar */}
      <div className="flex flex-col gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                'downloaded.searchPlaceholder',
                'Filter downloaded mods or PackageId...'
              )}
              className="w-full pl-9 pr-3 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
            {(
              [
                {
                  id: 'all',
                  label: t('downloaded.filterAll', { count: mods.length }),
                },
                {
                  id: 'enabled',
                  label: t('downloaded.filterActive', { count: enabledCount }),
                },
                {
                  id: 'disabled',
                  label: t('downloaded.filterDisabled', {
                    count: mods.length - enabledCount,
                  }),
                },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterMode(btn.id)}
                className={`px-2.5 py-1 rounded text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                  filterMode === btn.id
                    ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-heading)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {btn.label}
              </button>
            ))}
            {warnedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setFilterMode(filterMode === 'warnings' ? 'all' : 'warnings')
                }
                aria-pressed={filterMode === 'warnings'}
                title={t(
                  'downloaded.filterWarningsTitle',
                  'Show only mods built for a different RimWorld version'
                )}
                className={`px-2.5 py-1 rounded text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors inline-flex items-center gap-1 ${
                  filterMode === 'warnings'
                    ? 'bg-[var(--status-warn)]/15 text-[var(--status-warn)]'
                    : 'text-[var(--status-warn)] hover:text-[var(--text-primary)]'
                }`}
              >
                <TriangleAlert className="w-3 h-3" aria-hidden="true" />
                {t('downloaded.filterWarnings', { count: warnedCount })}
              </button>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setSortMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={sortMenuOpen}
              title={t(
                'downloaded.sortButtonTitle',
                'Choose how the installed mods are sorted'
              )}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <ArrowDownUp className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              {t('downloaded.sortLabel', { label: sortLabel })}
              <span aria-hidden="true" className="text-[var(--text-muted)]">
                {sortAsc ? '\u2191' : '\u2193'}
              </span>
            </button>
            {sortMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setSortMenuOpen(false)}
                />
                <div
                  role="menu"
                  aria-label={t('downloaded.sortMenuAria', 'Sort installed mods')}
                  className="absolute left-0 top-full z-50 mt-1 w-52 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] py-1 shadow-2xl"
                >
                  {INSTALLED_SORT_FIELDS.map((field) => (
                    <button
                      key={field.key}
                      type="button"
                      role="menuitemradio"
                      aria-checked={sortKey === field.key}
                      onClick={() => {
                        if (sortKey === field.key) {
                          setSortAsc((v) => !v);
                        } else {
                          setSortKey(field.key);
                          setSortAsc(true);
                        }
                        setSortMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-selected)]"
                    >
                      <span>{field.label}</span>
                      {sortKey === field.key && (
                        <Check
                          className="h-3.5 w-3.5 text-[var(--accent)]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ))}
                  <div className="my-1 border-t border-[var(--border-subtle)]" />
                  <button
                    type="button"
                    onClick={() => {
                      setSortAsc((v) => !v);
                      setSortMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-selected)]"
                  >
                    <span>{t('downloaded.reverseOrder', 'Reverse order')}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {sortAsc ? 'A \u2192 Z' : 'Z \u2192 A'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>

          {hasOlderMods && (
            <label
              className="inline-flex items-center gap-2 text-[11.5px] text-[var(--text-muted)] cursor-pointer select-none whitespace-nowrap"
              title={t('downloaded.hideWarningsTitle', { version: gameLine })}
            >
              <input
                type="checkbox"
                checked={hideOlderWarnings}
                onChange={(e) => onToggleHideOlderWarnings(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--status-warn)] cursor-pointer"
              />
              {t('downloaded.hideWarnings', 'Hide Version Warning')}
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 basis-[240px] items-center gap-2 font-mono text-[12px] text-[var(--text-muted)]">
            <Folder
              className="w-3.5 h-3.5 text-[var(--accent)] shrink-0"
              aria-hidden="true"
            />
            <span className="truncate" title={targetFolder}>
              {targetFolder}
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (refreshing) return;
              setRefreshing(true);
              try {
                await onRefresh();
              } finally {
                setRefreshing(false);
              }
            }}
            disabled={refreshing}
            title={t(
              'downloaded.refreshTitle',
              'Rescan the mods folder and ModsConfig.xml'
            )}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0 disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('downloaded.refresh', 'Refresh')}
          </button>
          <button
            type="button"
            onClick={() => void onSortMods()}
            title={t(
              'downloaded.sortLoadOrderTitle',
              'Sort the active mod list by load order'
            )}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
          >
            <ListOrdered
              className="w-3.5 h-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            {t('downloaded.sortLoadOrder', 'Sort Load Order')}
          </button>
          <button
            type="button"
            onClick={() => setLoadOrderOpen(true)}
            title={t(
              'updater.checkLoadOrderHint',
              'Find missing or switched-off dependencies, incompatible mods and version mismatches'
            )}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
          >
            <ListChecks
              className="w-3.5 h-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            {t('updater.checkLoadOrder', 'Check list')}
          </button>
          <button
            type="button"
            onClick={() => onOpenInstall('github')}
            title={t(
              'downloaded.fromGithubTitle',
              'Clone a mod from a GitHub repository'
            )}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
          >
            <GitBranch className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            {t('downloaded.fromGithub', 'From GitHub')}
          </button>
          <button
            type="button"
            onClick={() => onOpenInstall('file')}
            title={t(
              'downloaded.fromFileTitle',
              'Install a mod from an archive or folder'
            )}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
          >
            <FileArchive className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            {t('downloaded.fromFile', 'From file')}
          </button>
          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            aria-pressed={showInspector}
            title={
              showInspector
                ? t('downloaded.detailsToggleHide', 'Hide details panel')
                : t('downloaded.detailsToggleShow', 'Show details panel')
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium transition-colors shrink-0 ${
              showInspector
                ? 'bg-[var(--bg-selected)] border-[var(--accent)]/50 text-[var(--accent)]'
                : 'bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" aria-hidden="true" />
            {t('downloaded.details', 'Details')}
          </button>
        </div>
      </div>

      {brokenCount > 0 && (
        <div className="flex items-start gap-2 border-b border-[var(--border-subtle)] bg-[var(--status-err)]/10 px-4 lg:px-6 py-2 text-[11.5px] leading-snug text-[var(--text-secondary)]">
          <TriangleAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-err)]"
            aria-hidden="true"
          />
          <span>{t('downloaded.brokenBanner', { count: brokenCount })}</span>
        </div>
      )}
      {warnedCount > 0 && (
        <div className="flex items-start gap-2 border-b border-[var(--border-subtle)] bg-[var(--status-warn)]/8 px-4 lg:px-6 py-2 text-[11.5px] leading-snug text-[var(--text-secondary)]">
          <TriangleAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
            aria-hidden="true"
          />
          <span>
            {t('downloaded.versionBanner', {
              count: warnedCount,
              version: gameLine || t('downloaded.thisInstall', 'this install'),
            })}
          </span>
        </div>
      )}

      {/* Main Split View */}
      <div
        className={`flex-1 min-h-0 grid grid-cols-1 ${
          showInspector ? 'lg:grid-cols-3' : ''
        }`}
      >
        <div
          className={`overflow-y-auto border-b lg:border-b-0 border-[var(--border-subtle)] ${
            showInspector ? 'lg:col-span-2 lg:border-r' : ''
          }`}
        >
          {visibleMods.length === 0 ? (
            <div className="px-6 py-16 text-center text-[var(--text-muted)]">
              {t('downloaded.emptyFolder', { folder: targetFolder })}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {visibleMods.map((mod) => {
                const isSelected = activeMod?.id === mod.id;
                const loadOrderPosition = loadOrderNumber.get(
                  mod.packageId.trim().toLowerCase()
                );
                const compat = compatByModId.get(mod.id);
                const lockVersion =
                  versionLocks[mod.packageId.trim().toLowerCase()];
                const showCompatBadge =
                  Boolean(compat?.latest) &&
                  !(compat?.level === 'behind' && hideOlderWarnings);
                return (
                  <div
                    key={mod.id}
                    onClick={() => setSelectedModId(mod.id)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setContextMenu({
                        x: event.clientX,
                        y: event.clientY,
                        label: mod.name,
                        folder: mod.folder,
                        workshopId: mod.workshopId,
                      });
                    }}
                    className={`px-5 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--bg-selected)]'
                        : 'hover:bg-[var(--bg-surface-hover)]'
                    } ${
                      mod.isDlc
                        ? 'shadow-[inset_2px_0_0_var(--accent)]'
                        : mod.isCore
                          ? 'shadow-[inset_2px_0_0_var(--border-strong)]'
                          : ''
                    }`}
                  >
                    <span
                      title={
                        loadOrderPosition
                          ? t('downloaded.loadOrderTitle', {
                              position: loadOrderPosition,
                            })
                          : t('downloaded.notInModsConfig', 'Not in ModsConfig.xml')
                      }
                      className={`w-9 shrink-0 text-right font-mono text-[12px] tabular-nums ${
                        loadOrderPosition
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {loadOrderPosition ?? '—'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 truncate text-[13.5px] font-semibold text-[var(--text-heading)]">
                          {mod.name}
                        </span>
                        {mod.isCore && (
                          <span className="px-1.5 py-0.5 rounded border border-[var(--border-strong)] text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)] shrink-0">
                            {t('downloaded.badgeCore', 'Core')}
                          </span>
                        )}
                        {mod.brokenReason && (
                          <span
                            title={mod.brokenReason}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--status-err)]/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--status-err)]"
                          >
                            <TriangleAlert
                              className="w-3 h-3"
                              aria-hidden="true"
                            />
                            {t('downloaded.badgeBroken', 'Broken')}
                          </span>
                        )}
                        {mod.isDlc && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--accent)]/15 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent)] shrink-0">
                            {t('downloaded.badgeDlc', 'DLC')}
                          </span>
                        )}
                        <span className="text-[12px] text-[var(--text-muted)] font-mono tabular-nums">
                          v{mod.version}
                        </span>
                        {showCompatBadge && (
                          <span
                            title={
                              compat?.warning ||
                              t('downloaded.compatTitle', {
                                version: compat?.latest ?? '',
                              })
                            }
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase tracking-wide shrink-0 tabular-nums ${
                              compat?.level === 'behind'
                                ? 'border-[var(--status-warn)]/50 bg-[var(--status-warn)]/10 text-[var(--status-warn)]'
                                : compat?.level === 'newer'
                                  ? 'border-[var(--status-info)]/50 bg-[var(--status-info)]/10 text-[var(--status-info)]'
                                  : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                            }`}
                          >
                            {compat?.latest}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] font-mono mt-0.5">
                        <span>{mod.packageId}</span>
                        <span aria-hidden="true">·</span>
                        <span>/{mod.folder}</span>
                        <span aria-hidden="true">·</span>
                        <span>{mod.sizeLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{mod.source}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {confirmDeleteId === mod.id ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-[11.5px] font-semibold text-[var(--status-err)]">
                            {t('downloaded.deleteConfirmTitle', {
                              folder: mod.folder,
                            })}
                          </span>
                          <span className="max-w-[240px] text-right text-[10.5px] leading-snug text-[var(--text-muted)]">
                            {t(
                              'downloaded.deleteConfirmBody',
                              'Removes the folder and its ModsConfig.xml entry. This cannot be undone.'
                            )}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void onRemoveMod(mod.id);
                              }}
                              className="rounded bg-[var(--status-err)] px-2 py-1 text-[11.5px] font-semibold text-white hover:opacity-90"
                            >
                              {t('downloaded.deleteFolder', 'Delete folder')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                            >
                              {t('downloaded.cancel', 'Cancel')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                      {!mod.isDlc && !mod.isCore && (
                        <select
                          value={lockVersion ?? ''}
                          onChange={(e) =>
                            void onSetVersionLock(mod.packageId, e.target.value)
                          }
                          disabled={!mod.version}
                          aria-label={t('downloaded.updatePolicyAria', {
                            name: mod.name,
                          })}
                          title={
                            lockVersion
                              ? t('downloaded.pinnedTitle', {
                                  version: lockVersion,
                                })
                              : t(
                                  'downloaded.unpinnedTitle',
                                  'Updates may change this mod version'
                                )
                          }
                          className={`rounded border bg-[var(--bg-surface-elevated)] px-1.5 py-1 text-[11px] ${
                            lockVersion
                              ? 'border-[var(--status-warn)]/60 text-[var(--status-warn)]'
                              : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          <option value="">
                            {t('downloaded.updatesOn', 'Updates on')}
                          </option>
                          <option value={mod.version}>
                            {t('downloaded.lockVersion', {
                              version: mod.version,
                            })}
                          </option>
                          {lockVersion && lockVersion !== mod.version && (
                            <option value={lockVersion}>
                              {t('downloaded.lockedVersion', {
                                version: lockVersion,
                              })}
                            </option>
                          )}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => onToggleEnabled(mod.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium transition-colors ${
                          mod.enabled
                            ? 'bg-[var(--bg-selected)] border-[var(--status-ok)]/50 text-[var(--status-ok)]'
                            : 'bg-[var(--bg-surface-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Power className="w-3 h-3" aria-hidden="true" />
                        {mod.enabled
                          ? t('downloaded.enabled', 'Enabled')
                          : t('downloaded.disabled', 'Disabled')}
                      </button>

                      <button
                        type="button"
                        onClick={() => void desktopApi.openModFolder(mod.folder)}
                        title={t('downloaded.openInExplorerTitle', {
                          folder: mod.folder,
                        })}
                        aria-label={t('downloaded.openFolderAria', {
                          name: mod.name,
                        })}
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>

                      {!mod.isDlc && !mod.isCore && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(mod.id)}
                        title={t('downloaded.deleteTitle', {
                          folder: mod.folder,
                        })}
                        aria-label={t('downloaded.deleteAria', {
                          folder: mod.folder,
                        })}
                        className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspector Panel */}
        {showInspector && (
        <div className="p-5 bg-[var(--bg-topbar)] overflow-y-auto">
          {activeMod ? (
            <div className="space-y-4">
              <div>
                <div className="text-[11.5px] font-mono text-[var(--accent)]">
                  About/About.xml
                </div>
                <h3 className="break-words font-display text-[17px] font-semibold text-[var(--text-heading)] mt-1">
                  {activeMod.name}
                </h3>
                <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
                  {t('downloaded.inspectorAuthor', {
                    author: activeMod.author,
                    date: activeMod.installedAt,
                  })}
                </p>
              </div>

              {(() => {
                const compat = modCompat(
                  activeMod.supportedVersions,
                  gameVersion || undefined
                );
                if (!compat.warning) return null;
                if (compat.level === 'behind' && hideOlderWarnings) return null;
                return (
                  <p
                    className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-[12px] leading-snug ${
                      compat.level === 'newer'
                        ? 'border-[var(--status-info)]/50 bg-[var(--status-info)]/10 text-[var(--status-info)]'
                        : 'border-[var(--status-warn)]/50 bg-[var(--status-warn)]/10 text-[var(--status-warn)]'
                    }`}
                  >
                    <TriangleAlert
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    {compat.warning}
                  </p>
                );
              })()}

              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                {activeMod.description}
              </p>

              <dl className="p-3.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2 text-[12px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">
                    {t('downloaded.packageId', 'PackageId')}
                  </dt>
                  <dd className="font-mono text-[var(--text-primary)] truncate">
                    {activeMod.packageId}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">
                    {t('downloaded.folder', 'Folder')}
                  </dt>
                  <dd className="font-mono text-[var(--text-primary)]">
                    {activeMod.folder}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">
                    {t('downloaded.newestSupport', 'Newest support')}
                  </dt>
                  <dd
                    className="font-mono text-[var(--text-primary)] text-right"
                    title={
                      activeMod.supportedVersions.length > 0
                        ? t('downloaded.declares', {
                            versions: activeMod.supportedVersions.join(', '),
                          })
                        : t(
                            'downloaded.noSupportedVersions',
                            'No supportedVersions in About.xml'
                          )
                    }
                  >
                    {modCompat(
                      activeMod.isCore ? [] : activeMod.supportedVersions,
                      gameVersion || undefined
                    ).latest || t('downloaded.notDeclared', 'not declared')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">
                    {t('downloaded.gameVersionLabel', 'Game version')}
                  </dt>
                  <dd className="font-mono text-[var(--text-primary)]">
                    {gameVersion || t('downloaded.unknown', 'unknown')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">
                    {t('downloaded.updatesLabel', 'Updates')}
                  </dt>
                  <dd className="text-right">
                    {versionLocks[activeMod.packageId.trim().toLowerCase()]
                      ? t('downloaded.lockedAt', {
                          version:
                            versionLocks[
                              activeMod.packageId.trim().toLowerCase()
                            ],
                        })
                      : t(
                          'downloaded.followInstalled',
                          'Follow the installed version'
                        )}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">
                    {t('downloaded.loadState', 'Load State')}
                  </dt>
                  <dd
                    className={`inline-flex items-center gap-1 ${
                      activeMod.enabled
                        ? 'text-[var(--status-ok)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {activeMod.enabled ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {activeMod.enabled
                      ? t(
                          'downloaded.activeInConfig',
                          'Active in ModsConfig.xml'
                        )
                      : t(
                          'downloaded.disabledInConfig',
                          'Disabled in ModsConfig.xml'
                        )}
                  </dd>
                </div>
              </dl>

              <div>
                <div className="text-[12px] font-medium text-[var(--text-muted)] mb-1.5">
                  {t('downloaded.dependencies', 'Dependencies')}
                </div>
                {activeMod.dependencies.length === 0 ? (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    {t(
                      'downloaded.noDependencies',
                      'No external mod dependencies declared.'
                    )}
                  </p>
                ) : (
                  <div className="space-y-1">
                    {activeMod.dependencies.map((dep) => (
                      <div
                        key={dep}
                        className="px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[11.5px] text-[var(--text-secondary)]"
                      >
                        {dep}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-[13px] text-[var(--text-muted)]">
              {t(
                'downloaded.selectMod',
                'Select a mod to inspect its About.xml manifest.'
              )}
            </div>
          )}
        </div>
        )}
      </div>

      <ModContextMenu
        target={contextMenu}
        onClose={() => setContextMenu(null)}
        onOpenFolder={(folder) => void desktopApi.openModFolder(folder)}
        onOpenWorkshop={onOpenWorkshopInRimu}
        onQueueDownload={onQueueWorkshopDownload}
        onDownloadNow={onDownloadWorkshopNow}
        onRestoreBackup={(folder) => {
          const mod = mods.find((entry) => entry.folder === folder);
          setRestoreTarget({ folder, name: mod?.name ?? folder });
        }}
      />

      <LoadOrderCheckModal
        isOpen={loadOrderOpen}
        onClose={() => setLoadOrderOpen(false)}
      />

      <RestoreModModal
        isOpen={restoreTarget !== null}
        modFolder={restoreTarget?.folder ?? ''}
        modName={restoreTarget?.name ?? ''}
        onClose={() => setRestoreTarget(null)}
        onRestored={() => {
          setRestoreTarget(null);
          void onRefresh();
        }}
      />
    </div>
  );
};
