export const SUBSCRIBE_CLICK_MESSAGE = 'RIMU_SUBSCRIBE_CLICK';

/**
 * Installed into the Steam Workshop page inside each webview. Steam's own
 * Subscribe handler is blocked and the click is reported back to RIMU through
 * the webview's console-message event, so the mod is downloaded with SteamCMD
 * instead of being subscribed in Steam.
 *
 * Steam's item page renders the control as
 *   <a id="SubscribeItemBtn" onclick="SubscribeItem('id','294100')">
 *     <div class="subscribeOption subscribe selected">Subscribe</div>
 *   </a>
 * so both the wrapper and the inner option are matched.
 *
 * Kept as a string because it has to run in the guest page, not the renderer.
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
    console.log('${SUBSCRIBE_CLICK_MESSAGE}');
  }, true);
})();`;
