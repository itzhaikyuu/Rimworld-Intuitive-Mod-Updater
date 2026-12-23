export const SUBSCRIBE_CLICK_MESSAGE = 'RIMU_SUBSCRIBE_CLICK';

/**
 * Installed into the Steam Workshop page inside each browser view. Steam's own
 * Subscribe handler is blocked and the click is reported back to RIMU through
 * the page's console, so the mod is downloaded with SteamCMD instead of being
 * subscribed in Steam.
 *
 * Steam's item page renders the control as
 *   <a id="SubscribeItemBtn" onclick="SubscribeItem('id','294100')">
 *     <div class="subscribeOption subscribe selected">Subscribe</div>
 *   </a>
 * so both the wrapper and the inner option are matched.
 *
 * Kept as a string because it has to run in the guest page, not the main
 * process.
 */
export const SUBSCRIBE_HOOK_SOURCE = `(() => {
  if (window.__rimuSubscribeHook) return;
  window.__rimuSubscribeHook = true;

  const blockSteamSubscribe = () => {
    ['SubscribeItem', 'SubscribeCollection'].forEach((name) => {
      try {
        if (typeof window[name] === 'function') window[name] = () => false;
      } catch (error) {
        // read-only global; the capture handler below still blocks the click
      }
    });
  };
  blockSteamSubscribe();
  let ticks = 0;
  const timer = setInterval(() => {
    blockSteamSubscribe();
    ticks += 1;
    if (ticks >= 20) clearInterval(timer);
  }, 500);

  // Which item the click is for: Steam's collection page puts one Subscribe
  // control on every member, so the page URL alone would name the collection
  // and queue all of it. The control's own item id wins when it has one.
  const itemIdFor = (control, target) => {
    for (const el of [control, target]) {
      if (!el || !el.closest) continue;
      const withClick =
        el.getAttribute && el.getAttribute('onclick')
          ? el
          : el.closest('[onclick]');
      if (withClick) {
        const onclick = withClick.getAttribute('onclick') || '';
        const match = onclick.match(/SubscribeItem\\s*\\(\\s*['"]?(\\d{5,12})/);
        if (match) return match[1];
      }
      const own =
        (el.getAttribute &&
          (el.getAttribute('data-publishedfileid') || el.getAttribute('data-id'))) ||
        '';
      if (/^\\d{5,12}$/.test(own)) return own;
    }
    const block =
      (control.closest &&
        control.closest('.collectionItem, .collectionItemDetails')) ||
      (target.closest &&
        target.closest('.collectionItem, .collectionItemDetails'));
    if (!block) return '';
    const link = block.querySelector('a[href*="?id="]');
    const href = link ? link.getAttribute('href') || '' : '';
    const match = href.match(/[?&]id=(\\d{5,12})/);
    return match ? match[1] : '';
  };

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!target || !target.closest) return;
    const control =
      target.closest('a,button') || target.closest('.subscribeOption, .subscribe');
    if (!control) return;
    const href = (control.getAttribute('href') || '').toLowerCase();
    const label = (control.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
    if (href.includes('unsubscribe') || label.indexOf('unsubscribe') === 0) return;
    const wrapped =
      control.closest(
        '.subscribeButton, .subscribe, #SubscribeItemBtn, .workshopItemSubscribe, .btn_subscribe'
      ) || target.closest('.subscribeOption, .subscribe');
    const isSubscribeHref = href.includes('subscribeitem');
    const isSubscribeLabel = label === 'subscribe' || label === 'subscribe to download';
    if (!wrapped && !isSubscribeHref && !isSubscribeLabel) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const itemId = itemIdFor(control, target);
    console.log('${SUBSCRIBE_CLICK_MESSAGE}' + (itemId ? ':' + itemId : ''));
  }, true);
})();`;

/**
 * The Workshop item page's subscribe control reads "Subscribe", but in RIMU a
 * click on it downloads the mod with SteamCMD instead of subscribing to it in
 * Steam, so the label says what the click does.
 *
 * Steam renders the control as
 *   <a id="SubscribeItemBtn" onclick="SubscribeItem( 'id', '294100' )">
 *     <div id="SubscribeItemOptionAdd" class="subscribeOption subscribe selected">
 *       Subscribe
 *     </div>
 *     <div id="SubscribeItemOptionSubscribed" class="subscribeOption subscribed">
 *       Subscribed
 *     </div>
 *   </a>
 * so only the add option is renamed; the Subscribed state keeps its own label.
 *
 * CSS cannot rewrite text, so the original label is collapsed to zero size and
 * a generated one is drawn in its place at the size the page uses (15px, the
 * same colour and weight it inherits). Inserted through
 * `webContents.insertCSS` for the same reason as the rules below: the label is
 * worth changing on community pages too, and those block injected scripts.
 *
 * The generated label is placed over the whole button and centered in it,
 * rather than left to flow where Steam's own text sat: Steam sizes that box for
 * the widest state ("Unsubscribe") and offsets it with uneven padding, so a
 * differently sized word would drift off the button's center. It is scoped to
 * the `selected` state so nothing is drawn once the control reads Subscribed.
 *
 * Steam renders its pages in English for the app's own pages, so the label is
 * not localized.
 */
