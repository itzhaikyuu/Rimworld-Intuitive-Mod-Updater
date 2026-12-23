import type { BrowserWindow } from 'electron';
import { screen, WebContentsView } from 'electron';
import type {
  BrowserTabBounds,
  BrowserTabEventPayload,
} from '../src/types/mods';
import {
  clampPageScale,
  DEFAULT_PAGE_SCALE,
  PAGE_SCALE_STEP,
} from '../src/utils/browserPrefs';
import { extractWorkshopIdFromUrl } from './workshop';
import { steamLoadGate } from './steamLoadGate';
import {
  buildDownloadCollectionScript,
  buildRequiredDlcScript,
  buildWorkshopStatusScript,
  DOWNLOAD_COLLECTION_CSS,
  INSTALL_STEAM_HIDE_CSS,
  REQUIRED_DLC_STATUS_CSS,
  SUBSCRIBE_CLICK_MESSAGE,
  SUBSCRIBE_HOOK_SOURCE,
  WORKSHOP_STATUS_CSS,
  WORKSHOP_SUBSCRIBE_LABEL_CSS,
  type WorkshopItemStatus,
} from './steamPageScripts';

/** Steam's Workshop pages keep their own cookies in this partition. */
const STEAM_PARTITION = 'persist:steam-workshop';

/** A load that never reports back must not hold a gate slot forever. */
const SLOT_TIMEOUT_MS = 20_000;

/**
 * Steam's pages are a fixed-width layout, so their layout does not change much
 * with the window: a page shown full screen already looks right. A windowed
 * window is therefore scaled down against the display width, which keeps the
 * page's layout stable and only shrinks it to the space it has.
 *
 * On top of that shrink the user can make the page larger or smaller, which is
 * what these bounds limit.
 */
const MIN_PAGE_ZOOM = 0.4;
const MAX_PAGE_ZOOM = 1.5;

interface BrowserTabState {
  view: WebContentsView;
  url: string;
  /** Whether the view is currently in the window's view tree. */
  attached: boolean;
  /** Frees the load gate slot this tab's load holds, if any. */
  releaseSlot: (() => void) | null;
}

/**
 * Which DLC the active load order has enabled, read from the main process
 * (which owns the config, the game folder and ModsConfig.xml). The Workshop
 * pages only ever see the answer as marks, so it is asked for once per
 * document.
 */
type EnabledDlcProvider = () => Promise<readonly string[]>;
let enabledDlcProvider: EnabledDlcProvider = async () => [];

export function setEnabledDlcProvider(provider: EnabledDlcProvider): void {
  enabledDlcProvider = provider;
}

/**
 * Whether one Workshop item is installed, and whether it is outdated. The main
 * process owns the Mods folder and the config, so it answers; the page only
 * ever sees the resulting mark.
 */
type WorkshopStatusProvider = (
  workshopId: string
) => Promise<WorkshopItemStatus | null>;
let workshopStatusProvider: WorkshopStatusProvider = async () => null;

export function setWorkshopItemStatusProvider(
  provider: WorkshopStatusProvider
): void {
  workshopStatusProvider = provider;
}

const tabs = new Map<string, BrowserTabState>();
let owner: BrowserWindow | null = null;
let activeTabId: string | null = null;
/** Where the renderer's browser pane sits, in window DIPs. */
let paneBounds: BrowserTabBounds = { x: 0, y: 0, width: 0, height: 0 };
/** The user's Steam page size, applied on top of the windowed shrink. */
let pageScale = DEFAULT_PAGE_SCALE;

function send(event: BrowserTabEventPayload): void {
  if (!owner || owner.isDestroyed()) return;
  owner.webContents.send('browser:event', event);
}

function sendOpenTab(url: string): void {
  if (!owner || owner.isDestroyed()) return;
  owner.webContents.send('browser:open-tab', url);
}

function attach(state: BrowserTabState): void {
  if (state.attached || !owner || owner.isDestroyed()) return;
  try {
    owner.contentView.addChildView(state.view);
    state.attached = true;
  } catch {
    // The window is closing; the view is closed with it.
  }
}

function detach(state: BrowserTabState): void {
  if (!state.attached || !owner || owner.isDestroyed()) return;
  try {
    owner.contentView.removeChildView(state.view);
  } catch {
    // Already out of the tree.
  }
  state.attached = false;
}

/**
 * Places every page: the active tab covers the renderer's browser pane, and a
 * background tab is taken out of the view tree. A removed view keeps its page
 * running, it just stops being drawn over the UI.
 *
 * This is the whole point of owning the pages here: a resize, maximize or
 * unmaximize changes the pane's rectangle, and the view is placed on that
 * rectangle in the same event instead of a CSS box the guest has to follow.
 */
