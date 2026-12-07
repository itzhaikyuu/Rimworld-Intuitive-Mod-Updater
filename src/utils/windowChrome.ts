/**
 * Keeps the window's own buttons in the app's colors.
 *
 * Windows draws the minimize/maximize/close buttons over the app itself, so
 * the strip they sit on is part of the UI and has to follow the theme. The
 * colors are read from the same CSS variables the top bar uses: whatever the
 * user picked (preset, light, or a custom palette) is what the window shows.
 *
 * RIMU ships Windows builds; anywhere else the window keeps its native bar and
 * this does nothing.
 */

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Recolors the window buttons and reports whether this window has them drawn
 * over the app at all. The shell uses that to decide where the Play button and
 * the drag strip go.
 */
export async function syncTitleBar(): Promise<boolean> {
  const api = window.electronAPI;
  if (!api?.setTitleBarOverlay) return false;
  const styles = getComputedStyle(document.documentElement);
  const background = styles.getPropertyValue('--bg-topbar').trim();
  const symbols = styles.getPropertyValue('--text-primary').trim();
  try {
    const result = await api.setTitleBarOverlay({
      color: HEX.test(background) ? background : '#040506',
      symbolColor: HEX.test(symbols) ? symbols : '#e6edf3',
    });
    // Only claim the strip once the window really has one, so the top bar's
    // extra padding for the buttons appears with it.
    if (result?.ok) {
      document.documentElement.dataset.titlebar = 'overlay';
      return true;
    }
  } catch {
    // A window without an overlay keeps its native bar; nothing to do.
  }
  return false;
}
