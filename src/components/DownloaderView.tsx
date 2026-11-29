import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  ExternalLink,
  Globe,
  Home,
  ListOrdered,
  Plus,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import { DEFAULT_WORKSHOP_HOME } from '../data/mockData';
import type { BrowserTab, QueueItem } from '../types/mods';
import type { WebViewElement } from '../types/electron';
import { extractWorkshopId } from '../utils/desktopApi';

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
}

interface WebviewTabPaneProps {
  tab: BrowserTab;
  isActive: boolean;
  registerWebview: (id: string, el: WebViewElement | null) => void;
  onUpdateTab: (id: string, updater: (tab: BrowserTab) => BrowserTab) => void;
}

const WebviewTabPane: React.FC<WebviewTabPaneProps> = ({
  tab,
  isActive,
  registerWebview,
  onUpdateTab,
}) => {
  const elRef = useRef<WebViewElement | null>(null);
  const initialSrcRef = useRef(tab.url || DEFAULT_WORKSHOP_HOME);

  useEffect(() => {
    const webview = elRef.current;
    registerWebview(tab.id, webview);
    if (!webview) return;

    const syncNavState = () => {
      try {
        const currentUrl = webview.getURL() || tab.url;
        const canGoBack = webview.canGoBack();
        const canGoForward = webview.canGoForward();
        const detectedWorkshopId = extractWorkshopId(currentUrl);
        onUpdateTab(tab.id, (prev) => ({
          ...prev,
          url: currentUrl,
          canGoBack,
          canGoForward,
          detectedWorkshopId,
        }));
      } catch {
        // webview may not be ready yet
      }
    };

    const handleStartLoading = () => {
      onUpdateTab(tab.id, (prev) => ({ ...prev, isLoading: true }));
    };

    const handleStopLoading = () => {
      onUpdateTab(tab.id, (prev) => ({ ...prev, isLoading: false }));
      syncNavState();
    };

    const handleNavigate = (e: Event) => {
      const navUrl = (e as Event & { url?: string }).url;
      if (!navUrl) {
        syncNavState();
        return;
      }
      const detectedWorkshopId = extractWorkshopId(navUrl);
      let canGoBack = false;
      let canGoForward = false;
      try {
        canGoBack = webview.canGoBack();
        canGoForward = webview.canGoForward();
      } catch {
        // ignore before dom-ready
      }
      onUpdateTab(tab.id, (prev) => ({
        ...prev,
        url: navUrl,
        canGoBack,
        canGoForward,
        detectedWorkshopId,
      }));
    };

    const handleTitleUpdate = (e: Event) => {
      const nextTitle = (e as Event & { title?: string }).title;
      if (nextTitle && nextTitle.trim()) {
        onUpdateTab(tab.id, (prev) => ({
          ...prev,
          title: nextTitle.trim(),
        }));
      }
    };

    const handleDomReady = () => {
      syncNavState();
    };

    webview.addEventListener('did-start-loading', handleStartLoading);
    webview.addEventListener('did-stop-loading', handleStopLoading);
    webview.addEventListener('did-navigate', handleNavigate);
    webview.addEventListener('did-navigate-in-page', handleNavigate);
    webview.addEventListener('page-title-updated', handleTitleUpdate);
    webview.addEventListener('dom-ready', handleDomReady);

    return () => {
      webview.removeEventListener('did-start-loading', handleStartLoading);
      webview.removeEventListener('did-stop-loading', handleStopLoading);
      webview.removeEventListener('did-navigate', handleNavigate);
      webview.removeEventListener('did-navigate-in-page', handleNavigate);
      webview.removeEventListener('page-title-updated', handleTitleUpdate);
      webview.removeEventListener('dom-ready', handleDomReady);
      registerWebview(tab.id, null);
    };
  }, [tab.id, onUpdateTab, registerWebview]);

  return (
    <div
      className={
        isActive
          ? 'absolute inset-0 z-10 flex flex-col bg-[var(--bg-canvas)]'
          : 'absolute inset-0 z-0 invisible pointer-events-none flex flex-col'
      }
    >
      <webview
        ref={elRef}
        src={initialSrcRef.current}
        partition="persist:steam-workshop"
        className="w-full h-full flex-1 border-0 bg-white"
      />
    </div>
  );
};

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
}) => {
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const [addressInput, setAddressInput] = useState(
    activeTab?.url ?? DEFAULT_WORKSHOP_HOME
  );
  const webviewsRef = useRef<Record<string, WebViewElement | null>>({});

  const registerWebview = React.useCallback(
    (id: string, el: WebViewElement | null) => {
      webviewsRef.current[id] = el;
    },
    []
  );

  useEffect(() => {
    if (activeTab) {
      setAddressInput(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url]);

  if (!activeTab) return null;

  const activeWebview = webviewsRef.current[activeTab.id];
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
    if (activeWebview) {
      activeWebview.loadURL(targetUrl).catch(() => {});
    }
  };

  const handleGoBack = () => {
    if (activeWebview && activeWebview.canGoBack()) {
      activeWebview.goBack();
    }
  };

  const handleGoForward = () => {
    if (activeWebview && activeWebview.canGoForward()) {
      activeWebview.goForward();
    }
  };

  const handleReload = () => {
    if (!activeWebview) return;
    if (activeTab.isLoading) {
      activeWebview.stop();
    } else {
      activeWebview.reload();
    }
  };

  const handleGoHome = () => {
    navigateActiveWebview(DEFAULT_WORKSHOP_HOME);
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
            <span className="tabular-nums">View Queue ({queueCount})</span>
          </button>

          {quickDownloadId ? (
            <button
              type="button"
              onClick={() => onDownloadWorkshopId(quickDownloadId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[12.5px] font-semibold text-[var(--accent-fg)] whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {activeQueueEntry
                ? activeQueueEntry.status === 'Downloading'
                  ? `Downloading ${quickDownloadId} (${activeQueueEntry.progress}%)`
                  : `Queued (${quickDownloadId})`
                : `Download Mod (${quickDownloadId})`}
            </button>
          ) : (
            <span className="text-[12px] text-[var(--text-muted)] px-2">
              Open a Workshop item or right-click any mod link to queue for SteamCMD
            </span>
          )}
        </div>

        <div className="text-[11.5px] font-mono text-[var(--text-muted)] truncate max-w-md">
          SteamCMD ({steamCmdPath}) → {modsFolderPath}
        </div>
      </div>

      {/* Multi-Tab Browser Bar */}
      <div className="bg-[var(--bg-topbar)] border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-1 px-3 pt-2 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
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
                  {tab.title || 'RimWorld Workshop'}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  aria-label={`Close ${tab.title} tab`}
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
            title="New Tab (RimWorld Workshop)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 mb-0.5 rounded text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Tab
          </button>
        </div>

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
              aria-label="Back"
              className="p-1.5 rounded text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!activeTab.canGoForward}
              onClick={handleGoForward}
              aria-label="Forward"
              className="p-1.5 rounded text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReload}
              aria-label={activeTab.isLoading ? 'Stop loading' : 'Reload page'}
              className="p-1.5 rounded text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <RotateCw
                className={`w-4 h-4 ${activeTab.isLoading ? 'animate-spin text-[var(--accent)]' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={handleGoHome}
              title={`Home (${DEFAULT_WORKSHOP_HOME})`}
              aria-label="Home"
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
              aria-label="Workshop URL, Mod ID, or search query"
              placeholder="Enter Steam Workshop URL, numeric Mod ID, or search mods..."
              className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none font-mono text-[12px] text-[var(--text-primary)]"
            />
          </div>

          <button
            type="submit"
            className="px-3 py-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] whitespace-nowrap transition-colors"
          >
            Go
          </button>

          {activeTab.url && (
            <a
              href={activeTab.url}
              target="_blank"
              rel="noreferrer"
              title="Open current URL in system browser"
              className="p-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </form>
      </div>

      {/* Real Electron Webview Viewport */}
      <div className="relative flex-1 min-h-0 bg-[var(--bg-canvas)]">
        {isElectron ? (
          tabs.map((tab) => (
            <WebviewTabPane
              key={tab.id}
              tab={tab}
              isActive={tab.id === activeTab.id}
              registerWebview={registerWebview}
              onUpdateTab={onUpdateTab}
            />
          ))
        ) : (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <Globe className="w-10 h-10 text-[var(--accent)] mb-3" />
            <h3 className="font-display text-lg font-semibold text-[var(--text-heading)]">
              Electron Webview Host Required
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] max-w-md mt-1">
              Live Steam Workshop browsing via &lt;webview&gt; runs inside the
              RimWorld Mod Updater Electron desktop window.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