function applyBounds(): void {
  for (const [tabId, state] of tabs) {
    const isActive = tabId === activeTabId;
    if (isActive && paneBounds.width > 0 && paneBounds.height > 0) {
      attach(state);
      state.view.setBounds({
        x: Math.round(paneBounds.x),
        y: Math.round(paneBounds.y),
        width: Math.round(paneBounds.width),
        height: Math.round(paneBounds.height),
      });
      // Full screen and maximized windows sit at the display's width and are
      // shown at 100%; a smaller window gets a smaller page, so the same page is
      // simply scaled to the space it has. The square root of the width ratio
      // keeps that readable, and the user's own page size scales on top of it.
      //
      // This is applied on every placement, never remembered: Chromium keeps a
      // zoom per site in the persistent session, so a stale value from an
      // earlier run would otherwise stay on the page forever.
      const displayWidth = owner
        ? screen.getDisplayMatching(owner.getBounds()).size.width
        : paneBounds.width;
      const widthRatio = paneBounds.width / Math.max(1, displayWidth);
      const zoom = Math.max(
        MIN_PAGE_ZOOM,
        Math.min(MAX_PAGE_ZOOM, Math.sqrt(widthRatio) * pageScale)
      );
      state.view.webContents.setZoomFactor(zoom);
    } else {
      detach(state);
    }
  }
}

function emitNavState(tabId: string, view: WebContentsView): void {
  const contents = view.webContents;
  send({
    tabId,
    kind: 'nav',
    url: contents.getURL(),
    canGoBack: contents.navigationHistory.canGoBack(),
    canGoForward: contents.navigationHistory.canGoForward(),
  });
}

