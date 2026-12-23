import path from 'node:path';

/**
 * Pure path-containment checks for values that arrive from the renderer.
 *
 * Everything the renderer sends is untrusted: a compromised renderer (or a bug
 * that lets one field reach a handler it was never meant for) can name any path
 * on the disk. Handlers that open, write or spawn something must first prove the
 * path is one RIMU owns.
 *
 * Kept free of Electron imports so it can be unit tested directly.
 */

/**
 * Resolves a path and, on case-insensitive filesystems, folds it for
 * comparison. Windows treats `C:\Users` and `c:\users` as one folder, so a
 * plain string prefix check would both miss real matches and let a differently
 * cased escape through.
 */
/** True for `C:\...` or `\\server\share` paths, whatever OS this runs on. */
function looksLikeWindowsPath(value: string): boolean {
  const trimmed = value.trim();
  return /^[A-Za-z]:([\\/]|$)/.test(trimmed) || trimmed.startsWith('\\\\');
}

export function normalizePathForCompare(
  target: string,
  caseInsensitive: boolean = process.platform === 'win32'
): string {
  const trimmed = target.trim();
  // A Windows path keeps Windows rules even when checked on Linux (for example
  // a saved `C:\...` path from a copied install): its separator is `\`.
  const resolved = looksLikeWindowsPath(trimmed)
    ? path.win32.resolve(trimmed)
    : path.resolve(trimmed);
  return caseInsensitive ? resolved.toLowerCase() : resolved;
}

/**
 * True when `target` is one of `roots` or lives inside one.
 *
 * Comparison is on path segments, not raw text, so `/opt/rimu-backup` is not
 * treated as living inside `/opt/rimu`.
 */
export function isInsideAnyRoot(
  target: string,
  roots: readonly string[],
  caseInsensitive: boolean = process.platform === 'win32'
): boolean {
  if (!target || !target.trim()) return false;
  const normalized = normalizePathForCompare(target, caseInsensitive);
  const sep = looksLikeWindowsPath(target) ? '\\' : path.sep;
  return roots.some((root) => {
    if (!root || !root.trim()) return false;
    const rootNormalized = normalizePathForCompare(root, caseInsensitive);
    return (
      normalized === rootNormalized ||
      normalized.startsWith(`${rootNormalized}${sep}`)
    );
  });
}
