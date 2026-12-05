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
export function normalizePathForCompare(
  target: string,
  caseInsensitive: boolean = process.platform === 'win32'
): string {
  const resolved = path.resolve(target.trim());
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
  return roots.some((root) => {
    if (!root || !root.trim()) return false;
    const rootNormalized = normalizePathForCompare(root, caseInsensitive);
    return (
      normalized === rootNormalized ||
      normalized.startsWith(`${rootNormalized}${path.sep}`)
    );
  });
}
