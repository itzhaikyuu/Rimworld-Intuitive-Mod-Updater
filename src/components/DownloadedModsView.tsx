import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  Bug,
  CheckCircle2,
  Languages,
  ChevronDown,
  ChevronUp,
  FileArchive,
  FolderOpen,
  GitBranch,
  GripVertical,
  ListChecks,
  ListOrdered,
  PanelRight,
  Power,
  RefreshCw,
  Check,
  ClipboardCopy,
  Columns2,
  Bookmark,
  FileSearch,
  Redo2,
  Split,
  Search,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react';
import { DownloadedMod, ModMetaMap } from '../types/mods';
import { LoadOrderCheckModal } from './LoadOrderCheckModal';
import { WhyHereModal } from './WhyHereModal';
import { LogViewerModal } from './LogViewerModal';
import { ReplacementsModal } from './ReplacementsModal';
import { TranslationsModal } from './TranslationsModal';
import {
  SAVED_TAG,
  categorizeMod,
  isSavedMod,
  type ModCategoryId,
} from '../utils/modCategories';
import { findDuplicateCopies } from '../utils/duplicateCopies';
import { gameLanguageForAppLanguage } from '../utils/gameLanguage';
import { ModSearchModal } from './ModSearchModal';
import { LoadOrdersModal } from './LoadOrdersModal';
import { BisectModal } from './BisectModal';
import { ModMetaPanel } from './ModMetaPanel';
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
import { activeModsRequiring } from '../utils/requiredBy';
import { readUiPrefs, writeUiPrefs } from '../utils/uiPrefs';
import { desktopApi } from '../utils/desktopApi';

interface DownloadedModsViewProps {
  mods: DownloadedMod[];
  activeOrder: string[];
  targetFolder: string;
  onRefresh: () => void | Promise<void>;
  onToggleEnabled: (id: string) => void | Promise<void>;
  /** Applies a batch of enabled flags with one rescan, used by the bisect helper. */
  onSetModsEnabled: (
    changes: Array<{ id: string; enabled: boolean }>
  ) => void | Promise<void>;
  /** Writes a whole order back, used by undo and redo. */
  onSetLoadOrder: (ids: string[]) => void | Promise<void>;
  onRemoveMod: (id: string) => void | Promise<void>;
  onSortMods: () => void | Promise<void>;
  /** The list is not in sorter order, and nothing sorts it automatically. */
  needsSort?: boolean;
  /** Hand edit of the load order: one slot, or dropped next to another mod. */
  onMoveMod: (
    packageId: string,
    move: { direction: 'up' | 'down' } | { before: string } | { after: string }
  ) => void | Promise<void>;
  onOpenInstall: (tab: 'github' | 'file') => void;
  /** RimWorld version from Version.txt, e.g. "1.7.2610 rev1". */
  gameVersion: string;
  /** packageId (lowercase) -> version the user pinned. */
  versionLocks: Record<string, string>;
  hideOlderWarnings: boolean;
  onToggleHideOlderWarnings: (hide: boolean) => void;
  /** Setting: never show the RimWorld log error bar. */
  hideLogErrorBanner?: boolean;
  onSetVersionLock: (packageId: string, version: string) => void | Promise<void>;
  /** Right-click action: open the mod's Workshop page inside RIMU. */
  onOpenWorkshopInRimu?: (workshopId: string) => void;
  /** Right-click action: add the mod to the download queue. */
  onQueueWorkshopDownload?: (workshopId: string) => void;
  /** Right-click action: download the mod right now, queue or not. */
  onDownloadWorkshopNow?: (workshopId: string) => void;
  /** Opens a Steam Workshop page (for example a search) in a RIMU tab. */
  onOpenWorkshopSearch?: (url: string) => void;
  /** The app's own language, so the translation finder starts on it. */
  appLanguage?: string;
  /** Per-mod problem counts from the last analyzed RimWorld log. */
  logErrors?: Record<string, { errors: number; warnings: number }>;
  /** Totals for the log banner. */
  logIssueTotals?: { errors: number; warnings: number };
}

