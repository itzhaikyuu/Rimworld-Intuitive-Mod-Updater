/**
 * Whether a modal dialog is on screen.
 *
 * Steam pages are WebContentsViews owned by the main process, so Chromium draws
 * them over the renderer's DOM and no z-index can put a dialog above one. The
 * browser pane's only tool is its rectangle: reporting zero bounds takes the
 * page out of the window, and the dialog becomes visible.
 *
 * Dialogs in RIMU mount and unmount, so their presence in the document is the
 * whole state; nothing has to be registered per dialog or cleaned up after it.
 */
export function isOverlayOpen(): boolean {
  return (
    document.querySelector('[role="dialog"], [aria-modal="true"]') !== null
  );
}