function wire(tabId: string, view: WebContentsView): void {
  const contents = view.webContents;

  // The page has focus while the user is reading it, so its own web contents
  // receives the keys and the window's UI never sees them.
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) {
      return;
    }
    if (handlePageScaleShortcut(input.key)) event.preventDefault();
  });

  // Steam opens many links in a popup (target="_blank"). Left to Chromium that
  // becomes an unmanaged window with no RIMU toolbar, so the URL is handed to
  // the renderer, which opens it as a normal browser tab instead.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) sendOpenTab(url);
    return { action: 'deny' };
  });

  contents.on('did-start-loading', () => {
    send({ tabId, kind: 'loading', isLoading: true });
  });

  contents.on('did-stop-loading', () => {
    tabs.get(tabId)?.releaseSlot?.();
    send({ tabId, kind: 'loading', isLoading: false });
    emitNavState(tabId, view);
  });

  contents.on('did-navigate', () => emitNavState(tabId, view));
  contents.on('did-navigate-in-page', () => emitNavState(tabId, view));

  contents.on('page-title-updated', (event, title) => {
    event.preventDefault();
    if (title.trim()) send({ tabId, kind: 'title', title: title.trim() });
  });

  contents.on('dom-ready', async () => {
    contents.executeJavaScript(SUBSCRIBE_HOOK_SOURCE).catch(() => {});
    // Browser-level CSS, so it still works on pages that block injected
    // scripts with their CSP. Re-applying it on every document is harmless.
    contents.insertCSS(INSTALL_STEAM_HIDE_CSS, { cssOrigin: 'user' }).catch(
      () => {}
    );
    contents
      .insertCSS(WORKSHOP_SUBSCRIBE_LABEL_CSS, { cssOrigin: 'user' })
      .catch(() => {});
    contents
      .insertCSS(DOWNLOAD_COLLECTION_CSS, { cssOrigin: 'user' })
      .catch(() => {});
    send({ tabId, kind: 'ready' });
    // Reading the config, the game folder and ModsConfig.xml is a moment slower
    // than the page, so the DLC marks arrive once it is done rather than
    // delaying the page.
    const enabledDlc = await enabledDlcProvider().catch(() => []);
    contents
      .insertCSS(REQUIRED_DLC_STATUS_CSS, { cssOrigin: 'user' })
      .catch(() => {});
    contents
      .executeJavaScript(buildRequiredDlcScript(enabledDlc))
      .catch(() => {});
    // "Installed" and "Update available", read for this item only. A page
    // that is not an item (the browse list, a collection) has no id and gets
    // nothing; the answer is asked for after the page is already readable, so
    // a slow disk never holds the page up.
    const pageUrl = contents.getURL();
    const pageItemId = pageUrl ? extractWorkshopIdFromUrl(pageUrl) : null;
    if (!pageItemId) return;
    // A collection page gets RIMU's own Download collection button; the script
    // checks for collection members, so an item page is left as it is.
    contents
      .executeJavaScript(buildDownloadCollectionScript(pageItemId))
      .catch(() => {});
    const itemStatus = await workshopStatusProvider(pageItemId).catch(
      () => null
    );
    contents
      .insertCSS(WORKSHOP_STATUS_CSS, { cssOrigin: 'user' })
      .catch(() => {});
    contents
      .executeJavaScript(buildWorkshopStatusScript(itemStatus))
      .catch(() => {});
  });

  contents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, _validatedUrl, isMainFrame) => {
      // -3 is ABORTED, which a normal navigation away also reports.
      if (!isMainFrame || errorCode === -3) return;
      tabs.get(tabId)?.releaseSlot?.();
      send({ tabId, kind: 'failed', errorDescription });
    }
  );

  // The subscribe hook reports its click through the page's console; this is the
  // only channel a page without a preload can use.
  contents.on('console-message', (event) => {
    const message = (event as unknown as { message?: string }).message ?? '';
    if (!message.includes(SUBSCRIBE_CLICK_MESSAGE)) return;
    const url = contents.getURL();
    // A clicked member control names its own item; without one (the item page,
    // or RIMU's own Download collection button) the page URL's id is used.
    const idMatch = message.match(/RIMU_SUBSCRIBE_CLICK:(\d{5,12})/);
    const workshopId =
      idMatch?.[1] || (url ? extractWorkshopIdFromUrl(url) : null);
    if (workshopId) send({ tabId, kind: 'subscribe', workshopId, url });
  });

  // The page's own right-click menu is replaced by RIMU's mod menu, positioned
  // in the window by adding the pane's offset to the page's coordinates.
  //
  // The menu is renderer DOM and the page is a view drawn over that DOM, so the
  // page has to leave the window before the menu can be seen: the renderer
  // reports zero bounds while the menu is open. To keep the pane from going
  // blank, a picture of the page is taken first and sent along, and the
  // renderer draws it under the menu.
  contents.on('context-menu', async (_event, params) => {
    if (!owner || owner.isDestroyed()) return;
    let snapshot = '';
    try {
      const image = await contents.capturePage();
      if (!image.isEmpty()) {
        snapshot = `data:image/jpeg;base64,${image
          .toJPEG(80)
          .toString('base64')}`;
      }
    } catch {
      // A page that cannot be pictured still gets its menu, over a blank pane.
    }
    if (!owner || owner.isDestroyed()) return;
    owner.webContents.send('workshop:context-menu', {
      x: Math.round(paneBounds.x + params.x),
      y: Math.round(paneBounds.y + params.y),
      snapshot,
      pane: {
        x: Math.round(paneBounds.x),
        y: Math.round(paneBounds.y),
        width: Math.round(paneBounds.width),
        height: Math.round(paneBounds.height),
      },
      linkUrl: params.linkURL || '',
      pageUrl: params.pageURL || '',
      linkWorkshopId: params.linkURL
        ? extractWorkshopIdFromUrl(params.linkURL)
        : null,
      pageWorkshopId: params.pageURL
        ? extractWorkshopIdFromUrl(params.pageURL)
        : null,
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
    });
  });
}

/**
 * Starts loading a page through the shared gate, so a burst of tabs is paced
 * instead of hitting Steam all at once.
 */
async function load(
  tabId: string,
  url: string
): Promise<{ ok: boolean; error?: string }> {
  const state = tabs.get(tabId);
  if (!state) {
    return { ok: false, error: 'That browser tab no longer exists.' };
  }

  state.releaseSlot?.();
  await steamLoadGate.acquire();

  let released = false;
  let timer: NodeJS.Timeout | null = null;
  const release = () => {
    if (released) return;
    released = true;
    if (timer) clearTimeout(timer);
    if (state.releaseSlot === release) state.releaseSlot = null;
    steamLoadGate.release();
  };
  timer = setTimeout(release, SLOT_TIMEOUT_MS);
  state.releaseSlot = release;
  state.url = url;

  try {
    await state.view.webContents.loadURL(url);
  } catch {
    release();
    return { ok: false, error: 'The page could not be loaded.' };
  }
  return { ok: true };
}