export const WORKSHOP_SUBSCRIBE_LABEL_CSS =
  '#SubscribeItemOptionAdd, #SubscribeItemBtn .subscribeOption.subscribe ' +
  '{font-size:0 !important}' +
  '#SubscribeItemBtn{position:relative !important}' +
  '#SubscribeItemOptionAdd.selected::after, ' +
  '#SubscribeItemBtn .subscribeOption.subscribe.selected::after ' +
  "{content:'Download';position:absolute;left:0;right:0;top:0;bottom:0;" +
  'display:flex;align-items:center;justify-content:center;' +
  'font-size:15px;font-weight:400;color:inherit}';

/**
 * Steam's own pages carry an "Install Steam" call to action: the green button
 * in the store header (`#header_installsteam_btn`) and the header link on
 * community pages, which used to be `a.global_action_link` and is now a plain
 * anchor with generated classes. RIMU is already what installs Workshop
 * content here, so the button only ever sends the user to the store's
 * download page.
 *
 * This goes in through `webContents.insertCSS`: community pages serve a
 * nonce-based CSP without `unsafe-eval`, so an injected script would never run
 * there, while CSS inserted by the browser is not subject to the page's CSP.
 *
 * The exact-href rule is the current community header link. The `?snr=` calls
 * in Steam's own navigation are deliberately left alone, so its "About" menu
 * entries stay where they are.
 */
/**
 * A "Download collection" button for Workshop collection pages. Steam's own
 * control subscribes every item inside Steam; RIMU's button reports the
 * collection id to the app, which queues the whole collection with SteamCMD.
 * The script only adds it when the page shows collection members, so item
 * pages are left alone.
 */
export function buildDownloadCollectionScript(collectionId: string): string {
  return `(() => {
  const id = ${JSON.stringify(collectionId)};
  if (!id) return;
  if (document.getElementById('rimu-download-collection')) return;
  if (!document.querySelector('.collectionItem, .collectionItemDetails')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'rimu-download-collection';
  btn.className = 'rimu-download-collection';
  btn.textContent = 'Download collection';
  btn.title = 'Download every mod in this collection with RIMU';
  btn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    console.log('${SUBSCRIBE_CLICK_MESSAGE}:' + id);
  }, true);
  const header = document.querySelector('.collectionHeader');
  const children = document.querySelector('.collectionChildren');
  if (header) header.appendChild(btn);
  else if (children && children.parentNode) children.parentNode.insertBefore(btn, children);
  else document.body.insertBefore(btn, document.body.firstChild);
})();`;
}

/** Styling for the Download collection button above. */
export const DOWNLOAD_COLLECTION_CSS =
  '.rimu-download-collection{display:inline-flex;align-items:center;margin:8px 0;' +
  'padding:7px 14px;border:0;border-radius:3px;background:#a4d007;color:#1b2838;' +
  'font-size:14px;font-weight:600;cursor:pointer}' +
  '.rimu-download-collection:hover{background:#b6e611}';

export const INSTALL_STEAM_HIDE_CSS =
  '.header_installsteam_btn, #header_installsteam_btn, #installSteamButton, ' +
  'a[href="https://store.steampowered.com/about/"], ' +
  'a[href="https://store.steampowered.com/about"] ' +
  '{display:none !important}';

/**
 * The game's DLC on the Steam store, and the package each one installs into
 * `<game>/Data`. A Workshop item's DLC sidebar names its requirements only by
 * store page, so the app id is the one thing both sides share.
 */
export const DLC_STORE_APP_IDS: Readonly<Record<string, string>> = {
  '1149640': 'ludeon.rimworld.royalty',
  '1392840': 'ludeon.rimworld.ideology',
  '1826140': 'ludeon.rimworld.biotech',
  '2380740': 'ludeon.rimworld.anomaly',
  '3022790': 'ludeon.rimworld.odyssey',
};