export const DownloadedModsView: React.FC<DownloadedModsViewProps> = ({
  mods,
  activeOrder,
  targetFolder,
  onRefresh,
  onToggleEnabled,
  onSetModsEnabled,
  onSetLoadOrder,
  onRemoveMod,
  onSortMods,
  needsSort = false,
  onMoveMod,
  onOpenInstall,
  gameVersion,
  versionLocks,
  hideOlderWarnings,
  onToggleHideOlderWarnings,
  hideLogErrorBanner = false,
  onSetVersionLock,
  onOpenWorkshopInRimu,
  onQueueWorkshopDownload,
  onDownloadWorkshopNow,
  onOpenWorkshopSearch,
  appLanguage,
  logErrors,
  logIssueTotals,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [selectedModId, setSelectedModId] = useState<string>(mods[0]?.id ?? '');
  const [showInspector, setShowInspector] = useState(false);
  // Two columns: switched off (and newly installed) next to switched on.
  const [splitView, setSplitView] = useState(
    () => readUiPrefs().installedSplitView
  );

  useEffect(() => {
    writeUiPrefs({ installedSplitView: splitView });
  }, [splitView]);
  const [filterMode, setFilterMode] = useState<
    'all' | 'enabled' | 'disabled' | 'warnings'
  >('all');
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ModContextTarget | null>(null);
  const [loadOrderOpen, setLoadOrderOpen] = useState(false);
  const [replacementsOpen, setReplacementsOpen] = useState(false);
  const [translationsOpen, setTranslationsOpen] = useState(false);
  // Count of installed mods with a newer replacement, for the banner. Fetched
  // quietly whenever the list changes; a failed check only hides the banner.
  const [replacementCount, setReplacementCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    desktopApi
      .findReplacements()
      .then((result) => {
        if (!cancelled && Array.isArray(result)) setReplacementCount(result.length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mods]);
  const [modSearchOpen, setModSearchOpen] = useState(false);
  const [loadOrdersOpen, setLoadOrdersOpen] = useState(false);
  const [bisectOpen, setBisectOpen] = useState(false);
  const [logViewerOpen, setLogViewerOpen] = useState(false);
  // The X closes the log bar for the log totals it currently shows. A newer
  // log with different totals brings it back, unless the setting turns it off.
  const [dismissedLogBanner, setDismissedLogBanner] = useState(
    () => readUiPrefs().dismissedLogBanner ?? ''
  );
  const logBannerKey = `${logIssueTotals?.errors ?? 0}:${logIssueTotals?.warnings ?? 0}`;
  const [whyHereTarget, setWhyHereTarget] = useState<{
    packageId: string;
    name: string;
  } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ModCategoryId>('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const [workingVersionOnly, setWorkingVersionOnly] = useState(false);
  // Tags and notes, keyed by packageId; loaded once and updated optimistically.
  const [modMeta, setModMeta] = useState<ModMetaMap>({});
  // What the right-clicked mod is holding up: the active mods whose About.xml
  // names it. Computed from the list already on screen, so no extra read.
  const contextRequiredBy = useMemo(() => {
    const folder = contextMenu?.folder;
    if (!folder) return [];
    const target = mods.find((entry) => entry.folder === folder);
    if (!target) return [];
    return activeModsRequiring(target.packageId, mods);
  }, [contextMenu, mods]);

  useEffect(() => {
    let cancelled = false;
    desktopApi
      .getModMeta()
      .then((meta) => {
        if (!cancelled) setModMeta(meta);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const saveModMeta = (
    packageId: string,
    patch: { tags?: string[]; note?: string }
  ) => {
    const id = packageId.trim().toLowerCase();
    if (!id) return;
    const current = modMeta[id];
    const tags = patch.tags ?? current?.tags ?? [];
    const note = patch.note ?? current?.note ?? '';
    setModMeta((prev) => {
      const next = { ...prev };
      if (tags.length === 0 && note.trim() === '') delete next[id];
      else next[id] = { tags, note, updatedAt: new Date().toISOString() };
      return next;
    });
    desktopApi
      .setModMeta({ packageId: id, tags, note })
      .then((meta) => setModMeta(meta))
      .catch(() => {});
  };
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
  // Drag state lives on the packageId, because the row key is a disk id and
  // the load order is keyed by packageId.
  const [dragPackageId, setDragPackageId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    side: 'before' | 'after';
  } | null>(null);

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

  // Auto categories are derived from each mod's name and description and only
  // feed the filter. A saved mod carries the reserved "saved" tag.
  const categoryByModId = useMemo(() => {
    const map = new Map<string, ModCategoryId>();
    for (const mod of mods) {
      map.set(mod.id, categorizeMod(mod));
    }
    return map;
  }, [mods]);
  const savedCount = useMemo(
    () =>
      orderedMods.filter((mod) =>
        isSavedMod(modMeta[mod.packageId.trim().toLowerCase()])
      ).length,
    [orderedMods, modMeta]
  );

  // The same packageId in two folders (a local copy next to a Workshop copy).
  const duplicateGroups = useMemo(() => findDuplicateCopies(mods), [mods]);
  const duplicateByModId = useMemo(() => {
    const map = new Map<string, (typeof duplicateGroups)[number]>();
    for (const group of duplicateGroups) {
      for (const id of group.modIds) map.set(id, group);
    }
    return map;
  }, [duplicateGroups]);

  // The load-order check runs on its own whenever the list or the active order
  // changes, so incompatible pairs and broken dependencies show up without
  // opening the Check list window. Broken folders and version mismatches have
  // their own banners above, so only the load-blocking kinds are shown here.
  const [loadOrderIssues, setLoadOrderIssues] = useState<
    Array<{
      kind: string;
      severity: 'error' | 'warning';
      packageId: string;
      name: string;
      detail: string;
    }>
  >([]);
  useEffect(() => {
    let cancelled = false;
    desktopApi
      .checkLoadOrder()
      .then((result) => {
        if (cancelled || !Array.isArray(result)) return;
        setLoadOrderIssues(
          result.filter((issue) =>
            ['incompatible', 'missing-dependency', 'inactive-dependency'].includes(
              issue.kind
            )
          )
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mods, activeOrder]);
  const hasOlderMods = orderedMods.some(
    (mod) => compatByModId.get(mod.id)?.level === 'behind'
  );

  const filteredMods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedMods.filter((mod) => {
      if (filterMode === 'enabled' && !mod.enabled) return false;
      if (filterMode === 'disabled' && mod.enabled) return false;
      if (filterMode === 'warnings' && !isWarned(mod)) return false;
      if (
        categoryFilter !== 'all' &&
        categoryByModId.get(mod.id) !== categoryFilter
      ) {
        return false;
      }
      if (
        savedOnly &&
        !isSavedMod(modMeta[mod.packageId.trim().toLowerCase()])
      ) {
        return false;
      }
      if (
        workingVersionOnly &&
        !mod.isCore &&
        !mod.isDlc &&
        compatByModId.get(mod.id)?.level !== 'current'
      ) {
        return false;
      }
      if (!q) return true;
      const meta = modMeta[mod.packageId.trim().toLowerCase()];
      return (
        mod.name.toLowerCase().includes(q) ||
        mod.packageId.toLowerCase().includes(q) ||
        mod.folder.toLowerCase().includes(q) ||
        mod.author.toLowerCase().includes(q) ||
        (meta ? meta.tags.join(' ').toLowerCase().includes(q) : false) ||
        (meta ? meta.note.toLowerCase().includes(q) : false)
      );
    });
  }, [
    orderedMods,
    search,
    filterMode,
    hideOlderWarnings,
    compatByModId,
    modMeta,
    categoryFilter,
    categoryByModId,
    savedOnly,
    workingVersionOnly,
  ]);

  const visibleMods = useMemo(
    () => sortModsByKey(filteredMods, sortKey, sortAsc),
    [filteredMods, sortKey, sortAsc]
  );

  // One list normally; two when the split view is on. Core and the DLC count
  // as enabled, so they stay in the right-hand column where they belong.
  const listGroups = useMemo(() => {
    if (!splitView) return [{ key: 'all', mods: visibleMods }];
    return [
      { key: 'disabled', mods: visibleMods.filter((mod) => !mod.enabled) },
      { key: 'enabled', mods: visibleMods.filter((mod) => mod.enabled) },
    ];
  }, [splitView, visibleMods]);
  const sortLabel =
    INSTALLED_SORT_FIELDS.find((f) => f.key === sortKey)?.label ?? 'Load order';

  // Reordering only makes sense while the list shows the real load order: when
  // it is sorted by name, the row above is not the mod above in the order.
  const canReorder =
    sortKey === 'loadOrder' &&
    sortAsc &&
    !search.trim() &&
    filterMode === 'all' &&
    categoryFilter === 'all' &&
    !savedOnly &&
    !workingVersionOnly;

  // Undo/redo only needs the previous active lists: every hand edit (a drag, an
  // arrow) snapshots the order first, and undoing writes the snapshot back.
  const [pastOrders, setPastOrders] = useState<string[][]>([]);
  const [futureOrders, setFutureOrders] = useState<string[][]>([]);
  const [selectedModIds, setSelectedModIds] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const snapshotOrder = () => {
    setPastOrders((prev) => [...prev, [...activeOrder]].slice(-50));
    setFutureOrders([]);
  };

  const moveMod = (
    packageId: string,
    move: { direction: 'up' | 'down' } | { before: string } | { after: string }
  ) => {
    snapshotOrder();
    void onMoveMod(packageId, move);
  };

  const undo = () => {
    if (pastOrders.length === 0) return;
    const previous = pastOrders[pastOrders.length - 1];
    setPastOrders(pastOrders.slice(0, -1));
    setFutureOrders((prev) => [[...activeOrder], ...prev].slice(0, 50));
    void onSetLoadOrder(previous);
  };

  const redo = () => {
    if (futureOrders.length === 0) return;
    const next = futureOrders[0];
    setFutureOrders(futureOrders.slice(1));
    setPastOrders((prev) => [...prev, [...activeOrder]].slice(-50));
    void onSetLoadOrder(next);
  };

  // Ctrl+Z / Ctrl+Shift+Z undo and redo, Ctrl+A selects every mod, Ctrl+I
  // inverts the selection. None of them fire while typing in the search box.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (/^(input|textarea|select)$/i.test(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (key === 'a') {
        event.preventDefault();
        selectAll();
        return;
      }
      if (key === 'i') {
        event.preventDefault();
        invertSelection();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggleSelected = (id: string) =>
    setSelectedModIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );

  // A plain click shows a mod's details. Once a batch selection is running,
  // clicking a row toggles it instead, and Shift+click selects a range, so the
  // checkbox is a shortcut rather than the only way in.
  const selectionAnchorRef = useRef<string | null>(null);
  const handleRowClick = (
    mod: DownloadedMod,
    event: React.MouseEvent<HTMLDivElement>
  ) => {
    setSelectedModId(mod.id);
    if (mod.isCore || mod.isDlc) return;
    const anchorId = selectionAnchorRef.current;
    if (event.shiftKey && anchorId) {
      const ids = visibleMods.map((m) => m.id);
      const from = ids.indexOf(anchorId);
      const to = ids.indexOf(mod.id);
      if (from >= 0 && to >= 0) {
        const [start, end] = from < to ? [from, to] : [to, from];
        const range = visibleMods
          .slice(start, end + 1)
          .filter((m) => !m.isCore && !m.isDlc)
          .map((m) => m.id);
        setSelectedModIds((prev) => Array.from(new Set([...prev, ...range])));
        return;
      }
    }
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      selectedModIds.length > 0
    ) {
      toggleSelected(mod.id);
      selectionAnchorRef.current = mod.id;
    }
  };

  // Core and the DLC are never turned off or on by hand, so they cannot be
  // selected for a batch action.
  const selectableMods = visibleMods.filter((mod) => !mod.isCore && !mod.isDlc);
  const selectAll = () => setSelectedModIds(selectableMods.map((mod) => mod.id));
  const invertSelection = () =>
    setSelectedModIds(
      selectableMods
        .filter((mod) => !selectedModIds.includes(mod.id))
        .map((mod) => mod.id)
    );

  const runBatch = async (enabled: boolean) => {
    const targets = mods.filter(
      (mod) => selectedModIds.includes(mod.id) && mod.enabled !== enabled
    );
    for (const mod of targets) {
      await onToggleEnabled(mod.id);
    }
    setSelectedModIds([]);
  };

  const copyLoadOrder = async () => {
    const lines = activeOrder.map((id, index) => {
      const mod = mods.find((m) => m.packageId.trim().toLowerCase() === id);
      const name = mod?.name ?? id;
      return mod?.workshopId
        ? `${index + 1}. ${name} — https://steamcommunity.com/sharedfiles/filedetails/?id=${mod.workshopId}`
        : `${index + 1}. ${name} — ${id}`;
    });
    const text = `RIMU load order (${lines.length} mods)\n\n${lines.join('\n')}`;
    // The Electron clipboard is the reliable path: the browser clipboard API
    // needs a focused document and silently rejects in some windows, which is
    // why this button used to do nothing.
    try {
      if (window.electronAPI?.copyText) await window.electronAPI.copyText(text);
      else await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  const activeIds = useMemo(
    () =>
      visibleMods
        .filter((mod) => mod.enabled)
        .map((mod) => mod.packageId.trim().toLowerCase()),
    [visibleMods]
  );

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

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | ModCategoryId)
            }
            aria-label={t('downloaded.categoryFilterAria', 'Filter by category')}
            title={t(
              'downloaded.categoryFilterTitle',
              'Show only mods in one automatic category'
            )}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-1 text-[12px] text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">
              {t('downloaded.categoryAll', 'All categories')}
            </option>
            {(
              [
                ['framework', t('downloaded.categoryFramework', 'Frameworks')],
                ['translations', t('downloaded.categoryTranslations', 'Translations')],
                ['textures', t('downloaded.categoryTextures', 'Textures and art')],
                ['patches', t('downloaded.categoryPatches', 'Patches and fixes')],
                ['factions', t('downloaded.categoryFactions', 'Factions, races and gear')],
                ['world', t('downloaded.categoryWorld', 'World and farming')],
                ['ui', t('downloaded.categoryUi', 'Interface')],
                ['gameplay', t('downloaded.categoryGameplay', 'Gameplay')],
                ['other', t('downloaded.categoryOther', 'Other')],
              ] as const
            ).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSavedOnly((v) => !v)}
            aria-pressed={savedOnly}
            title={t(
              'downloaded.savedFilterTitle',
              'Show only mods you saved from the right-click menu'
            )}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors ${
              savedOnly
                ? 'border-[var(--accent)]/50 bg-[var(--bg-selected)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${savedOnly ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
            {t('downloaded.savedFilter', {
              count: savedCount,
            })}
          </button>

          {Boolean(gameLine) && (
            <button
              type="button"
              onClick={() => setWorkingVersionOnly((v) => !v)}
              aria-pressed={workingVersionOnly}
              title={t('downloaded.workingFilterTitle', { version: gameLine }
              )}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                workingVersionOnly
                  ? 'border-[var(--accent)]/50 bg-[var(--bg-selected)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('downloaded.workingFilter', {
                version: gameLine,
              })}
            </button>
          )}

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

        {/* The Mods folder path already sits in the bar above this view, so the
            actions start the row and read from the left edge. */}
        <div className="flex flex-wrap items-center gap-2">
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
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--accent)] bg-[var(--accent)] text-[12px] font-semibold text-[var(--accent-fg)] transition-colors shrink-0 hover:bg-[var(--accent-hover)] ${
              needsSort ? 'rimu-attention' : ''
            }`}
          >
            <ListOrdered
              className="w-3.5 h-3.5"
              aria-hidden="true"
            />
            {t('downloaded.sortLoadOrder', 'Sort Load Order')}
          </button>
          <button
            type="button"
            onClick={undo}
            disabled={pastOrders.length === 0}
            title={t('downloaded.undoTitle', 'Undo the last load-order change')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0 disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            {t('downloaded.undo', 'Undo')}
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={futureOrders.length === 0}
            title={t('downloaded.redoTitle', 'Redo the last undone change')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0 disabled:opacity-40"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            {t('downloaded.redo', 'Redo')}
          </button>
          {[
            {
              id: 'copy',
              icon: ClipboardCopy,
              label: copied
                ? t('downloaded.copied', 'Copied')
                : t('downloaded.copyList', 'Copy list'),
              hint: t(
                'downloaded.copyListTitle',
                'Copy the active load order as a numbered list with Workshop links'
              ),
              run: () => void copyLoadOrder(),
            },
            {
              id: 'loadOrders',
              icon: Bookmark,
              label: t('downloaded.loadOrders', 'Load orders'),
              hint: t(
                'downloaded.loadOrdersTitle',
                'Save or restore a named load order'
              ),
              run: () => setLoadOrdersOpen(true),
            },
            {
              id: 'search',
              icon: FileSearch,
              label: t('downloaded.searchText', 'Search text'),
              hint: t(
                'downloaded.searchTextTitle',
                'Search the contents of every installed mod'
              ),
              run: () => setModSearchOpen(true),
            },
            {
              id: 'check',
              icon: ListChecks,
              label: t('updater.checkLoadOrder', 'Check list'),
              hint: t(
                'updater.checkLoadOrderHint',
                'Find missing or switched-off dependencies, incompatible mods and version mismatches'
              ),
              run: () => setLoadOrderOpen(true),
            },
            {
              id: 'replacements',
              icon: ArrowLeftRight,
              label: t('replacements.button', 'Replacements'),
              hint: t(
                'replacements.buttonTitle',
                'Installed mods that have a newer replacement'
              ),
              run: () => setReplacementsOpen(true),
            },
            {
              id: 'translations',
              icon: Languages,
              label: t('translations.button', 'Translations'),
              hint: t(
                'translations.buttonTitle',
                'See which mods include your language and find missing translations'
              ),
              run: () => setTranslationsOpen(true),
            },
            {
              id: 'bisect',
              icon: Split,
              label: t('downloaded.bisect', 'Find a problem mod'),
              hint: t(
                'downloaded.bisectTitle',
                'Switch off half the active mods at a time until the culprit is found'
              ),
              run: () => setBisectOpen(true),
            },
            {
              id: 'github',
              icon: GitBranch,
              label: t('downloaded.fromGithub', 'From GitHub'),
              hint: t(
                'downloaded.fromGithubTitle',
                'Clone a mod from a GitHub repository'
              ),
              run: () => onOpenInstall('github'),
            },
            {
              id: 'file',
              icon: FileArchive,
              label: t('downloaded.fromFile', 'From file'),
              hint: t(
                'downloaded.fromFileTitle',
                'Install a mod from an archive or folder'
              ),
              run: () => onOpenInstall('file'),
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.hint}
              onClick={item.run}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
            >
              <item.icon
                className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              />
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSplitView((v) => !v)}
            aria-pressed={splitView}
            title={t(
              'downloaded.splitTitle',
              'Show switched-off and switched-on mods side by side'
            )}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] font-medium transition-colors shrink-0 ${
              splitView
                ? 'bg-[var(--bg-selected)] border-[var(--accent)]/50 text-[var(--accent)]'
                : 'bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            {t('downloaded.splitView', 'Two panels')}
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

      {selectedModIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 lg:px-6 py-2">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">
            {t('downloaded.selectedCount', { count: selectedModIds.length })}
          </span>
          <button
            type="button"
            onClick={() => void runBatch(true)}
            className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {t('downloaded.enableSelected', 'Enable selected')}
          </button>
          <button
            type="button"
            onClick={selectAll}
            className="rounded px-2 py-1 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {t('downloaded.selectAll', 'Select all')}
          </button>
          <button
            type="button"
            onClick={invertSelection}
            className="rounded px-2 py-1 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {t('downloaded.invertSelection', 'Invert')}
          </button>
          <button
            type="button"
            onClick={() => void runBatch(false)}
            className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {t('downloaded.disableSelected', 'Disable selected')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedModIds([])}
            className="rounded px-2 py-1 text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {t('downloaded.clearSelection', 'Clear')}
          </button>
        </div>
      )}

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
      {replacementCount > 0 && (
        <button
          type="button"
          onClick={() => setReplacementsOpen(true)}
          className="flex w-full items-start gap-2 border-b border-[var(--border-subtle)] bg-[var(--status-info)]/8 px-4 lg:px-6 py-2 text-left text-[11.5px] leading-snug text-[var(--text-secondary)] transition-colors hover:bg-[var(--status-info)]/15"
        >
          <ArrowLeftRight
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-info)]"
            aria-hidden="true"
          />
          <span>
            {t('replacements.banner', { count: replacementCount })}
          </span>
        </button>
      )}
      {duplicateGroups.length > 0 && (
        <div className="flex items-start gap-2 border-b border-[var(--border-subtle)] bg-[var(--status-warn)]/8 px-4 lg:px-6 py-2 text-[11.5px] leading-snug text-[var(--text-secondary)]">
          <TriangleAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
            aria-hidden="true"
          />
          <span>
            {t('downloaded.duplicateBanner', {
              count: duplicateGroups.length,
            })}
          </span>
        </div>
      )}
      {!hideLogErrorBanner &&
        logIssueTotals &&
        logIssueTotals.errors + logIssueTotals.warnings > 0 &&
        dismissedLogBanner !== logBannerKey && (
          <div className="flex items-stretch border-b border-[var(--border-subtle)] bg-[var(--status-err)]/8">
            <button
              type="button"
              onClick={() => setLogViewerOpen(true)}
              className="flex min-w-0 flex-1 items-start gap-2 px-4 lg:px-6 py-2 text-left text-[11.5px] leading-snug text-[var(--text-secondary)] transition-colors hover:bg-[var(--status-err)]/15"
            >
              <Bug
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-err)]"
                aria-hidden="true"
              />
              <span>
                {t('downloaded.logBanner', {
                  errors: logIssueTotals.errors,
                  warnings: logIssueTotals.warnings,
                })}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                writeUiPrefs({ dismissedLogBanner: logBannerKey });
                setDismissedLogBanner(logBannerKey);
              }}
              aria-label={t(
                'downloaded.dismissLogBanner',
                'Dismiss log error banner'
              )}
              title={t(
                'downloaded.dismissLogBanner',
                'Dismiss log error banner'
              )}
              className="shrink-0 px-3 text-[var(--text-muted)] transition-colors hover:bg-[var(--status-err)]/15 hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      {loadOrderIssues.length > 0 && (
        <button
          type="button"
          onClick={() => setLoadOrderOpen(true)}
          className="flex w-full items-start gap-2 border-b border-[var(--border-subtle)] bg-[var(--status-err)]/8 px-4 lg:px-6 py-2 text-left text-[11.5px] leading-snug text-[var(--text-secondary)] transition-colors hover:bg-[var(--status-err)]/15"
        >
          <TriangleAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-err)]"
            aria-hidden="true"
          />
          <span>
            {t('downloaded.loadOrderBanner', {
              count: loadOrderIssues.length,
            })}
          </span>
        </button>
      )}

      {/* Main Split View */}
      <div
        className={`flex-1 min-h-0 grid grid-cols-1 ${
          showInspector ? 'lg:grid-cols-3' : ''
        }`}
      >
        <div
          className={`border-b lg:border-b-0 border-[var(--border-subtle)] ${
            showInspector ? 'lg:col-span-2 lg:border-r' : ''
          } ${splitView ? 'grid min-h-0 grid-cols-2' : 'overflow-y-auto'}`}
        >
          {visibleMods.length === 0 ? (
            <div className="px-6 py-16 text-center text-[var(--text-muted)]">
              {t('downloaded.emptyFolder', { folder: targetFolder })}
            </div>
          ) : (
            listGroups.map((group) => (
              <div
                key={group.key}
                className={
                  splitView
                    ? 'min-h-0 overflow-y-auto border-r border-[var(--border-subtle)] last:border-r-0'
                    : ''
                }
              >
                {splitView && (
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <span>
                      {group.key === 'enabled'
                        ? t('downloaded.splitEnabled', 'Enabled')
                        : t('downloaded.splitDisabled', 'Disabled / new')}
                    </span>
                    <span className="tabular-nums">{group.mods.length}</span>
                  </div>
                )}
            <div className="divide-y divide-[var(--border-subtle)]">
              {group.mods.map((mod) => {
                const isSelected = activeMod?.id === mod.id;
                const isBatchSelected = selectedModIds.includes(mod.id);
                const loadOrderPosition = loadOrderNumber.get(
                  mod.packageId.trim().toLowerCase()
                );
                const compat = compatByModId.get(mod.id);
                const lockVersion =
                  versionLocks[mod.packageId.trim().toLowerCase()];
                const packageId = mod.packageId.trim().toLowerCase();
                const orderIndex = mod.enabled ? activeIds.indexOf(packageId) : -1;
                const canMoveUp = canReorder && orderIndex > 0 && !mod.isCore;
                const canMoveDown =
                  canReorder &&
                  orderIndex >= 0 &&
                  orderIndex < activeIds.length - 1 &&
                  !mod.isCore;
                const isDragging = dragPackageId === packageId;
                const dropSide = dropTarget?.id === mod.id ? dropTarget.side : null;
                const showCompatBadge =
                  Boolean(compat?.latest) &&
                  !(compat?.level === 'behind' && hideOlderWarnings);
                return (
                  <div
                    key={mod.id}
                    onClick={(event) => handleRowClick(mod, event)}
                    draggable={canReorder && mod.enabled && !mod.isCore}
                    onDragStart={(event) => {
                      if (!mod.enabled || mod.isCore) return;
                      setDragPackageId(packageId);
                      event.dataTransfer.effectAllowed = 'move';
                      // Firefox needs data set before a drag starts.
                      event.dataTransfer.setData('text/plain', mod.packageId);
                    }}
                    onDragOver={(event) => {
                      if (!dragPackageId || packageId === dragPackageId) return;
                      if (!mod.enabled) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      const rect = event.currentTarget.getBoundingClientRect();
                      const side =
                        event.clientY - rect.top < rect.height / 2
                          ? 'before'
                          : 'after';
                      setDropTarget((prev) =>
                        prev?.id === mod.id && prev.side === side
                          ? prev
                          : { id: mod.id, side }
                      );
                    }}
                    onDragLeave={() => {
                      setDropTarget((prev) =>
                        prev?.id === mod.id ? null : prev
                      );
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const side =
                        dropTarget?.id === mod.id ? dropTarget.side : null;
                      const dragged = dragPackageId;
                      setDragPackageId(null);
                      setDropTarget(null);
                      if (!dragged || !side || dragged === packageId) return;
                      moveMod(
                        dragged,
                        side === 'before'
                          ? { before: mod.packageId }
                          : { after: mod.packageId }
                      );
                    }}
                    onDragEnd={() => {
                      setDragPackageId(null);
                      setDropTarget(null);
                    }}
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
                    className={`relative px-5 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                      isDragging ? 'opacity-60' : ''
                    } ${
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
                    {dropSide === 'before' && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-[var(--accent)]"
                      />
                    )}
                    {dropSide === 'after' && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]"
                      />
                    )}
                    {!mod.isCore && !mod.isDlc && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isBatchSelected}
                        aria-label={t('downloaded.selectModAria', {
                          name: mod.name,
                        })}
                        title={t(
                          'downloaded.selectModTitle',
                          'Select for batch actions. Shift+click a row to select a range.'
                        )}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleSelected(mod.id);
                          selectionAnchorRef.current = mod.id;
                        }}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                          isBatchSelected
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--bg-surface)]'
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] text-transparent hover:border-[var(--accent)]'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {canReorder && mod.enabled && !mod.isCore && (
                      <span
                        title={t(
                          'downloaded.reorderHint',
                          'Drag to reorder, or use the arrows. Saved to ModsConfig.xml as you go.'
                        )}
                        className="-ml-1 flex shrink-0 items-center"
                      >
                        <GripVertical
                          aria-hidden="true"
                          className={`w-3.5 h-3.5 cursor-grab ${
                            isDragging
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        />
                      </span>
                    )}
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
                        {duplicateByModId.get(mod.id) && (
                          <span
                            title={t('downloaded.badgeDuplicateTitle', {
                                folders: duplicateByModId
                                  .get(mod.id)!
                                  .folders.join(', '),
                              }
                            )}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--status-warn)]/50 bg-[var(--status-warn)]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--status-warn)]"
                          >
                            <TriangleAlert className="w-3 h-3" aria-hidden="true" />
                            {t('downloaded.badgeDuplicate', 'Installed twice')}
                          </span>
                        )}
                        {(() => {
                          const logCount = logErrors?.[packageId];
                          if (!logCount || logCount.errors + logCount.warnings === 0) {
                            return null;
                          }
                          const hasError = logCount.errors > 0;
                          return (
                            <span
                              title={t('downloaded.badgeLogTitle', {
                                  errors: logCount.errors,
                                  warnings: logCount.warnings,
                                }
                              )}
                              className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                hasError
                                  ? 'border-[var(--status-err)]/50 bg-[var(--status-err)]/10 text-[var(--status-err)]'
                                  : 'border-[var(--status-warn)]/50 bg-[var(--status-warn)]/10 text-[var(--status-warn)]'
                              }`}
                            >
                              <Bug className="w-3 h-3" aria-hidden="true" />
                              {t('downloaded.badgeLogErrors', {
                                count: logCount.errors + logCount.warnings,
                              })}
                            </span>
                          );
                        })()}
                        {mod.version.trim() ? (
                          <span className="text-[12px] text-[var(--text-muted)] font-mono tabular-nums">
                            v{mod.version}
                          </span>
                        ) : null}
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
                      {canReorder && mod.enabled && !mod.isCore && (
                        <div className="flex items-center overflow-hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]">
                          <button
                            type="button"
                            disabled={!canMoveUp}
                            onClick={() =>
                              moveMod(mod.packageId, { direction: 'up' })
                            }
                            title={t('downloaded.moveUp', 'Move up')}
                            aria-label={t('downloaded.moveUpAria', {
                              name: mod.name,
                            })}
                            className="px-1 py-1 text-[var(--text-muted)] transition-colors hover:text-[var(--accent)] disabled:opacity-30 disabled:hover:text-[var(--text-muted)]"
                          >
                            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={!canMoveDown}
                            onClick={() =>
                              moveMod(mod.packageId, { direction: 'down' })
                            }
                            title={t('downloaded.moveDown', 'Move down')}
                            aria-label={t('downloaded.moveDownAria', {
                              name: mod.name,
                            })}
                            className="px-1 py-1 text-[var(--text-muted)] transition-colors hover:text-[var(--accent)] disabled:opacity-30 disabled:hover:text-[var(--text-muted)]"
                          >
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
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
                        title={t('downloaded.openFolderTitle', {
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
              </div>
            ))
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

              <ModMetaPanel
                key={activeMod.packageId}
                entry={modMeta[activeMod.packageId.trim().toLowerCase()]}
                onChange={(patch) => saveModMeta(activeMod.packageId, patch)}
              />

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
                    {t('downloaded.size', 'Size')}
                  </dt>
                  <dd className="font-mono text-[var(--text-primary)]">
                    {activeMod.sizeLabel}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">
                    {t('downloaded.source', 'Source')}
                  </dt>
                  <dd className="text-right text-[var(--text-primary)]">
                    {activeMod.source}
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
        requiredBy={contextRequiredBy}
        onClose={() => setContextMenu(null)}
        onOpenFolder={(folder) => void desktopApi.openModFolder(folder)}
        onOpenWorkshop={onOpenWorkshopInRimu}
        onQueueDownload={onQueueWorkshopDownload}
        onDownloadNow={onDownloadWorkshopNow}
        onRestoreBackup={(folder) => {
          const mod = mods.find((entry) => entry.folder === folder);
          setRestoreTarget({ folder, name: mod?.name ?? folder });
        }}
        onWhyHere={(folder) => {
          const mod = mods.find((entry) => entry.folder === folder);
          if (!mod) return;
          setWhyHereTarget({ packageId: mod.packageId, name: mod.name });
        }}
        saved={
          contextMenu
            ? isSavedMod(
                modMeta[
                  (
                    mods.find((entry) => entry.folder === contextMenu.folder)
                      ?.packageId ?? ''
                  )
                    .trim()
                    .toLowerCase()
                ]
              )
            : false
        }
        onToggleSaved={(folder) => {
          const mod = mods.find((entry) => entry.folder === folder);
          if (!mod) return;
          const packageId = mod.packageId.trim().toLowerCase();
          const current = modMeta[packageId];
          const tags = current?.tags ?? [];
          const already = isSavedMod(current);
          const nextTags = already
            ? tags.filter((tag) => tag.trim().toLowerCase() !== SAVED_TAG)
            : [...tags, SAVED_TAG];
          saveModMeta(mod.packageId, { tags: nextTags });
        }}
      />

      <LoadOrderCheckModal
        isOpen={loadOrderOpen}
        onClose={() => setLoadOrderOpen(false)}
        onEnablePackage={async (relatedPackageId) => {
          const mod = mods.find(
            (entry) =>
              entry.packageId.trim().toLowerCase() ===
              relatedPackageId.trim().toLowerCase()
          );
          if (mod) await onToggleEnabled(mod.id);
        }}
        onOpenWorkshopSearch={onOpenWorkshopSearch}
        onWhyHere={(whyPackageId, whyName) => {
          setLoadOrderOpen(false);
          setWhyHereTarget({ packageId: whyPackageId, name: whyName });
        }}
      />

      <WhyHereModal
        isOpen={whyHereTarget !== null}
        packageId={whyHereTarget?.packageId ?? ''}
        modName={whyHereTarget?.name ?? ''}
        activeOrder={activeOrder}
        mods={mods.map((mod) => ({
          packageId: mod.packageId,
          name: mod.name,
          folder: mod.folder,
          enabled: mod.enabled,
          dependencies: mod.dependencies,
        }))}
        onClose={() => setWhyHereTarget(null)}
      />

      <LogViewerModal
        isOpen={logViewerOpen}
        onClose={() => setLogViewerOpen(false)}
      />

      <ReplacementsModal
        isOpen={replacementsOpen}
        onClose={() => setReplacementsOpen(false)}
        onOpenWorkshop={onOpenWorkshopInRimu}
        onDownload={onDownloadWorkshopNow}
      />

      <TranslationsModal
        isOpen={translationsOpen}
        onClose={() => setTranslationsOpen(false)}
        initialLanguage={gameLanguageForAppLanguage(appLanguage)}
        onOpenWorkshopSearch={onOpenWorkshopSearch}
      />

      <ModSearchModal
        isOpen={modSearchOpen}
        onClose={() => setModSearchOpen(false)}
        onOpenModFolder={(folder) => void desktopApi.openModFolder(folder)}
      />

      <LoadOrdersModal
        isOpen={loadOrdersOpen}
        onClose={() => setLoadOrdersOpen(false)}
        activeOrder={activeOrder}
        onApply={(ids) => onSetLoadOrder(ids)}
      />

      <BisectModal
        isOpen={bisectOpen}
        onClose={() => setBisectOpen(false)}
        mods={mods}
        onSetEnabled={onSetModsEnabled}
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
