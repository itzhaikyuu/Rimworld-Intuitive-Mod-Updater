/**
 * Whether a modal dialog or the Workshop right-click menu is on screen.
 *
 * Steam pages are WebContentsViews owned by the main process, so Chromium draws
 * them over the renderer's DOM and no z-index can put a dialog above one. The
 * browser pane's only tool is its rectangle: reporting zero bounds takes the
 * page out of the window, and the dialog becomes visible.
 *
 * Dialogs in RIMU mount and unmount, so their presence in the document is the
 * whole state; nothing has to be registered per dialog or cleaned up after it.
 * The Workshop right-click menu marks itself with `data-rimu-overlay` for the
 * same reason: it is a small popup, not a dialog, but it still cannot show over
 * the page.
 */
export function isOverlayOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"], [aria-modal="true"], [data-rimu-overlay]'
    ) !== null
  );
}