/**
 * Marks each DLC a Workshop item requires as installed or missing, on Steam's
 * purple "You need DLC to use this item" bar. A mod that needs a DLC fails to
 * load without it, and the bar never said which ones or whether they were here.
 *
 * A DLC counts as enabled when it is both in the game's Data folder and in the
 * active instance's ModsConfig.xml: a DLC that is installed but switched off
 * cannot satisfy the mod, so it must not read as present.
 *
 * The marks are elements rather than CSS content because one bar can list
 * several DLCs, which a single generated label cannot follow. The names are
 * taken from the page's own sidebar list, so they read as Steam writes them,
 * and a DLC missing from the map above (one released after this build) is left
 * out rather than marked wrongly.
 */
export function buildRequiredDlcScript(
  enabledPackageIds: readonly string[]
): string {
  const enabled = enabledPackageIds.map((id) => id.trim().toLowerCase());
  return `(() => {
  const enabled = new Set(${JSON.stringify(enabled)});
  const appIds = ${JSON.stringify(DLC_STORE_APP_IDS)};
  const bar = document.querySelector('.game_area_required_dlc');
  if (!bar || bar.querySelector('.rimu-dlc-status')) return;
  const marks = [];
  document.querySelectorAll('.requiredDLCItem').forEach((item) => {
    const link = item.querySelector('a[href*="/app/"]');
    const match = link
      ? (link.getAttribute('href') || '').match(/\\/app\\/(\\d+)/)
      : null;
    if (!match || !appIds[match[1]]) return;
    const name = (item.textContent || '').replace(/\\s+/g, ' ').trim();
    if (!name) return;
    marks.push({ name: name, ok: enabled.has(appIds[match[1]]) });
  });
  if (!marks.length) return;
  const wrap = document.createElement('div');
  wrap.className = 'rimu-dlc-status';
  marks.forEach((mark) => {
    const span = document.createElement('span');
    span.className =
      'rimu-dlc-mark ' + (mark.ok ? 'rimu-dlc-ok' : 'rimu-dlc-missing');
    span.textContent = mark.name + (mark.ok ? ' ✓' : ' ✗');
    wrap.appendChild(span);
  });
  bar.appendChild(wrap);
})();`;
}

/** Styling for the marks the script above adds: green here, red missing. */
export const REQUIRED_DLC_STATUS_CSS =
  '.rimu-dlc-status{display:block;margin-top:4px;font-size:12px;font-weight:700}' +
  '.rimu-dlc-mark{display:inline-block;margin-right:14px}' +
  '.rimu-dlc-ok{color:#a4d007}' +
  '.rimu-dlc-missing{color:#ff8a80}';

/**
 * Whether one Workshop item is already in the active Mods folder, and whether
 * Steam has a newer copy than the one on disk. Read in the main process; the
 * page itself only ever receives the answer.
 */
export interface WorkshopItemStatus {
  installed: boolean;
  updateAvailable: boolean;
}

/**
 * Marks a Workshop item page with "Installed" or "Update available", next to
 * the item's title. Steam's page says nothing about the state on this PC, so a
 * mod already downloaded, or one that has moved on since it was, looked the
 * same as a fresh one and was queued a second time.
 *
 * The title is the one place both the item page (`#workshopItemTitle`) and the
 * browse list (`.workshopItemTitle`) put the name, so the badge is appended to
 * it and the CSS floats it beside the text.
 *
 * The badge is an element rather than CSS content because the page's own title
 * text is replaced on every navigation: an existing badge is removed first, so
 * a re-run never stacks two, and an item that is not installed shows nothing.
 */
export function buildWorkshopStatusScript(
  status: WorkshopItemStatus | null
): string {
  return `(() => {
  const status = ${JSON.stringify(status)};
  const title = document.querySelector('#workshopItemTitle, .workshopItemTitle');
  if (!title) return;
  title.querySelectorAll('.rimu-workshop-mark').forEach((old) => old.remove());
  window.__rimuStatusMark = true;
  if (!status || !status.installed) return;
  const mark = document.createElement('span');
  mark.className =
    'rimu-workshop-mark ' +
    (status.updateAvailable ? 'rimu-mark-update' : 'rimu-mark-installed');
  mark.textContent = status.updateAvailable ? 'Update available' : 'Installed';
  title.appendChild(mark);
})();`;
}

/**
 * Styling for the badge above: a small pill beside the title, green for an
 * installed copy and amber when Steam has a newer one.
 */
export const WORKSHOP_STATUS_CSS =
  '.rimu-workshop-mark{display:inline-block;margin-left:8px;padding:1px 7px;' +
  'border-radius:9px;font-size:12px;font-weight:600;line-height:16px;' +
  'vertical-align:middle;white-space:nowrap;color:#1b2838}' +
  '.rimu-mark-installed{background:#a4d007}' +
  '.rimu-mark-update{background:#f0a53a}';
