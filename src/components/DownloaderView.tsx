import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Download,
  ExternalLink,
  Globe,
  Home,
  Loader2,
  ListOrdered,
  PackageOpen,
  Plus,
  RotateCw,
  Search,
  Star,
  TriangleAlert,
  X,
} from 'lucide-react';
import { DEFAULT_WORKSHOP_HOME } from '../data/mockData';
import { useTranslation } from '../i18n';
import {
  isBookmarked,
  loadBookmarks,
  saveBookmarks,
  toggleBookmark,
  type PageBookmark,
} from '../utils/bookmarks';
import type {
  BrowserTab,
  QueueItem,
  SteamServiceStatus,
} from '../types/mods';
import { desktopApi, extractWorkshopId } from '../utils/desktopApi';
import {
  clampPageScale,
  DEFAULT_PAGE_SCALE,
  PAGE_SCALE_STEP,
  readPageScale,
  readWarmTabs,
  reduceWarmTabsForMemoryPressure,
  WARM_TABS_CHOICES,
  writePageScale,
  writeWarmTabs,
} from '../utils/browserPrefs';

interface DownloaderViewProps {
  tabs: BrowserTab[];
  activeTabId: string;
  modsFolderPath: string;
  steamCmdPath: string;
  queue: QueueItem[];
  onSelectTab: (id: string) => void;
  onNewTab: (initialUrl?: string) => void;
  onCloseTab: (id: string) => void;
  onUpdateTab: (id: string, updater: (tab: BrowserTab) => BrowserTab) => void;
  queueCount: number;
  onToggleQueue: () => void;
  onDownloadWorkshopId: (workshopId: string) => void;
  /** When true, adding a mod queues it without starting the download. */
  queueOnly: boolean;
  onToggleQueueOnly: (value: boolean) => void;
  /** Opens the modpack import; available outside instance mode too. */
  onImportModpack?: () => void;
}

interface BrowserTabSurfaceProps {
  tab: BrowserTab;
  isActive: boolean;
  onUpdateTab: (id: string, updater: (tab: BrowserTab) => BrowserTab) => void;
  onSubscribeMod: (workshopId: string) => void;
  /** Called when a page fails to load, so Steam's status can be re-checked. */
  onLoadFailed: () => void;
}

/**
 * Tabs idle for longer than this are unmounted to release their Chromium
 * renderers. The number of tabs that may stay loaded at once is a user setting
 * (1 = lowest memory, 8 = fastest tab switching).
 */
const DISCARD_IDLE_MS = 60_000;

/**
 * Shortest gap between automatic Steam probes. Manual "Check again" bypasses
 * it; automatic ones (one per failed tab) are coalesced onto this window.
 */
const STEAM_PROBE_MIN_INTERVAL_MS = 15_000;

