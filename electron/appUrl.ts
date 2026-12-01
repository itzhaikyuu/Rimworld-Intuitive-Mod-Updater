import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Whether a navigation target is RIMU's own UI.
 *
 * Two rules, both structural rather than textual:
 *  - during development the dev server's origin must match exactly, so a
 *    lookalike such as http://localhost:5173.evil.com (whose text starts with
 *    the dev URL) is not the app;
 *  - in production only files inside the built `dist` folder are the app, so a
 *    file elsewhere on disk is not.
 */
export function isAppUrl(
  target: string,
  options: { devServerUrl?: string | null; distDir: string }
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return false;
  }

  const devServerUrl = options.devServerUrl?.trim();
  if (devServerUrl) {
    let devOrigin = '';
    try {
      devOrigin = new URL(devServerUrl).origin;
    } catch {
      return false;
    }
    return parsed.origin === devOrigin;
  }

  if (parsed.protocol !== 'file:') return false;
  const distDir = `${path.resolve(options.distDir)}${path.sep}`;
  try {
    return fileURLToPath(parsed).startsWith(distDir);
  } catch {
    return false;
  }
}