/** Opens a page in a browser tab, creating its view the first time. */
export async function createOrNavigateBrowserTab(params: {
  tabId: string;
  url: string;
}): Promise<{ ok: boolean; error?: string }> {
  const tabId = params.tabId.trim();
  const url = params.url.trim();
  if (!tabId) return { ok: false, error: 'A browser tab needs an id.' };
  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, error: 'Only http and https pages can be opened.' };
  }

  const existing = tabs.get(tabId);
  if (existing) {
    const result = await load(tabId, url);
    applyBounds();
    return result;
  }

  const view = new WebContentsView({
    webPreferences: {
      partition: STEAM_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  tabs.set(tabId, { view, url, attached: false, releaseSlot: null });
  wire(tabId, view);
  const result = await load(tabId, url);
  applyBounds();
  return result;
}

/** Closes a tab's page, which is what frees its Chromium renderer. */
export function closeBrowserTab(tabId: string): void {
  const state = tabs.get(tabId);
  if (!state) return;
  state.releaseSlot?.();
  detach(state);
  tabs.delete(tabId);
  if (activeTabId === tabId) activeTabId = null;
  try {
    state.view.webContents.close();
  } catch {
    // Already gone; nothing left to release.
  }
  applyBounds();
}

export function closeAllBrowserTabs(): void {
  for (const tabId of [...tabs.keys()]) closeBrowserTab(tabId);
  activeTabId = null;
}

/** Shows one tab's page and hides every other one. */
export function setActiveBrowserTab(tabId: string): void {
  activeTabId = tabs.has(tabId) ? tabId : null;
  applyBounds();
}

/** The rectangle the renderer's browser pane occupies, in window DIPs. */
export function setBrowserPaneBounds(bounds: BrowserTabBounds): void {
  paneBounds = {
    x: Number.isFinite(bounds.x) ? bounds.x : 0,
    y: Number.isFinite(bounds.y) ? bounds.y : 0,
    width: Math.max(0, Number.isFinite(bounds.width) ? bounds.width : 0),
    height: Math.max(0, Number.isFinite(bounds.height) ? bounds.height : 0),
  };
  applyBounds();
}

function contentsOf(tabId: string) {
  return tabs.get(tabId)?.view.webContents ?? null;
}

export function goBackBrowserTab(tabId: string): boolean {
  const contents = contentsOf(tabId);
  if (!contents || !contents.navigationHistory.canGoBack()) return false;
  contents.navigationHistory.goBack();
  return true;
}

export function goForwardBrowserTab(tabId: string): boolean {
  const contents = contentsOf(tabId);
  if (!contents || !contents.navigationHistory.canGoForward()) return false;
  contents.navigationHistory.goForward();
  return true;
}

export function reloadBrowserTab(tabId: string): void {
  contentsOf(tabId)?.reload();
}

export function stopBrowserTab(tabId: string): void {
  contentsOf(tabId)?.stop();
}

/**
 * Sets how large the Steam pages are drawn, as a factor on the size the window
 * gives them. Returns the value that was applied, so the caller can show the
 * clamped answer instead of the one it asked for.
 */
export function setBrowserPageScale(scale: number): number {
  pageScale = clampPageScale(scale);
  applyBounds();
  if (owner && !owner.isDestroyed()) {
    owner.webContents.send('browser:page-scale', pageScale);
  }
  return pageScale;
}

/**
 * Ctrl + / Ctrl - / Ctrl 0, for whichever web contents has focus. Handled here
 * because the keys usually go to the page, not to the window's own UI.
 */
export function handlePageScaleShortcut(key: string): boolean {
  switch (key) {
    case '+':
    case '=':
      setBrowserPageScale(pageScale + PAGE_SCALE_STEP);
      return true;
    case '-':
    case '_':
      setBrowserPageScale(pageScale - PAGE_SCALE_STEP);
      return true;
    case '0':
      setBrowserPageScale(DEFAULT_PAGE_SCALE);
      return true;
    default:
      return false;
  }
}

/**
 * Connects the pages to the window: resizing, maximizing and unmaximizing move
 * the pane, so the active view is placed again and the renderer is asked for
 * the pane's new rectangle.
 */
export function initBrowserTabs(win: BrowserWindow): void {
  owner = win;

  // The same page size shortcuts while the window's own UI has focus.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) {
      return;
    }
    if (handlePageScaleShortcut(input.key)) event.preventDefault();
  });

  const relayout = () => {
    if (win.isDestroyed()) return;
    applyBounds();
    win.webContents.send('browser:relayout');
  };

  win.on('resize', relayout);
  win.on('maximize', relayout);
  win.on('unmaximize', relayout);
  win.on('restore', relayout);
  win.on('enter-full-screen', relayout);
  win.on('leave-full-screen', relayout);

  win.on('closed', () => {
    closeAllBrowserTabs();
    owner = null;
  });
}