// Memoized: other tabs' state updates (titles, loading flags) must not re-render
// this surface, which would re-place the page and make rapid switching sluggish.
const BrowserTabSurface: React.FC<BrowserTabSurfaceProps> = React.memo(
  function BrowserTabSurface({
    tab,
    isActive,
    onUpdateTab,
    onSubscribeMod,
    onLoadFailed,
  }) {
  const { t } = useTranslation();
  const paneRef = useRef<HTMLDivElement | null>(null);
  const onSubscribeModRef = useRef(onSubscribeMod);
  const onLoadFailedRef = useRef(onLoadFailed);
  const [loadPhase, setLoadPhase] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );

  useEffect(() => {
    onSubscribeModRef.current = onSubscribeMod;
  }, [onSubscribeMod]);

  useEffect(() => {
    onLoadFailedRef.current = onLoadFailed;
  }, [onLoadFailed]);

  // The page is opened once per mounted tab and kept by the main process while
  // this surface is on screen; unmounting closes it, which is what releases a
  // background tab's Chromium renderer.
  //
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mounted tab
  useEffect(() => {
    void desktopApi.createBrowserTab({ tabId: tab.id, url: tab.url });
    return () => {
      void desktopApi.closeBrowserTab(tab.id);
    };
  }, [tab.id]);

  // Only the active tab's page is shown; every other page stays loaded but is
  // detached from the window by the main process.
  useEffect(() => {
    if (!isActive) return;
    void desktopApi.setActiveBrowserTab(tab.id);
  }, [isActive, tab.id]);

  // The page is a Chromium view drawn over this element by the main process,
  // so a layout move only needs to report the pane's new rectangle. While the
  // page is loading or failed there is no view to place, and the overlay below
  // is what the user sees.
  useEffect(() => {
    const el = paneRef.current;
    if (!el || !isActive) return;

    const report = () => {
      if (loadPhase !== 'ready') {
        void desktopApi.setBrowserBounds({ x: 0, y: 0, width: 0, height: 0 });
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      void desktopApi.setBrowserBounds({
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    window.addEventListener('resize', report);
    // Maximize and unmaximize are handled in the main process; this places the
    // view again once the pane has its new rectangle.
    const unlisten = desktopApi.onBrowserRelayout(report);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', report);
      unlisten();
    };
  }, [isActive, loadPhase]);

  // Everything the page reports arrives here: navigation, title, loading and the
  // subscribe click on a Workshop page.
  useEffect(() => {
    const unsubscribe = desktopApi.onBrowserTabEvent((event) => {
      if (event.tabId !== tab.id) return;
      switch (event.kind) {
        case 'loading':
          onUpdateTab(tab.id, (prev) => ({
            ...prev,
            isLoading: Boolean(event.isLoading),
          }));
          break;
        case 'ready':
          setLoadPhase('ready');
          break;
        case 'nav':
          onUpdateTab(tab.id, (prev) => ({
            ...prev,
            url: event.url ?? prev.url,
            canGoBack: event.canGoBack ?? prev.canGoBack,
            canGoForward: event.canGoForward ?? prev.canGoForward,
            detectedWorkshopId: extractWorkshopId(event.url ?? prev.url),
            failed: false,
          }));
          break;
        case 'title':
          onUpdateTab(tab.id, (prev) => ({
            ...prev,
            title: event.title ?? prev.title,
          }));
          break;
        case 'failed':
          setLoadPhase('error');
          onUpdateTab(tab.id, (prev) => ({
            ...prev,
            isLoading: false,
            failed: true,
          }));
          onLoadFailedRef.current();
          break;
        case 'subscribe':
          if (event.workshopId) onSubscribeModRef.current(event.workshopId);
          break;
      }
    });
    return () => unsubscribe();
  }, [tab.id, onUpdateTab]);

  return (
    <div
      ref={paneRef}
      className={
        isActive
          ? 'absolute inset-0 z-10'
          : // Kept in the tree, not hidden: a hidden element reports a zero
            // rectangle, which would pull the page out of the window.
            'absolute inset-0 z-0 opacity-0 pointer-events-none'
      }
    >
      {/* The page is a native view drawn over this element, so the overlay can
          only show while the view is detached: before the page is ready, or
          after it failed. */}
      {isActive && loadPhase !== 'ready' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] text-[var(--text-muted)] px-6 text-center">
          {loadPhase === 'loading' ? (
            <>
              <Loader2
                className="w-6 h-6 animate-spin text-[var(--accent)]"
                aria-hidden="true"
              />
              <p className="text-[13px]">
                {t('downloader.loadingPage', {
                  name: tab.title || t('downloader.steamWorkshop'),
                })}
              </p>
              <p className="max-w-[80%] truncate font-mono text-[11px] text-[var(--text-muted)]">
                {tab.url}
              </p>
            </>
          ) : (
            <>
              <TriangleAlert
                className="w-6 h-6 text-[var(--status-warn)]"
                aria-hidden="true"
              />
              <p className="text-[13px]">{t('downloader.loadFailed')}</p>
              <button
                type="button"
                onClick={() => {
                  setLoadPhase('loading');
                  void desktopApi.browserReload(tab.id);
                }}
                className="px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-[12px] font-semibold"
              >
                {t('downloader.retry')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
  }
);

export const DownloaderView: React.FC<DownloaderViewProps> = ({
  tabs,
  activeTabId,
  modsFolderPath,
  steamCmdPath,
  queue,
  onSelectTab,
  onNewTab,
  onCloseTab,
  onUpdateTab,
  queueCount,
  onToggleQueue,
  onDownloadWorkshopId,
  queueOnly,
  onToggleQueueOnly,
  onImportModpack,
}) => {
  const { t } = useTranslation();
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const lastUsedAtRef = useRef<Record<string, number>>({});
  const [warmLimit, setWarmLimit] = useState<number>(() => readWarmTabs());
  const [warmTabIds, setWarmTabIds] = useState<string[]>(() =>
    activeTab ? [activeTab.id] : []
  );
  const [pageScale, setPageScale] = useState<number>(() => readPageScale());

  // The pages are Chromium views in the main process, so their size is a
  // command rather than a style. The stored value is sent once when the browser
  // opens, and a shortcut pressed while a page has focus is reported back here
  // so the control shows the size the page is actually drawn at.
  const changePageScale = React.useCallback((next: number) => {
    const applied = clampPageScale(next);
    setPageScale(applied);
    writePageScale(applied);
    void desktopApi.setBrowserPageScale(applied);
  }, []);

  useEffect(() => {
    void desktopApi.setBrowserPageScale(readPageScale());
    return desktopApi.onBrowserPageScale((next) => {
      setPageScale(next);
      writePageScale(next);
    });
  }, []);


  // Only the dropdown saves the preference; a memory-pressure reduction is
  // session-only, so it never overwrites the user's own choice.
  useEffect(() => {
    setWarmTabIds((prev) => prev.slice(0, warmLimit));
  }, [warmLimit]);

  // When Windows reports high memory use, drop the "Loaded" setting and unload
  // the background tabs right away. Tabs themselves stay open and reload from
  // their saved URL when selected.
  useEffect(() => {
    const unsubscribe = window.electronAPI?.onMemoryPressure?.((event) => {
      if (event.level !== 'high') return;
      setWarmLimit(reduceWarmTabsForMemoryPressure());
      setWarmTabIds(activeTab ? [activeTab.id] : []);
    });
    return () => unsubscribe?.();
  }, [activeTab]);

  useEffect(() => {
    const id = activeTab?.id;
    if (!id) return;
    lastUsedAtRef.current[id] = Date.now();
    setWarmTabIds((prev) => {
      const rest = prev.filter(
        (tabId) => tabId !== id && tabs.some((tab) => tab.id === tabId)
      );
      const next = [id, ...rest].slice(0, warmLimit);
      const unchanged =
        next.length === prev.length && next.every((v, i) => v === prev[i]);
      return unchanged ? prev : next;
    });
  }, [activeTab?.id, tabs, warmLimit]);

  // Discard tabs that have not been used for a while, so memory falls back
  // after browsing instead of staying at the rapid-switch peak forever.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setWarmTabIds((prev) => {
        const next = prev
          .filter(
            (id) =>
              id === activeTabId ||
              now - (lastUsedAtRef.current[id] ?? 0) < DISCARD_IDLE_MS
          )
          .slice(0, warmLimit);
        const unchanged =
          next.length === prev.length && next.every((v, i) => v === prev[i]);
        return unchanged ? prev : next;
      });
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [activeTabId, warmLimit]);

  const [addressInput, setAddressInput] = useState(
    activeTab?.url ?? DEFAULT_WORKSHOP_HOME
  );
  const [bookmarks, setBookmarks] = useState<PageBookmark[]>(() =>
    loadBookmarks()
  );
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [steamStatus, setSteamStatus] =
    useState<SteamServiceStatus | null>(null);
  const [steamCheckBusy, setSteamCheckBusy] = useState(false);
  const [steamWarningDismissed, setSteamWarningDismissed] = useState(false);
  const steamProbeRef = useRef<Promise<void> | null>(null);
  const lastSteamProbeAtRef = useRef(0);

  // Asking Steam directly is the only honest way to know it is having trouble:
  // a blank page in the embedded browser can be anything. A throttled Steam
  // also slows the tab pacing down for the rest of the session.
  //
  // Several tabs can fail at the same moment, so a check is single-flight and
  // rate limited: the first failure starts a probe, the rest join it or are
  // skipped. Otherwise a tab burst would turn into a probe burst and make the
  // rate limiting worse.
  const runSteamStatusCheck = React.useCallback(
    async (options?: { force?: boolean }) => {
      if (!desktopApi.isElectron()) return;
      if (steamProbeRef.current) return steamProbeRef.current;
      const now = Date.now();
      if (
        !options?.force &&
        now - lastSteamProbeAtRef.current < STEAM_PROBE_MIN_INTERVAL_MS
      ) {
        return;
      }
      lastSteamProbeAtRef.current = now;
      const probe = (async () => {
        setSteamCheckBusy(true);
        try {
          const status = await desktopApi.checkSteamStatus();
          if (!status) return;
          setSteamStatus(status);
          setSteamWarningDismissed(false);
        } catch {
          // A failed probe is not evidence of an outage; leave the last verdict.
        } finally {
          setSteamCheckBusy(false);
        }
      })();
      steamProbeRef.current = probe;
      try {
        await probe;
      } finally {
        if (steamProbeRef.current === probe) steamProbeRef.current = null;
      }
    },
    []
  );

  useEffect(() => {
    void runSteamStatusCheck();
  }, [runSteamStatusCheck]);

  const handleTabLoadFailed = React.useCallback(() => {
    void runSteamStatusCheck();
  }, [runSteamStatusCheck]);

  useEffect(() => {
    if (activeTab) {
      setAddressInput(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url]);

  useEffect(() => {
    saveBookmarks(bookmarks);
  }, [bookmarks]);

  if (!activeTab) return null;

  const detectedId =
    activeTab.detectedWorkshopId ?? extractWorkshopId(activeTab.url);
  const addressId = extractWorkshopId(addressInput);
  const quickDownloadId = detectedId ?? addressId;

  const activeQueueEntry = quickDownloadId
    ? queue.find(
        (q) =>
          q.workshopId === quickDownloadId &&
          (q.status === 'Downloading' || q.status === 'Queued')
      )
    : undefined;

  const navigateActiveWebview = (targetUrl: string) => {
    onUpdateTab(activeTab.id, (prev) => ({
      ...prev,
      url: targetUrl,
      detectedWorkshopId: extractWorkshopId(targetUrl),
    }));
    setAddressInput(targetUrl);
    void desktopApi.navigateBrowserTab({ tabId: activeTab.id, url: targetUrl });
  };

  const handleGoBack = () => {
    void desktopApi.browserGoBack(activeTab.id);
  };

  const handleGoForward = () => {
    void desktopApi.browserGoForward(activeTab.id);
  };

  const handleReload = () => {
    if (activeTab.isLoading) {
      void desktopApi.browserStop(activeTab.id);
    } else {
      void desktopApi.browserReload(activeTab.id);
    }
  };

  const handleGoHome = () => {
    navigateActiveWebview(DEFAULT_WORKSHOP_HOME);
  };

  const activeBookmarked = isBookmarked(bookmarks, activeTab.url);

  const handleToggleBookmark = () => {
    if (!activeTab.url) return;
    setBookmarks((prev) =>
      toggleBookmark(prev, { url: activeTab.url, title: activeTab.title })
    );
  };

  const handleOpenBookmark = (bookmark: PageBookmark) => {
    navigateActiveWebview(bookmark.url);
    setShowBookmarks(false);
  };

  const handleRemoveBookmark = (bookmark: PageBookmark) => {
    setBookmarks((prev) => toggleBookmark(prev, bookmark));
  };

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = addressInput.trim();
    if (!raw) {
      handleGoHome();
      return;
    }

    if (/^\d{5,12}$/.test(raw)) {
      navigateActiveWebview(
        `https://steamcommunity.com/sharedfiles/filedetails/?id=${raw}`
      );
      return;
    }

    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      navigateActiveWebview(raw);
      return;
    }

    if (
      /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(raw) &&
      !raw.includes(' ')
    ) {
      navigateActiveWebview(`https://${raw}`);
      return;
    }

    navigateActiveWebview(
      `${DEFAULT_WORKSHOP_HOME}?searchtext=${encodeURIComponent(raw)}`
    );
  };

  const isElectron = Boolean(window.electronAPI?.isElectron);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--bg-canvas)]">
      {/* Quick Action Bar Above Browser Area */}
      <div className="px-4 lg:px-6 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleQueue}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
          >
            <ListOrdered
              className="w-3.5 h-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span className="tabular-nums">
              {t('downloader.viewQueueCount', { count: queueCount })}
            </span>
          </button>

          <label
            title={t('downloader.queueOnlyHint')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)] cursor-pointer select-none hover:border-[var(--border-strong)] transition-colors"
          >
            <input
              type="checkbox"
              checked={queueOnly}
              onChange={(e) => onToggleQueueOnly(e.target.checked)}
              className="w-3.5 h-3.5 accent-[var(--accent)] rounded cursor-pointer"
            />
            <span className="whitespace-nowrap">{t('downloader.queueOnly')}</span>
          </label>

          {onImportModpack && (
            <button
              type="button"
              onClick={onImportModpack}
              title={t(
                'instances.importModpackHint',
                'Install a .rimu-modpack file as a new instance'
              )}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
            >
              <PackageOpen
                className="w-3.5 h-3.5 text-[var(--accent)]"
                aria-hidden="true"
              />
              {t('downloader.importModpack', 'Import modpack…')}
            </button>
          )}

          {quickDownloadId ? (
            <button
              type="button"
              onClick={() => onDownloadWorkshopId(quickDownloadId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {activeQueueEntry
                ? activeQueueEntry.status === 'Downloading'
                  ? t('downloader.downloadingMod', {
                      id: quickDownloadId,
                      progress: activeQueueEntry.progress,
                    })
                  : t('downloader.queuedMod', { id: quickDownloadId })
                : t('downloader.downloadMod', { id: quickDownloadId })}
            </button>
          ) : (
            <span className="text-[12px] text-[var(--text-muted)] px-2">
              {t('downloader.quickDownloadHint')}
            </span>
          )}
        </div>

        <div className="text-[11.5px] font-mono text-[var(--text-muted)] truncate max-w-md">
          SteamCMD ({steamCmdPath || t('downloader.autoDetect')}) →{' '}
          {modsFolderPath || t('downloader.noModsFolder')}
        </div>
      </div>

      {/* Steam status warning: shown only when Steam is not answering normally */}
      {steamStatus && steamStatus.level !== 'ok' && !steamWarningDismissed && (
        <div
          role="status"
          className={`flex flex-wrap items-start gap-2 border-b px-4 py-2 lg:px-6 ${
            steamStatus.level === 'down'
              ? 'border-[var(--status-err)]/40 bg-[var(--status-err)]/10'
              : 'border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10'
          }`}
        >
          <TriangleAlert
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              steamStatus.level === 'down'
                ? 'text-[var(--status-err)]'
                : 'text-[var(--status-warn)]'
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="break-words text-[12.5px] font-medium text-[var(--text-primary)]">
              {steamStatus.message}
            </p>
            <p className="break-words text-[11.5px] text-[var(--text-muted)]">
              {steamStatus.detail}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runSteamStatusCheck({ force: true })}
            disabled={steamCheckBusy}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
          >
            {steamCheckBusy ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCw className="h-3 w-3" aria-hidden="true" />
            )}
            {t('downloader.checkAgain')}
          </button>
          <button
            type="button"
            onClick={() => setSteamWarningDismissed(true)}
            aria-label={t('downloader.dismissSteamWarning')}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Multi-Tab Browser Bar */}
      <div className="bg-[var(--bg-topbar)] border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-1 px-3 pt-2 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                title={
                  isActive
                    ? tab.url
                    : t('downloader.inactiveTabHint')
                }
                className={`group flex items-center gap-2 max-w-[240px] min-w-[140px] pl-3 pr-2 py-1.5 rounded-t-md border border-b-0 cursor-pointer select-none transition-colors ${
                  isActive
                    ? 'bg-[var(--bg-surface-elevated)] border-[var(--border-strong)] text-[var(--text-heading)]'
                    : 'bg-[var(--bg-canvas)] border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Globe
                  className={`w-3.5 h-3.5 shrink-0 ${
                    tab.isLoading
                      ? 'text-[var(--accent)] animate-pulse'
                      : 'text-[var(--text-muted)]'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[12px] font-medium truncate flex-1">
                  {tab.title || t('downloader.defaultTabTitle')}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  aria-label={t('downloader.closeTab', { title: tab.title })}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => onNewTab(DEFAULT_WORKSHOP_HOME)}
            title={t('downloader.newTabWorkshop')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 mb-0.5 rounded text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {t('downloader.newTab')}
          </button>

          <label
            title={t('downloader.loadedTabsHint')}
            className="inline-flex items-center gap-1 ml-1 mb-0.5 px-2 py-1 rounded text-[11.5px] text-[var(--text-muted)] whitespace-nowrap shrink-0"
          >
            {t('downloader.loaded')}
            <select
              value={warmLimit}
              onChange={(e) => {
                const next = Number(e.target.value);
                setWarmLimit(next);
                writeWarmTabs(next);
              }}
              aria-label={t('downloader.loadedTabsAria')}
              className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded px-1 py-0.5 text-[11.5px] text-[var(--text-primary)]"
            >
              {WARM_TABS_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <div
            title={t('downloader.pageScaleHint')}
            className="inline-flex items-center gap-1 ml-1 mb-0.5 px-2 py-1 rounded text-[11.5px] text-[var(--text-muted)] whitespace-nowrap shrink-0"
          >
            {t('downloader.pageScale')}
            <span className="inline-flex items-center overflow-hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => changePageScale(pageScale - PAGE_SCALE_STEP)}
                aria-label={t('downloader.pageScaleDown')}
                className="px-1.5 text-[12px] leading-5 text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => changePageScale(DEFAULT_PAGE_SCALE)}
                aria-label={t('downloader.pageScaleReset')}
                className="border-x border-[var(--border-subtle)] px-1 text-[11px] leading-5 tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                {Math.round(pageScale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => changePageScale(pageScale + PAGE_SCALE_STEP)}
                aria-label={t('downloader.pageScaleUp')}
                className="px-1.5 text-[12px] leading-5 text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                +
              </button>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowBookmarks((v) => !v)}
            aria-expanded={showBookmarks}
            title={t('downloader.bookmarks')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 mb-0.5 rounded text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              showBookmarks
                ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
            {t('downloader.bookmarkCount', { count: bookmarks.length })}
          </button>

          <button
            type="button"
            onClick={() => onNewTab('https://www.google.com/')}
            title={t('downloader.openGoogle')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 mb-0.5 rounded text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] whitespace-nowrap shrink-0 transition-colors"
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            {t('downloader.google')}
          </button>
        </div>

        {showBookmarks && (
          <div className="px-3 py-2 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
            {bookmarks.length === 0 ? (
              <span className="text-[12px] text-[var(--text-muted)]">
                {t('downloader.noBookmarks')}
              </span>
            ) : (
              bookmarks.map((bookmark) => (
                <span
                  key={bookmark.url}
                  className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-md bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenBookmark(bookmark)}
                    title={bookmark.url}
                    className="max-w-[220px] truncate text-[12px] text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors"
                  >
                    {bookmark.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveBookmark(bookmark)}
                    aria-label={t('downloader.removeBookmark', {
                      title: bookmark.title,
                    })}
                    className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}
          </div>
        )}

        {/* Browser Navigation & URL / Search Bar */}
        <form
          onSubmit={handleAddressSubmit}
          className="flex items-center gap-2 px-3 py-2 bg-[var(--bg-surface-elevated)] border-t border-[var(--border-subtle)]"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!activeTab.canGoBack}
              onClick={handleGoBack}
              aria-label={t('downloader.back')}
              className="p-1.5 rounded text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!activeTab.canGoForward}
              onClick={handleGoForward}
              aria-label={t('downloader.forward')}
              className="p-1.5 rounded text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReload}
              aria-label={
                activeTab.isLoading
                  ? t('downloader.stopLoading')
                  : t('downloader.reloadPage')
              }
              className="p-1.5 rounded text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <RotateCw
                className={`w-4 h-4 ${activeTab.isLoading ? 'animate-spin text-[var(--accent)]' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={handleGoHome}
              title={t('downloader.homeWithUrl', { url: DEFAULT_WORKSHOP_HOME })}
              aria-label={t('downloader.home')}
              className="p-1.5 rounded text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <Home className="w-4 h-4" />
            </button>
          </div>

          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              aria-label={t('downloader.addressAria')}
              placeholder={t('downloader.addressPlaceholder')}
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
            />
          </div>

          <button
            type="submit"
            className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
          >
            {t('downloader.go')}
          </button>

          {activeTab.url && (
            <a
              href={activeTab.url}
              target="_blank"
              rel="noreferrer"
              title={t('downloader.openExternal')}
              className="p-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <button
            type="button"
            onClick={handleToggleBookmark}
            aria-pressed={activeBookmarked}
            title={
              activeBookmarked
                ? t('downloader.unbookmark')
                : t('downloader.bookmarkPage')
            }
            className={`p-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border transition-colors ${
              activeBookmarked
                ? 'border-[var(--accent)]/60 text-[var(--accent)]'
                : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Star
              className={`w-3.5 h-3.5 ${activeBookmarked ? 'fill-current' : ''}`}
            />
          </button>
        </form>
      </div>

      {/* Steam Browser Pane (Chromium views owned by the main process) */}
      <div className="relative flex-1 min-h-0 bg-[var(--bg-canvas)]">
        {isElectron ? (
          // Every mounted surface is a separate Chromium renderer (~100 MB+),
          // so only recently used tabs keep one; the rest are tab-bar entries
          // that reload from their saved URL when selected.
          tabs.map((tab) =>
            warmTabIds.includes(tab.id) ? (
              <BrowserTabSurface
                key={tab.id}
                tab={tab}
                isActive={tab.id === activeTab.id}
                onUpdateTab={onUpdateTab}
                onSubscribeMod={onDownloadWorkshopId}
                onLoadFailed={handleTabLoadFailed}
              />
            ) : (
              <div
                key={tab.id}
                className="absolute inset-0 z-0 invisible pointer-events-none"
                aria-hidden="true"
              />
            )
          )
        ) : (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <Globe className="w-10 h-10 text-[var(--accent)] mb-3" />
            <h3 className="font-display text-lg font-semibold text-[var(--text-heading)]">
              {t('downloader.webviewRequiredTitle')}
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] max-w-md mt-1">
              {t('downloader.webviewRequiredBody')}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
